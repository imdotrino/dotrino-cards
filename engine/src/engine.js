// Motor de juegos de cartas definido por reglas.
//
// Un set de reglas (JSON, formato `dotrino-cards/1`) describe un juego entero: cartas,
// zonas, fases del turno, acciones, disparadores y cómo termina. `makeEngine(rules)`
// devuelve un motor con la interfaz que espera `@dotrino/lobby` (initialState, reducer,
// view, isOver), así que el mismo set se juega en un solo aparato o en red sin cambiar
// nada.
//
// El estado es JSON plano: se clona al empezar cada jugada y la jugada lo modifica. El
// azar sale SIEMPRE de `ctx.rng` (sembrado por quien hospeda la partida): la misma semilla
// y las mismas jugadas dan la misma partida.

import { parse, evaluate, Scope, StepBudget, RuleError, truthy, same } from './expr.js'

export const FORMAT = 'dotrino-cards/1'
const STEP_LIMIT = 250000
const MAX_TRANSITIONS = 200
const MAX_EVENT_DEPTH = 40
const LOG_KEEP = 60

const RESERVED_CARD = new Set(['id', 'tpl', 'zone', 'owner', 'index', '_z', '_o'])
const RESERVED_PLAYER = new Set(['id', 'index', 'team'])
const PARAM_TYPES = new Set(['card', 'cards', 'player', 'choice', 'target'])

// ─────────────────────────────────────────────────────────── compilar ──

/**
 * Valida un set de reglas y comprueba que cada expresión se pueda parsear. Lanza
 * `RuleError('bad-rules', '<ruta>: <qué>')` con la ruta exacta del fallo.
 * @param {any} rules
 */
