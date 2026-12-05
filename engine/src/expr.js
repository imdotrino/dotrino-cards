// Mini-lenguaje de expresiones de las reglas.
//
// Las reglas son datos que escribe cualquiera, así que aquí NO hay `eval` ni `Function`:
// el texto se tokeniza, se parsea a un árbol y se interpreta. Lo que el lenguaje puede
// tocar es solo lo que el motor le pone en el ámbito. Cada nodo evaluado cuenta un paso
// y hay un tope por jugada (`StepBudget`): una regla mal hecha corta con `step-limit`, no
// cuelga la partida.
//
// Sintaxis: números, 'texto' o "texto", true/false/null, [listas], a.b, a[i], f(x, y),
// lambdas `x => expr` y `(a, b) => expr`, operadores ! - * / % + - < <= > >= == != && ||
// y el ternario `c ? a : b`. `&&` y `||` cortocircuitan y devuelven booleano.

export class RuleError extends Error {
  /** @param {string} code @param {string} [detail] */
  constructor (code, detail) {
    super(detail ? `${code}: ${detail}` : code)
    this.code = code
    this.detail = detail
  }
}

const OPS2 = ['=>', '==', '!=', '<=', '>=', '&&', '||']
const OPS1 = ['+', '-', '*', '/', '%', '<', '>', '!', '?', ':', '.', ',', '(', ')', '[', ']']

/** @param {string} src */
function tokenize (src) {
  /** @type {Array<{t: string, v: any, p: number}>} */
  const out = []
  let i = 0
  while (i < src.length) {
    const ch = src[i]
    if (/\s/.test(ch)) { i++; continue }
    if (/[0-9]/.test(ch) || (ch === '.' && /[0-9]/.test(src[i + 1] || ''))) {
      let j = i
      while (j < src.length && /[0-9.]/.test(src[j])) j++
      const n = Number(src.slice(i, j))
      if (Number.isNaN(n)) throw new RuleError('bad-expression', `bad number at ${i}`)
      out.push({ t: 'num', v: n, p: i }); i = j; continue
    }
    if (ch === '"' || ch === "'") {
      let j = i + 1; let s = ''
      while (j < src.length && src[j] !== ch) {
        if (src[j] === '\\' && j + 1 < src.length) { s += src[j + 1]; j += 2; continue }
        s += src[j++]
      }
      if (j >= src.length) throw new RuleError('bad-expression', `unclosed string at ${i}`)
      out.push({ t: 'str', v: s, p: i }); i = j + 1; continue
    }
    if (/[A-Za-z_$]/.test(ch)) {
      let j = i
      while (j < src.length && /[A-Za-z0-9_$]/.test(src[j])) j++
      out.push({ t: 'id', v: src.slice(i, j), p: i }); i = j; continue
    }
    const two = src.slice(i, i + 2)
    if (OPS2.includes(two)) { out.push({ t: 'op', v: two, p: i }); i += 2; continue }
    if (OPS1.includes(ch)) { out.push({ t: 'op', v: ch, p: i }); i++; continue }
    throw new RuleError('bad-expression', `unexpected character "${ch}" at ${i}`)
  }
  out.push({ t: 'eof', v: null, p: src.length })
  return out
}

const BINARY = {
  '||': 1, '&&': 2, '==': 3, '!=': 3, '<': 4, '<=': 4, '>': 4, '>=': 4, '+': 5, '-': 5, '*': 6, '/': 6, '%': 6
}

/**
 * Parsea una expresión a un árbol. Los árboles se cachean por texto.
 * @param {string} src
 */
