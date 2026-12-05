import test from 'node:test'
import assert from 'node:assert/strict'
import { parse, evaluate, Scope, StepBudget, RuleError } from '../src/expr.js'

/** @param {string} src @param {Record<string, any>} [vars] */
function ev (src, vars = {}) {
  const host = {
    budget: new StepBudget(10000),
    get: (/** @type {any} */ o, /** @type {string} */ n) => o[n],
    builtins: { count: (/** @type {any[]} */ l) => l.length, any: (/** @type {any[]} */ l, /** @type {any} */ f) => l.some(x => host.call(f, [x])) },
    call (/** @type {any} */ f, /** @type {any[]} */ a) {
      const v = /** @type {Record<string, any>} */ ({}); f.lambda.params.forEach((/** @type {string} */ p, /** @type {number} */ i) => { v[p] = a[i] })
      return evaluate(f.lambda.body, f.scope.child(v), host)
    }
  }
  return evaluate(parse(src), new Scope(vars), host)
}

test('aritmética y precedencia', () => {
  assert.equal(ev('1 + 2 * 3'), 7)
  assert.equal(ev('(1 + 2) * 3'), 9)
  assert.equal(ev('10 % 4 - -1'), 3)
  assert.equal(ev("'a' + 1"), 'a1')
})

test('lógica, ternario y comparación', () => {
  assert.equal(ev('1 < 2 && 2 <= 2 || false'), true)
  assert.equal(ev('!true ? 1 : 2'), 2)
  assert.equal(ev("x == null ? 'nada' : x", { x: null }), 'nada')
})

test('listas, índices, propiedades y lambdas', () => {
  assert.equal(ev('[1, 2, 3][1]'), 2)
  assert.equal(ev('o.a.b', { o: { a: { b: 5 } } }), 5)
  assert.equal(ev('any(l, x => x > 2)', { l: [1, 2, 3] }), true)
  assert.equal(ev('l.count(l)', { l: [1, 2] }), 2)
})

test('errores con código', () => {
  assert.throws(() => ev('nadie'), (/** @type {any} */ e) => e instanceof RuleError && e.code === 'unknown-name')
  assert.throws(() => parse('1 +'), (/** @type {any} */ e) => e.code === 'bad-expression')
  assert.throws(() => ev('1 / 0'), (/** @type {any} */ e) => e.code === 'division-by-zero')
})

test('el tope de pasos corta una recursión sin fin', () => {
  const host = {
    budget: new StepBudget(500),
    get: () => null,
    builtins: {},
    call (/** @type {any} */ f, /** @type {any[]} */ a) { return evaluate(f.lambda.body, f.scope.child({ f, x: a[0] }), host) }
  }
  const tree = parse('f(1)')
  const loop = { lambda: parse('x => f(x)'), scope: new Scope({}) }
  loop.scope = new Scope({ f: loop })
  assert.throws(() => evaluate(tree, new Scope({ f: loop }), host), (/** @type {any} */ e) => e.code === 'step-limit')
})