export function compile (rules) {
  /** @param {string} path @param {string} what */
  const fail = (path, what) => { throw new RuleError('bad-rules', `${path}: ${what}`) }
  if (!rules || typeof rules !== 'object') fail('$', 'rules must be an object')
  if (rules.format !== FORMAT) fail('format', `expected "${FORMAT}"`)
  const players = rules.players || {}
  if (!Number.isInteger(players.min) || !Number.isInteger(players.max) || players.min < 1 || players.max < players.min) {
    fail('players', 'needs integer min and max (1 ≤ min ≤ max)')
  }
  if (rules.teams != null && (!Number.isInteger(rules.teams) || rules.teams < 2)) fail('teams', 'must be an integer ≥ 2')

  const zones = rules.zones || {}
  if (!Object.keys(zones).length) fail('zones', 'at least one zone')
  for (const [name, z] of Object.entries(zones)) {
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) fail(`zones.${name}`, 'bad name')
    if (!['shared', 'player'].includes(z.owner)) fail(`zones.${name}.owner`, 'must be "shared" or "player"')
    if (!['all', 'owner', 'none'].includes(z.visibility)) fail(`zones.${name}.visibility`, 'must be "all", "owner" or "none"')
  }

  /** @param {any} src @param {string} path */
  const expr = (src, path) => {
    if (typeof src === 'number' || typeof src === 'boolean' || src === null) return
    if (typeof src !== 'string') fail(path, 'expected an expression')
    try { parse(src) } catch (e) { fail(path, /** @type {Error} */ (e).message) }
  }
  /** @param {any} list @param {string} path */
  const effects = (list, path) => {
    if (list == null) return
    if (!Array.isArray(list)) fail(path, 'expected a list of effects')
    list.forEach((/** @type {any} */ e, /** @type {number} */ i) => effect(e, `${path}[${i}]`))
  }
  /** @param {any} e @param {string} path */
  const effect = (e, path) => {
    if (!e || typeof e !== 'object') fail(path, 'effect must be an object')
    const op = EFFECT_OPS.find(o => o in e)
    if (!op) fail(path, `unknown effect (one of: ${EFFECT_OPS.join(', ')})`)
    switch (op) {
      case 'move': expr(e.move, `${path}.move`); expr(e.to, `${path}.to`); break
      case 'deal':
        expr(e.deal, `${path}.deal`); expr(e.from, `${path}.from`)
        if (!zones[e.to] || zones[e.to].owner !== 'player') fail(`${path}.to`, 'must name a player zone')
        if (e.players != null) expr(e.players, `${path}.players`)
        break
      case 'shuffle': expr(e.shuffle, `${path}.shuffle`); break
      case 'set': case 'add':
        try {
          const t = parse(e[op])
          if (t.k !== 'get' && t.k !== 'idx') fail(`${path}.${op}`, 'must be a property path like me.score')
        } catch (err) { if (err instanceof RuleError && err.code === 'bad-rules') throw err; fail(`${path}.${op}`, /** @type {Error} */ (err).message) }
        expr(op === 'set' ? e.to : e.value, `${path}.${op === 'set' ? 'to' : 'value'}`)
        break
      case 'let':
        if (!e.let || typeof e.let !== 'object') fail(`${path}.let`, 'expected {name: expression}')
        for (const [k, v] of Object.entries(e.let)) expr(v, `${path}.let.${k}`)
        break
      case 'if': expr(e.if, `${path}.if`); effects(e.then, `${path}.then`); effects(e.else, `${path}.else`); break
      case 'forEach':
        expr(e.forEach, `${path}.forEach`)
        if (typeof e.as !== 'string') fail(`${path}.as`, 'name for each item')
        effects(e.do, `${path}.do`)
        break
      case 'emit':
        if (typeof e.emit !== 'string') fail(`${path}.emit`, 'event name')
        for (const [k, v] of Object.entries(e.with || {})) expr(v, `${path}.with.${k}`)
        break
      case 'endTurn': if (e.next != null) expr(e.next, `${path}.next`); break
      case 'phase': if (!(rules.turn?.phases || []).some((/** @type {any} */ p) => p.id === e.phase)) fail(`${path}.phase`, `no phase "${e.phase}"`); break
      case 'end': expr(e.end, `${path}.end`); break
      case 'log': if (!(e.log && typeof e.log === 'object')) expr(e.log, `${path}.log`); break
      case 'call':
        if (!rules.procedures?.[e.call]) fail(`${path}.call`, `no procedure "${e.call}"`)
        ;(e.args || []).forEach((/** @type {any} */ a, /** @type {number} */ i) => expr(a, `${path}.args[${i}]`))
        break
    }
  }
  /** @param {any} list @param {string} path */
  const triggers = (list, path) => {
    if (list == null) return
    if (!Array.isArray(list)) fail(path, 'expected a list of triggers')
    list.forEach((/** @type {any} */ t, /** @type {number} */ i) => {
      if (typeof t.on !== 'string') fail(`${path}[${i}].on`, 'event name')
      if (t.while != null && !zones[t.while]) fail(`${path}[${i}].while`, `no zone "${t.while}"`)
      if (t.if != null) expr(t.if, `${path}[${i}].if`)
      effects(t.do, `${path}[${i}].do`)
    })
  }

  const cards = rules.cards
  if (!Array.isArray(cards) || !cards.length) fail('cards', 'at least one card template')
  cards.forEach((/** @type {any} */ c, /** @type {number} */ i) => {
    const zone = c.zone || 'deck'
    if (!zones[zone]) fail(`cards[${i}].zone`, `no zone "${zone}"`)
    if (c.copies != null && (!Number.isInteger(c.copies) || c.copies < 0)) fail(`cards[${i}].copies`, 'integer ≥ 0')
    if (c.product != null && (!Array.isArray(c.product) || !c.product.every((/** @type {any} */ l) => Array.isArray(l) && l.length))) {
      fail(`cards[${i}].product`, 'list of non-empty lists')
    }
    triggers(c.triggers, `cards[${i}].triggers`)
  })

  for (const [name, f] of Object.entries(rules.functions || {})) {
    if (!Array.isArray(f.params)) fail(`functions.${name}.params`, 'list of names')
    expr(f.body, `functions.${name}.body`)
  }
  for (const [name, p] of Object.entries(rules.procedures || {})) {
    if (!Array.isArray(p.params)) fail(`procedures.${name}.params`, 'list of names')
    effects(p.do, `procedures.${name}.do`)
  }

  const phases = rules.turn?.phases
  if (!Array.isArray(phases) || !phases.length) fail('turn.phases', 'at least one phase')
  const actions = rules.actions || {}
  phases.forEach((/** @type {any} */ p, /** @type {number} */ i) => {
    if (typeof p.id !== 'string') fail(`turn.phases[${i}].id`, 'phase id')
    effects(p.enter, `turn.phases[${i}].enter`)
    for (const a of p.actions || []) if (!actions[a]) fail(`turn.phases[${i}].actions`, `no action "${a}"`)
  })
  if (rules.turn.first != null) expr(rules.turn.first, 'turn.first')

  for (const [name, a] of Object.entries(actions)) {
    const path = `actions.${name}`
    if (a.who != null && !['current', 'any', 'others'].includes(a.who)) fail(`${path}.who`, 'current, any or others')
    if (a.when != null) expr(a.when, `${path}.when`)
    if (a.if != null) expr(a.if, `${path}.if`)
    ;(a.params || []).forEach((/** @type {any} */ p, /** @type {number} */ i) => {
      if (typeof p.name !== 'string') fail(`${path}.params[${i}].name`, 'param name')
      if (!PARAM_TYPES.has(p.type)) fail(`${path}.params[${i}].type`, [...PARAM_TYPES].join(', '))
      expr(p.options, `${path}.params[${i}].options`)
    })
    effects(a.do, `${path}.do`)
    effects(a.onInvalid, `${path}.onInvalid`)
  }
  effects(rules.setup, 'setup')
  triggers(rules.triggers, 'triggers')
  ;(rules.end || []).forEach((/** @type {any} */ e, /** @type {number} */ i) => {
    expr(e.if, `end[${i}].if`); expr(e.winners, `end[${i}].winners`)
  })
  if (rules.display) {
    for (const k of ['title', 'subtitle', 'color', 'text']) if (rules.display[k] != null) expr(rules.display[k], `display.${k}`)
    ;(rules.display.stats || []).forEach((/** @type {any} */ s, /** @type {number} */ i) => expr(s.value, `display.stats[${i}].value`))
    ;(rules.display.player || []).forEach((/** @type {any} */ s, /** @type {number} */ i) => expr(s.value, `display.player[${i}].value`))
  }
  return rules
}

const EFFECT_OPS = ['move', 'deal', 'shuffle', 'set', 'add', 'let', 'if', 'forEach', 'emit', 'endTurn', 'phase', 'end', 'log', 'call']

// ─────────────────────────────────────────────────────────── ejecutar ──

/**
 * Contexto de una jugada: estado (ya clonado), reglas, azar, tope de pasos y la
 * transición de turno/fase pendiente.
 */
class Run {
  /** @param {any} rules @param {any} state @param {() => number} rng */
  constructor (rules, state, rng) {
    this.rules = rules
    this.state = state
    this.rng = rng
    this.budget = new StepBudget(STEP_LIMIT)
    /** @type {null | {type: 'endTurn', next?: any} | {type: 'phase', id: string}} */
    this.pending = null
    this.depth = 0
    this.host = {
      get: (/** @type {any} */ o, /** @type {string} */ n) => this.get(o, n),
      builtins: this.builtins(),
      budget: this.budget,
      call: (/** @type {any} */ f, /** @type {any[]} */ a) => this.call(f, a)
    }
  }

  // ── objetos del lenguaje ──
  /** @param {any} o */
  isCard (o) { return o && typeof o === 'object' && typeof o.id === 'string' && '_z' in o }
  /** @param {any} o */
  isPlayer (o) { return o && typeof o === 'object' && typeof o.id === 'string' && 'index' in o && !('_z' in o) }
  /** @param {any} o */
  isZone (o) { return o && typeof o === 'object' && typeof o.zone === 'string' && Object.keys(o).length === 1 }