export function parse (src) {
  if (typeof src !== 'string') throw new RuleError('bad-expression', 'expected a string')
  const cached = CACHE.get(src)
  if (cached) return cached
  const toks = tokenize(src)
  let k = 0
  const peek = () => toks[k]
  const next = () => toks[k++]
  /** @param {string} v */
  const isOp = (v) => peek().t === 'op' && peek().v === v
  /** @param {string} v */
  const expect = (v) => {
    if (!isOp(v)) throw new RuleError('bad-expression', `expected "${v}" at ${peek().p} in "${src}"`)
    k++
  }

  // ¿empieza aquí una lambda? `x =>` o `(a, b) =>`
  function lambdaParams () {
    const t = peek()
    if (t.t === 'id' && toks[k + 1].t === 'op' && toks[k + 1].v === '=>') { k += 2; return [t.v] }
    if (t.t === 'op' && t.v === '(') {
      let j = k + 1; const names = []
      if (toks[j].t === 'op' && toks[j].v === ')') {
        j++
      } else {
        for (;;) {
          if (toks[j].t !== 'id') return null
          names.push(toks[j].v); j++
          if (toks[j].t === 'op' && toks[j].v === ',') { j++; continue }
          if (toks[j].t === 'op' && toks[j].v === ')') { j++; break }
          return null
        }
      }
      if (toks[j].t === 'op' && toks[j].v === '=>') { k = j + 1; return names }
    }
    return null
  }

  /** @returns {any} */
  function expr () {
    const params = lambdaParams()
    if (params) return { k: 'lambda', params, body: expr() }
    return ternary()
  }
  function ternary () {
    const c = binary(1)
    if (isOp('?')) {
      k++
      const a = expr(); expect(':'); const b = expr()
      return { k: 'cond', c, a, b }
    }
    return c
  }
  /** @param {number} min */
  function binary (min) {
    let left = unary()
    for (;;) {
      const t = peek()
      const prec = t.t === 'op' ? /** @type {any} */ (BINARY)[t.v] : undefined
      if (prec === undefined || prec < min) return left
      k++
      const right = binary(prec + 1)
      left = { k: 'bin', op: t.v, a: left, b: right }
    }
  }
  /** @returns {any} */
  function unary () {
    if (isOp('!')) { k++; return { k: 'not', a: unary() } }
    if (isOp('-')) { k++; return { k: 'neg', a: unary() } }
    return postfix(primary())
  }
  /** @param {any} node */
  function postfix (node) {
    for (;;) {
      if (isOp('.')) {
        k++
        const t = next()
        if (t.t !== 'id') throw new RuleError('bad-expression', `expected a name after "." at ${t.p} in "${src}"`)
        node = { k: 'get', o: node, name: t.v }
      } else if (isOp('[')) {
        k++; const i = expr(); expect(']')
        node = { k: 'idx', o: node, i }
      } else if (isOp('(')) {
        k++; const args = []
        if (!isOp(')')) {
          for (;;) { args.push(expr()); if (isOp(',')) { k++; continue } break }
        }
        expect(')')
        node = { k: 'call', f: node, args }
      } else {
        return node
      }
    }
  }
  function primary () {
    const t = next()
    if (t.t === 'num' || t.t === 'str') return { k: 'lit', v: t.v }
    if (t.t === 'id') {
      if (t.v === 'true') return { k: 'lit', v: true }
      if (t.v === 'false') return { k: 'lit', v: false }
      if (t.v === 'null') return { k: 'lit', v: null }
      return { k: 'name', name: t.v }
    }
    if (t.t === 'op' && t.v === '(') { const e = expr(); expect(')'); return e }
    if (t.t === 'op' && t.v === '[') {
      const items = []
      if (!isOp(']')) {
        for (;;) { items.push(expr()); if (isOp(',')) { k++; continue } break }
      }
      expect(']')
      return { k: 'list', items }
    }
    throw new RuleError('bad-expression', `unexpected "${t.v ?? 'end'}" at ${t.p} in "${src}"`)
  }

  const tree = expr()
  if (peek().t !== 'eof') throw new RuleError('bad-expression', `unexpected "${peek().v}" at ${peek().p} in "${src}"`)
  CACHE.set(src, tree)
  return tree
}

/** @type {Map<string, any>} */
const CACHE = new Map()

/** Tope de pasos de una jugada entera (todas las expresiones y efectos que dispara). */
export class StepBudget {
  /** @param {number} limit */
  constructor (limit) { this.left = limit }
  tick () { if (--this.left < 0) throw new RuleError('step-limit', 'the rules took too many steps') }
}

/** Ámbito encadenado: un nombre se busca aquí y luego en el padre. */
export class Scope {
  /** @param {Record<string, any>} vars @param {Scope | null} [parent] */
  constructor (vars, parent = null) { this.vars = vars; this.parent = parent }
  /** @param {string} name */
  lookup (name) {
    /** @type {Scope | null} */
    let s = this
    while (s) {
      if (Object.prototype.hasOwnProperty.call(s.vars, name)) return { found: true, value: s.vars[name] }
      s = s.parent
    }
    return { found: false, value: undefined }
  }
  /** @param {Record<string, any>} vars */
  child (vars) { return new Scope(vars, this) }
}

