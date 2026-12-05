import test from 'node:test'
import assert from 'node:assert/strict'
import { compile, makeEngine, seededRng, RuleError } from '../src/index.js'
import { loadRules, playout } from './helpers.js'

const SETS = ['ocho-locos', 'monstruos', 'cuarenta']

for (const id of SETS) {
  test(`${id}: las reglas compilan`, () => { compile(loadRules(id)) })

  for (const n of [2, 4]) {
    test(`${id}: ${n} jugadores al azar terminan la partida`, () => {
      for (let seed = 1; seed <= 6; seed++) {
        const { engine, state, moves } = playout(loadRules(id), seed, n)
        assert.ok(engine.isOver(state), `semilla ${seed}: sin terminar tras ${moves} jugadas`)
      }
    })
  }

  test(`${id}: la misma semilla da la misma partida`, () => {
    const a = playout(loadRules(id), 42, 2)
    const b = playout(loadRules(id), 42, 2)
    assert.deepEqual(a.state, b.state)
  })

  test(`${id}: la vista no enseña cartas ajenas ni el mazo`, () => {
    const rules = loadRules(id)
    const engine = makeEngine(rules, { seats: ['p1', 'p2'] })
    const state = engine.initialState(seededRng(3))
    const v = engine.view(state, 'p1')
    for (const [key, ids] of Object.entries(v.zones)) {
      const [name, owner] = key.split('@')
      const vis = rules.zones[name].visibility
      const shouldSee = vis === 'all' || (vis === 'owner' && owner === 'p1')
      for (const cid of /** @type {string[]} */ (ids)) {
        assert.equal(!!v.cards[cid].hidden, !shouldSee, `${key}`)
        if (!shouldSee) assert.deepEqual(Object.keys(v.cards[cid]).sort(), ['_o', '_z', 'hidden', 'id', 'tpl'])
      }
    }
    assert.throws(() => engine.reducer(v, { action: 'x' }, { seat: 'p1', rng: seededRng(1) }), (/** @type {any} */ e) => e.code === 'view-not-state')
  })
}

test('compile dice la ruta exacta del fallo', () => {
  const r = loadRules('ocho-locos')
  r.actions.play.do[0].move = 'card +'
  assert.throws(() => compile(r), (/** @type {any} */ e) => e instanceof RuleError && e.code === 'bad-rules' && e.message.includes('actions.play.do[0].move'))
})

test('una jugada no permitida se rechaza y no toca el estado', () => {
  const engine = makeEngine(loadRules('ocho-locos'), { seats: ['p1', 'p2'] })
  const rng = seededRng(5)
  const s = engine.initialState(rng)
  const other = s.players[(s.current + 1) % 2].id
  const before = JSON.stringify(s)
  assert.throws(() => engine.reducer(s, { action: 'pass' }, { seat: other, rng }), (/** @type {any} */ e) => e.code === 'action-not-available')
  assert.equal(JSON.stringify(s), before)
})

test('cuarenta: un levante inválido da 10 al otro equipo', () => {
  const engine = makeEngine(loadRules('cuarenta'), { seats: ['p1', 'p2'] })
  const rng = seededRng(11)
  let s = engine.initialState(rng)
  const me = s.players[s.current]
  const hand = s.zones[`hand@${me.id}`].map((/** @type {string} */ id) => s.cards[id])
  // Primera jugada: la mesa está vacía, así que se bota una carta sin levantar.
  s = engine.reducer(s, { action: 'play', args: { card: hand[0].id, captured: [] } }, { seat: me.id, rng })
  const p2 = s.players[s.current]
  const h2 = s.zones[`hand@${p2.id}`].map((/** @type {string} */ id) => s.cards[id])
  const onTable = s.cards[s.zones.table[0]]
  const wrong = h2.find((/** @type {any} */ c) => c.seq !== onTable.seq && !(c.sum != null && onTable.sum != null && false))
  const before = [...s.vars.score]
  s = engine.reducer(s, { action: 'play', args: { card: wrong.id, captured: [onTable.id] } }, { seat: p2.id, rng })
  assert.equal(s.vars.score[me.team], before[me.team] + 10)
})

test('monstruos: guardia obliga a atacarla primero', () => {
  const rules = loadRules('monstruos')
  const engine = makeEngine(rules, { seats: ['p1', 'p2'] })
  const rng = seededRng(2)
  const s = engine.initialState(rng)
  const me = s.players[s.current]
  const opp = s.players[(s.current + 1) % 2]
  // Pone a mano un atacante listo y una guardia rival.
  const mine = Object.values(s.cards).find((/** @type {any} */ c) => c._home === me.id && c.attack > 0)
  const guard = Object.values(s.cards).find((/** @type {any} */ c) => c._home === opp.id && c.keywords.includes('guardia'))
  for (const [c, z] of [[mine, `board@${me.id}`], [guard, `board@${opp.id}`]]) {
    const card = /** @type {any} */ (c)
    s.zones[card._z].splice(s.zones[card._z].indexOf(card.id), 1)
    s.zones[z].push(card.id); card._z = z; card.damage = 0; card.ready = true
  }
  const r = engine.options(s, me.id, 'attack', { attacker: /** @type {any} */ (mine).id })
  assert.deepEqual(r.options.map((/** @type {any} */ o) => o.id), [/** @type {any} */ (guard).id])
})