  /** @param {string} id */
  player (id) { return this.state.players.find((/** @type {any} */ p) => p.id === id) || null }
  get current () { return this.state.players[this.state.current] }

  /** @param {any} o @param {string} n */
  get (o, n) {
    if (n === '__proto__' || n === 'constructor' || n === 'prototype') throw new RuleError('bad-property', n)
    if (Array.isArray(o)) {
      if (n === 'length' || n === 'count') return o.length
      if (n === 'first') return o[0] ?? null
      if (n === 'last') return o[o.length - 1] ?? null
      throw new RuleError('bad-property', `.${n} of a list`)
    }
    if (this.isZone(o)) {
      const ids = this.state.zones[o.zone] || []
      if (n === 'cards') return ids.map((/** @type {string} */ id) => this.state.cards[id])
      if (n === 'count') return ids.length
      if (n === 'top') return ids.length ? this.state.cards[ids[ids.length - 1]] : null
      if (n === 'bottom') return ids.length ? this.state.cards[ids[0]] : null
      if (n === 'name') return o.zone.split('@')[0]
      if (n === 'owner') { const s = o.zone.split('@')[1]; return s ? this.player(s) : null }
      throw new RuleError('bad-property', `.${n} of a zone`)
    }
    if (this.isCard(o)) {
      if (n === 'zone') return { zone: o._z }
      if (n === 'owner') return o._o ? this.player(o._o) : null
      if (n === 'index') return (this.state.zones[o._z] || []).indexOf(o.id)
      return Object.prototype.hasOwnProperty.call(o, n) ? o[n] : null
    }
    if (o === GAME) {
      if (n === 'turn') return this.state.turn
      if (n === 'phase') return this.state.phase
      if (n === 'current') return this.current
      if (n === 'players') return this.state.players
      return Object.prototype.hasOwnProperty.call(this.state.vars, n) ? this.state.vars[n] : null
    }
    if (o && typeof o === 'object') return Object.prototype.hasOwnProperty.call(o, n) ? o[n] : null
    throw new RuleError('bad-property', `.${n} of ${typeof o}`)
  }

  /** @param {any} f @param {any[]} args */
  call (f, args) {
    if (f && f.lambda) {
      const vars = /** @type {Record<string, any>} */ ({})
      f.lambda.params.forEach((/** @type {string} */ p, /** @type {number} */ i) => { vars[p] = args[i] ?? null })
      return evaluate(f.lambda.body, f.scope.child(vars), this.host)
    }
    if (f && f.fn) {
      const def = this.rules.functions[f.fn]
      const vars = /** @type {Record<string, any>} */ ({})
      def.params.forEach((/** @type {string} */ p, /** @type {number} */ i) => { vars[p] = args[i] ?? null })
      return evaluate(parse(def.body), this.rootScope().child(vars), this.host)
    }
    throw new RuleError('not-callable', JSON.stringify(f)?.slice(0, 40))
  }

  /** Lo que ven todas las expresiones: el juego, los jugadores y las funciones de las reglas. */
  rootScope () {
    if (this._root) return this._root
    const vars = /** @type {Record<string, any>} */ ({ game: GAME, players: this.state.players })
    for (const name of Object.keys(this.rules.functions || {})) vars[name] = { fn: name }
    this._root = new Scope(vars)
    return this._root
  }
  /** @param {Record<string, any>} vars */
  scope (vars) {
    return this.rootScope().child({ current: this.current, ...vars })
  }

  /** @param {any} src @param {Scope} scope */
  eval (src, scope) {
    if (typeof src !== 'string') return src
    return evaluate(parse(src), scope, this.host)
  }

  /** Una lista, una zona o una carta suelta, como lista. @param {any} v @returns {any[]} */
  list (v) {
    if (v == null) return []
    if (Array.isArray(v)) return v
    if (this.isZone(v)) return this.get(v, 'cards')
    return [v]
  }

  /** @param {any} v */
  zoneKey (v) {
    if (!this.isZone(v)) throw new RuleError('not-a-zone', JSON.stringify(v)?.slice(0, 40))
    return v.zone
  }