/**
 * El intérprete necesita del motor: cómo leer una propiedad de sus objetos, qué
 * funciones existen y el tope de pasos.
 * @typedef {object} Host
 * @property {(obj: any, name: string) => any} get
 * @property {Record<string, (...args: any[]) => any>} builtins
 * @property {StepBudget} budget
 * @property {(fn: any, args: any[]) => any} call  llama a una lambda o función de las reglas
 */

/**
 * @param {any} node
 * @param {Scope} scope
 * @param {Host} host
 * @returns {any}
 */
export function evaluate (node, scope, host) {
  host.budget.tick()
  switch (node.k) {
    case 'lit': return node.v
    case 'name': {
      const r = scope.lookup(node.name)
      if (r.found) return r.value
      if (host.builtins[node.name]) return { builtin: node.name }
      throw new RuleError('unknown-name', node.name)
    }
    case 'list': return node.items.map((/** @type {any} */ n) => evaluate(n, scope, host))
    case 'get': {
      const o = evaluate(node.o, scope, host)
      if (o == null) throw new RuleError('null-access', `.${node.name} of null`)
      return host.get(o, node.name)
    }
    case 'idx': {
      const o = evaluate(node.o, scope, host)
      const i = evaluate(node.i, scope, host)
      if (Array.isArray(o)) return o[i] ?? null
      if (o == null) throw new RuleError('null-access', `[${i}] of null`)
      return host.get(o, String(i))
    }
    case 'not': return !truthy(evaluate(node.a, scope, host))
    case 'neg': return -num(evaluate(node.a, scope, host))
    case 'cond': return truthy(evaluate(node.c, scope, host)) ? evaluate(node.a, scope, host) : evaluate(node.b, scope, host)
    case 'lambda': return { lambda: node, scope }
    case 'bin': {
      if (node.op === '&&') return truthy(evaluate(node.a, scope, host)) && truthy(evaluate(node.b, scope, host))
      if (node.op === '||') return truthy(evaluate(node.a, scope, host)) || truthy(evaluate(node.b, scope, host))
      const a = evaluate(node.a, scope, host)
      const b = evaluate(node.b, scope, host)
      switch (node.op) {
        case '==': return same(a, b)
        case '!=': return !same(a, b)
        case '<': return num(a) < num(b)
        case '<=': return num(a) <= num(b)
        case '>': return num(a) > num(b)
        case '>=': return num(a) >= num(b)
        case '+': return (typeof a === 'string' || typeof b === 'string') ? String(a ?? '') + String(b ?? '') : num(a) + num(b)
        case '-': return num(a) - num(b)
        case '*': return num(a) * num(b)
        case '/': { const d = num(b); if (d === 0) throw new RuleError('division-by-zero'); return num(a) / d }
        case '%': { const d = num(b); if (d === 0) throw new RuleError('division-by-zero'); return num(a) % d }
      }
      throw new RuleError('bad-expression', node.op)
    }
    case 'call': {
      const args = node.args.map((/** @type {any} */ n) => evaluate(n, scope, host))
      // `lista.filter(f)` es `filter(lista, f)`: una función del lenguaje usada como método.
      if (node.f.k === 'get') {
        const o = evaluate(node.f.o, scope, host)
        if (host.builtins[node.f.name]) return host.builtins[node.f.name](o, ...args)
        return host.call(host.get(o, node.f.name), args)
      }
      const f = evaluate(node.f, scope, host)
      if (f && f.builtin) return host.builtins[f.builtin](...args)
      return host.call(f, args)
    }
  }
  throw new RuleError('bad-expression', `node ${node.k}`)
}

/** @param {any} v */
export function truthy (v) {
  if (Array.isArray(v)) return v.length > 0
  return !!v
}

/** @param {any} v */
function num (v) {
  if (typeof v === 'number') return v
  if (typeof v === 'boolean') return v ? 1 : 0
  if (v == null) throw new RuleError('not-a-number', 'null')
  throw new RuleError('not-a-number', JSON.stringify(v).slice(0, 40))
}

/** Igualdad: cartas y jugadores se comparan por id, el resto por valor. */
/** @param {any} a @param {any} b */
export function same (a, b) {
  if (a === b) return true
  if (a == null || b == null) return a == b // eslint-disable-line eqeqeq
  if (typeof a === 'object' && typeof b === 'object' && a.id !== undefined && b.id !== undefined) return a.id === b.id
  return false
}