  builtins () {
    const R = this
    /** @param {any} f */
    const fn = (f) => (/** @type {any} */ x) => R.call(f, [x])
    /** @param {any} v */
    const L = (v) => R.list(v)
    /** @type {Record<string, (...a: any[]) => any>} */
    const b = {
      zone (name, owner) {
        const z = R.rules.zones[name]
        if (!z) throw new RuleError('unknown-zone', String(name))
        if (z.owner === 'shared') return { zone: name }
        const p = typeof owner === 'string' ? R.player(owner) : owner
        if (!R.isPlayer(p)) throw new RuleError('zone-needs-player', name)
        return { zone: `${name}@${p.id}` }
      },
      count: (l) => L(l).length,
      sum: (l, f) => L(l).reduce((a, x) => a + (f ? fn(f)(x) : x), 0),
      min: (a, f) => Array.isArray(a) || R.isZone(a)
        ? (L(a).length ? Math.min(...L(a).map(x => f ? fn(f)(x) : x)) : null)
        : Math.min(a, f),
      max: (a, f) => Array.isArray(a) || R.isZone(a)
        ? (L(a).length ? Math.max(...L(a).map(x => f ? fn(f)(x) : x)) : null)
        : Math.max(a, f),
      filter: (l, f) => L(l).filter(x => truthy(fn(f)(x))),
      map: (l, f) => L(l).map(fn(f)),
      any: (l, f) => L(l).some(x => truthy(f ? fn(f)(x) : x)),
      all: (l, f) => L(l).every(x => truthy(f ? fn(f)(x) : x)),
      find: (l, f) => L(l).find(x => truthy(fn(f)(x))) ?? null,
      sortBy: (l, f) => L(l).slice().sort((x, y) => { const a = fn(f)(x); const c = fn(f)(y); return a < c ? -1 : a > c ? 1 : 0 }),
      first: (l) => L(l)[0] ?? null,
      last: (l) => { const a = L(l); return a[a.length - 1] ?? null },
      top: (z, n) => {
        const a = L(z)
        if (n == null) return a[a.length - 1] ?? null
        return a.slice(Math.max(0, a.length - n)).reverse()
      },
      bottom: (z, n) => {
        const a = L(z)
        if (n == null) return a[0] ?? null
        return a.slice(0, n)
      },
      contains: (l, x) => L(l).some(y => same(x, y)),
      has: (card, kw) => Array.isArray(card?.keywords) && card.keywords.includes(kw),
      without: (l, x) => {
        const a = L(l).slice()
        for (const y of L(x)) { const i = a.findIndex(z => same(z, y)); if (i >= 0) a.splice(i, 1) }
        return a
      },
      concat: (...ls) => ls.flatMap(x => L(x)),
      flatMap: (l, f) => L(l).flatMap(x => L(fn(f)(x))),
      unique: (l) => { const out = /** @type {any[]} */ ([]); for (const x of L(l)) if (!out.some(y => same(x, y))) out.push(x); return out },
      slice: (l, a, c) => L(l).slice(a, c ?? undefined),
      indexOf: (l, x) => L(l).findIndex(y => same(x, y)),
      range: (a, c) => { const out = []; for (let i = a; i < c; i++) out.push(i); return out },
      abs: Math.abs,
      floor: Math.floor,
      ceil: Math.ceil,
      round: Math.round,
      random: (n) => Math.floor(R.rng() * n),
      isCard: (x) => !!R.isCard(x),
      isPlayer: (x) => !!R.isPlayer(x),
      player: (i) => typeof i === 'number' ? R.state.players[((i % R.state.players.length) + R.state.players.length) % R.state.players.length] : R.player(i),
      next: (p, n = 1) => R.nextPlayer(p, n),
      opponents: (p) => R.state.players.filter((/** @type {any} */ q) => !R.allies(p, q)),
      team: (p) => R.state.players.filter((/** @type {any} */ q) => R.allies(p, q)),
      teammates: (p) => R.state.players.filter((/** @type {any} */ q) => R.allies(p, q) && q.id !== p.id)
    }
    return b
  }

  /** @param {any} p @param {any} q */
  allies (p, q) {
    if (p.team != null && q.team != null) return p.team === q.team
    return p.id === q.id
  }

  /** El siguiente jugador que sigue en juego (salta a los `out`). @param {any} p @param {number} n */
  nextPlayer (p, n = 1) {
    const ps = this.state.players
    let i = p.index
    let left = n
    for (let guard = 0; guard < ps.length * Math.max(1, Math.abs(n)) + ps.length; guard++) {
      i = (i + (n >= 0 ? 1 : -1) + ps.length) % ps.length
      if (!ps[i].out) { left -= n >= 0 ? 1 : -1; if (left === 0) return ps[i] }
    }
    return p
  }

  // ── efectos ──
  /** @param {any[] | undefined} list @param {Scope} scope */
  run (list, scope) {
    if (!list) return
    let s = scope
    for (const e of list) {
      if (this.state.over) return
      const r = this.effect(e, s)
      if (r) s = r // `let` extiende el ámbito de lo que sigue
    }
  }

  /** @param {any} e @param {Scope} scope @returns {Scope | void} */
  effect (e, scope) {
    this.budget.tick()
    const st = this.state
    if ('move' in e) {
      const cards = this.list(this.eval(e.move, scope))
      const to = this.zoneKey(this.eval(e.to, scope))
      for (const c of cards.slice()) this.moveCard(c, to, e.at === 'bottom')
      return
    }
    if ('deal' in e) {
      const n = Number(this.eval(e.deal, scope))
      const from = this.zoneKey(this.eval(e.from, scope))
      const ps = e.players != null ? this.list(this.eval(e.players, scope)) : st.players.filter((/** @type {any} */ p) => !p.out)
      for (let i = 0; i < n; i++) {
        for (const p of ps) {
          const ids = st.zones[from]
          if (!ids.length) return
          this.moveCard(st.cards[ids[ids.length - 1]], `${e.to}@${p.id}`, false)
        }
      }
      return
    }
    if ('shuffle' in e) {
      const key = this.zoneKey(this.eval(e.shuffle, scope))
      const a = st.zones[key]
      for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(this.rng() * (i + 1))
        ;[a[i], a[j]] = [a[j], a[i]]
      }
      return
    }
    if ('set' in e || 'add' in e) {
      const path = parse('set' in e ? e.set : e.add)
      const target = evaluate(path.o, scope, this.host)
      const key = path.k === 'get' ? path.name : evaluate(path.i, scope, this.host)
      const value = this.eval('set' in e ? e.to : e.value, scope)
      this.assign(target, key, 'set' in e ? value : null, 'add' in e ? value : null)
      return
    }
    if ('let' in e) {
      const vars = /** @type {Record<string, any>} */ ({})
      const s = scope.child(vars)
      for (const [k, v] of Object.entries(e.let)) vars[k] = this.eval(v, s)
      return s
    }
    if ('if' in e) {
      this.run(truthy(this.eval(e.if, scope)) ? e.then : e.else, scope)
      return
    }
    if ('forEach' in e) {
      for (const x of this.list(this.eval(e.forEach, scope)).slice()) {
        if (st.over) return
        this.run(e.do, scope.child({ [e.as]: x }))
      }
      return
    }
    if ('emit' in e) {
      const data = /** @type {Record<string, any>} */ ({})
      for (const [k, v] of Object.entries(e.with || {})) data[k] = this.eval(v, scope)
      this.fire(e.emit, data)
      return
    }
    if ('endTurn' in e) {
      this.pending = { type: 'endTurn', next: e.next != null ? this.eval(e.next, scope) : undefined }
      return
    }
    if ('phase' in e) { this.pending = { type: 'phase', id: e.phase }; return }
    if ('end' in e) {
      const winners = this.list(this.eval(e.end, scope)).map(p => p.id)
      this.finish(winners, e.reason || 'rules')
      return
    }
    if ('log' in e) {
      // Un texto `{ es, en }` va tal cual (lo traduce quien lo enseña); una expresión se evalúa.
      const v = e.log && typeof e.log === 'object' ? e.log : this.eval(e.log, scope)
      st.log.push({ turn: st.turn, text: v && typeof v === 'object' && !Array.isArray(v) && !('id' in v) ? { ...v } : String(v) })
      if (st.log.length > LOG_KEEP) st.log.splice(0, st.log.length - LOG_KEEP)
      return
    }
    if ('call' in e) {
      const def = this.rules.procedures[e.call]
      const args = (e.args || []).map((/** @type {any} */ a) => this.eval(a, scope))
      const vars = /** @type {Record<string, any>} */ ({})
      def.params.forEach((/** @type {string} */ p, /** @type {number} */ i) => { vars[p] = args[i] ?? null })
      this.run(def.do, scope.child(vars))
    }
  }

  /** @param {any} target @param {any} key @param {any} value @param {any} delta */
  assign (target, key, value, delta) {
    const k = String(key)
    if (k === '__proto__' || k === 'constructor' || k === 'prototype') throw new RuleError('bad-property', k)
    let obj
    if (target === GAME) obj = this.state.vars
    else if (this.isCard(target)) { if (RESERVED_CARD.has(k)) throw new RuleError('read-only', `card.${k}`); obj = target }
    else if (this.isPlayer(target)) { if (RESERVED_PLAYER.has(k)) throw new RuleError('read-only', `player.${k}`); obj = target }
    else if (Array.isArray(target)) obj = target
    else throw new RuleError('not-assignable', JSON.stringify(target)?.slice(0, 40))
    if (Array.isArray(obj) && !/^\d+$/.test(k)) throw new RuleError('bad-index', k)
    obj[k] = delta != null ? (Number(obj[k]) || 0) + Number(delta) : value
  }

  /** @param {any} card @param {string} to @param {boolean} bottom */
  moveCard (card, to, bottom) {
    if (!this.isCard(card)) throw new RuleError('not-a-card', JSON.stringify(card)?.slice(0, 40))
    const st = this.state
    if (!st.zones[to]) throw new RuleError('unknown-zone', to)
    const fromKey = card._z
    const from = st.zones[fromKey]
    const i = from.indexOf(card.id)
    if (i >= 0) from.splice(i, 1)
    if (bottom) st.zones[to].unshift(card.id)
    else st.zones[to].push(card.id)
    card._z = to
    const owner = to.split('@')[1]
    card._o = owner || card._home || null
    this.fire('move', { card, from: { zone: fromKey }, to: { zone: to } })
  }

  /** @param {string} name @param {Record<string, any>} data */
  fire (name, data) {
    if (++this.depth > MAX_EVENT_DEPTH) throw new RuleError('event-loop', name)
    try {
      st_events(this.state, name, data)
      for (const t of this.rules.triggers || []) {
        if (t.on !== name) continue
        const sc = this.scope({ event: data, me: data.player ?? this.current })
        if (t.if != null && !truthy(this.eval(t.if, sc))) continue
        this.run(t.do, sc)
        if (this.state.over) return
      }
      // disparadores de cartas: mientras la carta está en `while`, o si el evento es de ella
      for (const id of Object.keys(this.state.cards)) {
        const card = this.state.cards[id]
        const tpl = this.rules.cards[card.tpl]
        if (!tpl || !tpl.triggers) continue
        for (const t of tpl.triggers) {
          if (t.on !== name) continue
          if (t.while != null) { if (card._z.split('@')[0] !== t.while) continue } else if (data.card?.id !== card.id) continue
          const sc = this.scope({ event: data, this: card, me: card._o ? this.player(card._o) : this.current })
          if (t.if != null && !truthy(this.eval(t.if, sc))) continue
          this.run(t.do, sc)
          if (this.state.over) return
        }
      }
    } finally {
      this.depth--
    }
  }

  /** @param {string[]} winners @param {string} reason */
  finish (winners, reason) {
    if (this.state.over) return
    this.state.over = { winners, reason }
  }

  /** @param {string} id */
  enterPhase (id) {
    const st = this.state
    const idx = this.rules.turn.phases.findIndex((/** @type {any} */ p) => p.id === id)
    if (idx < 0) throw new RuleError('unknown-phase', id)
    st.phase = id
    const ph = this.rules.turn.phases[idx]
    this.fire('phaseStart', { phase: id, player: this.current })
    this.run(ph.enter, this.scope({ me: this.current }))
    if (!this.pending && ph.auto) {
      const nxt = this.rules.turn.phases[idx + 1]
      this.pending = nxt ? { type: 'phase', id: nxt.id } : { type: 'endTurn' }
    }
  }

  /** Aplica las transiciones pendientes hasta que la partida se quede quieta. */
  settle () {
    const st = this.state
    for (let n = 0; this.pending && !st.over; n++) {
      if (n > MAX_TRANSITIONS) throw new RuleError('phase-loop', 'too many phase changes in one move')
      const p = this.pending
      this.pending = null
      if (p.type === 'phase') { this.enterPhase(p.id); continue }
      this.fire('turnEnd', { player: this.current })
      if (st.over) break
      const nxt = p.next != null ? (typeof p.next === 'string' ? this.player(p.next) : p.next) : this.nextPlayer(this.current)
      if (!this.isPlayer(nxt)) throw new RuleError('bad-next-player', JSON.stringify(p.next)?.slice(0, 40))
      st.current = nxt.index
      st.turn++
      this.fire('turnStart', { player: this.current })
      if (!st.over && !this.pending) this.enterPhase(this.rules.turn.phases[0].id)
    }
    this.checkEnd()
    // Quien juega no puede seguir en un turno si quedó fuera: pasa al siguiente.
    if (!st.over && this.current.out && st.players.some((/** @type {any} */ p) => !p.out)) {
      this.pending = { type: 'endTurn' }
      this.settle()
    }
  }

  checkEnd () {
    const st = this.state
    if (st.over) return
    for (const e of this.rules.end || []) {
      const sc = this.scope({ me: this.current })
      if (truthy(this.eval(e.if, sc))) {
        this.finish(this.list(this.eval(e.winners, sc)).map(p => p.id), e.reason || 'rules')
        return
      }
    }
    // Si solo queda un bando en juego, ganó ese bando.
    const alive = st.players.filter((/** @type {any} */ p) => !p.out)
    if (alive.length && alive.every((/** @type {any} */ p) => this.allies(p, alive[0])) && alive.length < st.players.length) {
      this.finish(alive.map((/** @type {any} */ p) => p.id), 'last-standing')
    }
  }
}

const GAME = Object.freeze({ game: true })

/** @param {any} state @param {string} name @param {Record<string, any>} data */
function st_events (state, name, data) {
  if (name === 'move') {
    state.events.push({ type: 'move', card: data.card.id, from: data.from.zone, to: data.to.zone })
  } else if (!['phaseStart'].includes(name)) {
    /** @type {Record<string, any>} */
    const plain = {}
    for (const [k, v] of Object.entries(data)) plain[k] = v && typeof v === 'object' && 'id' in v ? v.id : v
    state.events.push({ type: name, ...plain })
  }
  if (state.events.length > 200) state.events.splice(0, state.events.length - 200)
}

// ─────────────────────────────────────────────────────────── estado ──

/**
 * Estado inicial: jugadores, cartas en sus zonas de partida, `setup` y el primer turno.
 * @param {any} rules ya compiladas
 * @param {string[]} seats
 * @param {() => number} rng
 */
export function initialState (rules, seats, rng) {
  if (seats.length < rules.players.min || seats.length > rules.players.max) {
    throw new RuleError('bad-player-count', `${seats.length} (min ${rules.players.min}, max ${rules.players.max})`)
  }
  const pvars = rules.vars?.player || {}
  const players = seats.map((id, index) => ({
    ...structuredClone(pvars),
    id,
    index,
    team: rules.teams ? index % rules.teams : null,
    out: false
  }))
  /** @type {Record<string, string[]>} */
  const zones = {}
  for (const [name, z] of Object.entries(rules.zones)) {
    if (/** @type {any} */ (z).owner === 'shared') zones[name] = []
    else for (const p of players) zones[`${name}@${p.id}`] = []
  }
  /** @type {Record<string, any>} */
  const cards = {}
  let n = 0
  rules.cards.forEach((/** @type {any} */ tpl, /** @type {number} */ ti) => {
    const variants = tpl.product ? cartesian(tpl.product) : [{}]
    const zoneName = tpl.zone || 'deck'
    const owners = rules.zones[zoneName].owner === 'player' ? players.map(p => p.id) : [null]
    const base = { ...tpl }
    for (const k of ['product', 'copies', 'zone', 'triggers']) delete base[k]
    for (const owner of owners) {
      for (const v of variants) {
        for (let c = 0; c < (tpl.copies ?? 1); c++) {
          const id = `c${++n}`
          const key = owner ? `${zoneName}@${owner}` : zoneName
          cards[id] = { ...structuredClone(base), ...structuredClone(v), id, tpl: ti, _z: key, _o: owner, _home: owner }
          zones[key].push(id)
        }
      }
    }
  })
  const state = {
    format: FORMAT,
    players,
    current: 0,
    turn: 1,
    phase: rules.turn.phases[0].id,
    vars: structuredClone(rules.vars?.game || {}),
    cards,
    zones,
    log: [],
    events: [],
    over: null
  }
  const run = new Run(rules, state, rng)
  run.run(rules.setup, run.scope({ me: run.current }))
  if (rules.turn.first != null && !state.over) {
    const f = run.eval(rules.turn.first, run.scope({}))
    const p = typeof f === 'number' ? run.host.builtins.player(f) : (typeof f === 'string' ? run.player(f) : f)
    if (!run.isPlayer(p)) throw new RuleError('bad-first-player', JSON.stringify(f)?.slice(0, 40))
    state.current = p.index
  }
  if (!state.over) {
    run.fire('gameStart', {})
    run.fire('turnStart', { player: run.current })
    if (!run.pending) run.enterPhase(rules.turn.phases[0].id)
    run.settle()
  }
  state.events = []
  return state
}

/** @param {any[][]} lists */
function cartesian (lists) {
  /** @type {Record<string, any>[]} */
  let out = [{}]
  for (const l of lists) out = out.flatMap(acc => l.map(x => ({ ...acc, ...(typeof x === 'object' ? x : { value: x }) })))
  return out
}

/**
 * Las acciones que `seat` puede empezar ahora, con sus parámetros (sin resolver).
 * @param {any} rules @param {any} state @param {string} seat @param {() => number} [rng]
 */
export function availableActions (rules, state, seat, rng = noRng) {
  if (state.over) return []
  const run = new Run(rules, state, rng) // solo lee: las expresiones no modifican nada
  const me = run.player(seat)
  if (!me || me.out) return []
  const out = []
  for (const [name, a] of Object.entries(/** @type {Record<string, any>} */ (rules.actions || {}))) {
    if (!actionOpen(run, name, a, me)) continue
    // Una acción cuyo primer parámetro no tiene ninguna opción no se puede hacer: no se ofrece.
    const p0 = (a.params || [])[0]
    if (p0 && !p0.optional && p0.type !== 'cards' && paramChoices(run, p0, run.scope({ me })).length === 0) continue
    out.push({ name, label: a.label ?? name, params: (a.params || []).map((/** @type {any} */ p) => ({ name: p.name, type: p.type, label: p.label ?? p.name, min: p.min, max: p.max, optional: !!p.optional })) })
  }
  return out
}

/** @param {Run} run @param {string} name @param {any} a @param {any} me */
function actionOpen (run, name, a, me) {
  const st = run.state
  const who = a.who || 'current'
  const isCurrent = me.index === st.current
  if (who === 'current' && !isCurrent) return false
  if (who === 'others' && isCurrent) return false
  const phase = run.rules.turn.phases.find((/** @type {any} */ p) => p.id === st.phase)
  const inPhase = a.phases === 'any' || (Array.isArray(a.phases) ? a.phases.includes(st.phase) : (phase?.actions || []).includes(name))
  if (!inPhase) return false
  if (a.when != null && !truthy(run.eval(a.when, run.scope({ me })))) return false
  return true
}

/**
 * Las opciones del primer parámetro que falta en `args`. Cuando no falta ninguno,
 * `{ done: true, valid }` dice si la jugada entera pasa las reglas.
 * @param {any} rules @param {any} state @param {string} seat @param {string} name @param {Record<string, any>} args
 * @param {() => number} [rng]
 */
export function paramOptions (rules, state, seat, name, args = {}, rng = noRng) {
  const run = new Run(rules, state, rng) // solo lee: las expresiones no modifican nada
  const me = run.player(seat)
  const a = rules.actions?.[name]
  if (!me || !a || !actionOpen(run, name, a, me)) return { error: 'action-not-available' }
  const bound = /** @type {Record<string, any>} */ ({})
  for (const p of a.params || []) {
    const opts = paramChoices(run, p, run.scope({ me, ...bound }))
    if (!(p.name in args)) {
      return { param: { name: p.name, type: p.type, label: p.label ?? p.name, min: p.min ?? (p.type === 'cards' ? 0 : 1), max: p.max ?? (p.type === 'cards' ? opts.length : 1), optional: !!p.optional }, options: opts.map(o => ref(run, o)) }
    }
    const r = resolveArg(run, p, args[p.name], opts)
    if (r.error) return { error: r.error, at: p.name }
    bound[p.name] = r.value
  }
  const ok = a.if == null || truthy(run.eval(a.if, run.scope({ me, ...bound })))
  return { done: true, valid: ok }
}

/** @param {Run} run @param {any} p @param {Scope} scope */
function paramChoices (run, p, scope) {
  const v = run.eval(p.options, scope)
  return p.type === 'choice' ? (Array.isArray(v) ? v : [v]) : run.list(v)
}

/** Cómo se nombra una opción en una jugada: cartas y jugadores por id, el resto por valor. @param {Run} run @param {any} o */
function ref (run, o) {
  if (run.isCard(o)) return { kind: 'card', id: o.id }
  if (run.isPlayer(o)) return { kind: 'player', id: o.id }
  return { kind: 'value', value: o }
}

/** @param {Run} run @param {any} p @param {any} raw @param {any[]} opts */
function resolveArg (run, p, raw, opts) {
  /** @param {any} x */
  const pick = (x) => opts.find(o => (run.isCard(o) || run.isPlayer(o)) ? o.id === x : same(o, x))
  if (p.type === 'cards') {
    if (!Array.isArray(raw)) return { error: 'bad-arg' }
    if (new Set(raw).size !== raw.length) return { error: 'repeated-arg' }
    const vals = raw.map(pick)
    if (vals.some(v => v === undefined)) return { error: 'arg-not-allowed' }
    const min = p.min ?? 0
    const max = p.max ?? Infinity
    if (vals.length < min || vals.length > max) return { error: 'arg-count' }
    return { value: vals }
  }
  if (raw == null && p.optional) return { value: null }
  const v = pick(raw)
  if (v === undefined) return { error: 'arg-not-allowed' }
  return { value: v }
}

const noRng = () => { throw new RuleError('no-random-here', 'random is only allowed while applying a move') }

/**
 * Aplica una jugada. Devuelve el estado nuevo; el que entra no se toca. Lanza
 * `RuleError` si la jugada no vale (y la acción no tiene `onInvalid`).
 * @param {any} rules @param {any} state @param {string} seat
 * @param {{ action: string, args?: Record<string, any> }} move
 * @param {() => number} rng
 */
export function applyMove (rules, state, seat, move, rng) {
  if (state.view !== undefined) throw new RuleError('view-not-state', 'moves apply to the full state, not to a view')
  if (state.over) throw new RuleError('game-over')
  const st = structuredClone(state)
  st.events = []
  const run = new Run(rules, st, rng)
  const me = run.player(seat)
  if (!me) throw new RuleError('not-a-player', seat)
  if (move?.action === '$resign') {
    me.out = true
    st.events.push({ type: 'resign', player: me.id })
    if (st.current === me.index && !st.over) {
      const alive = st.players.filter((/** @type {any} */ p) => !p.out)
      if (alive.length) run.pending = { type: 'endTurn' }
    }
    run.settle()
    return st
  }
  if (me.out) throw new RuleError('player-out')
  const a = rules.actions?.[move?.action]
  if (!a) throw new RuleError('unknown-action', String(move?.action))
  if (!actionOpen(run, move.action, a, me)) throw new RuleError('action-not-available', move.action)
  const args = move.args || {}
  const bound = /** @type {Record<string, any>} */ ({})
  for (const p of a.params || []) {
    const opts = paramChoices(run, p, run.scope({ me, ...bound }))
    const r = resolveArg(run, p, args[p.name], opts)
    if (r.error) throw new RuleError(r.error, p.name)
    bound[p.name] = r.value
  }
  const scope = run.scope({ me, ...bound })
  const ok = a.if == null || truthy(run.eval(a.if, scope))
  if (!ok) {
    if (!a.onInvalid) throw new RuleError('invalid-move', typeof a.error === 'string' ? a.error : move.action)
    st.events.push({ type: 'invalid', action: move.action, player: me.id })
    run.run(a.onInvalid, scope)
  } else {
    st.events.push({ type: 'action', action: move.action, player: me.id })
    run.run(a.do, scope)
  }
  run.settle()
  return st
}

/**
 * Lo que ve `seat` (o un espectador, con `null`). Tiene la MISMA forma que el estado,
 * para que quien solo recibe la vista pueda preguntar sus acciones y opciones con las
 * mismas funciones; las cartas que no puede ver se cambian por huecos sin propiedades
 * (`hidden: true`) cuyo id dice la zona y la posición, no qué carta es.
 * @param {any} rules @param {any} state @param {string | null} seat
 */
export function viewFor (rules, state, seat) {
  /** @type {Record<string, string[]>} */
  const zones = {}
  /** @type {Record<string, any>} */
  const cards = {}
  /** @type {Set<string>} */
  const visible = new Set()
  for (const [key, ids] of Object.entries(/** @type {Record<string, string[]>} */ (state.zones))) {
    const [name, owner] = key.split('@')
    const vis = rules.zones[name].visibility
    const sees = vis === 'all' || (vis === 'owner' && owner != null && owner === seat)
    if (sees) {
      zones[key] = ids.slice()
      for (const id of ids) { visible.add(id); cards[id] = structuredClone(state.cards[id]) }
    } else {
      zones[key] = ids.map((_, i) => {
        const hid = `?${key}#${i}`
        cards[hid] = { id: hid, hidden: true, tpl: -1, _z: key, _o: owner || null }
        return hid
      })
    }
  }
  const events = state.events.map((/** @type {any} */ e) =>
    e.type === 'move' && !visible.has(e.card) ? { ...e, card: null } : e)
  return { ...state, players: structuredClone(state.players), vars: structuredClone(state.vars), zones, cards, events, log: state.log.slice(), view: seat }
}

/**
 * Cara de una carta para dibujarla: título, subtítulo, color y estadísticas, según
 * `display` de las reglas. Las expresiones ven la carta como `this`.
 * @param {any} rules @param {any} card carta del estado o de una vista
 */
export function cardFace (rules, card) {
  const d = rules.display || {}
  const st = { players: [], current: 0, turn: 0, phase: '', vars: {}, cards: {}, zones: {}, log: [], events: [], over: null }
  const run = new Run(rules, st, noRng)
  const c = { _z: '', _o: null, ...card }
  const sc = run.rootScope().child({ this: c })
  /** @param {any} src @param {any} dflt */
  const ev = (src, dflt) => { if (src == null) return dflt; try { return run.eval(src, sc) } catch { return dflt } }
  return {
    title: ev(d.title, card.name ?? card.id),
    subtitle: ev(d.subtitle, null),
    text: ev(d.text, null),
    color: ev(d.color, null),
    stats: (d.stats || []).map((/** @type {any} */ s) => ({ label: s.label, icon: s.icon ?? null, value: ev(s.value, null) })).filter((/** @type {any} */ s) => s.value != null)
  }
}

/**
 * Lo que se enseña de cada jugador (vida, puntos…), según `display.player`. Las
 * expresiones ven al jugador como `this` y el resto del estado (o de la vista).
 * @param {any} rules @param {any} state estado o vista @param {string} seat
 */
export function playerFace (rules, state, seat) {
  const run = new Run(rules, structuredClone(state), noRng)
  const p = run.player(seat)
  if (!p) return []
  const sc = run.scope({ this: p, me: p })
  return ((rules.display || {}).player || []).map((/** @type {any} */ s) => {
    let value = null
    try { value = run.eval(s.value, sc) } catch { value = null }
    return { label: s.label, icon: s.icon ?? null, value }
  })
}

/**
 * Motor con la interfaz de `@dotrino/lobby`. Los asientos se fijan con `setSeats`
 * antes de empezar (el lobby llama a `initialState(rng)` sin decir quién juega).
 * @param {any} rawRules
 * @param {{ seats?: string[] }} [opts]
 */
export function makeEngine (rawRules, opts = {}) {
  // Copia en JSON plano: las reglas pueden llegar envueltas (un proxy reactivo de Vue) y
  // nadie de fuera debe poder cambiarlas a mitad de partida.
  const rules = compile(JSON.parse(JSON.stringify(rawRules)))
  let seats = opts.seats || null
  return {
    rules,
    /** @param {string[]} s */
    setSeats (s) { seats = s.slice() },
    /** @param {() => number} rng */
    initialState (rng) {
      if (!seats) throw new RuleError('no-seats', 'call setSeats first')
      return initialState(rules, seats, rng)
    },
    /** @param {any} state @param {any} action @param {{ seat: string, rng: () => number }} ctx */
    reducer (state, action, ctx) {
      return applyMove(rules, state, ctx.seat, action, ctx.rng)
    },
    /** @param {any} state @param {string | null} seat */
    view (state, seat) { return viewFor(rules, state, seat) },
    /** @param {any} state */
    isOver (state) {
      if (!state.over) return null
      return { winner: state.over.winners.join('+'), reason: state.over.reason }
    },
    /** @param {any} state @param {string} seat */
    actions (state, seat) { return availableActions(rules, state, seat) },
    /** @param {any} state @param {string} seat @param {string} name @param {Record<string, any>} args */
    options (state, seat, name, args) { return paramOptions(rules, state, seat, name, args) },
    /** @param {any} card */
    face (card) { return cardFace(rules, card) },
    /** @param {any} state @param {string} seat */
    playerFace (state, seat) { return playerFace(rules, state, seat) }
  }
}

/** Azar determinista para jugar en un solo aparato o en pruebas (mulberry32). @param {number} seed */
export function seededRng (seed) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6D2B79F5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
