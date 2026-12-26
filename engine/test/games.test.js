import test from 'node:test'
import assert from 'node:assert/strict'
import { compile, countCards, makeEngine, minPlayers, playerCounts, seededRng, RuleError } from '../src/index.js'
import { loadRules, playout } from './helpers.js'

const SETS = ['crazy-eights', 'monsters', 'cuarenta']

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

  test(`${id}: countCards cuenta las cartas que crea la partida`, () => {
    const rules = compile(loadRules(id))
    for (const n of [2, 4]) {
      const seats = Array.from({ length: n }, (_, i) => `p${i + 1}`)
      const state = makeEngine(rules, { seats }).initialState(seededRng(1))
      assert.equal(countCards(rules, n), Object.keys(state.cards).length)
    }
  })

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
  const r = loadRules('crazy-eights')
  r.actions.play.do[0].move = 'card +'
  assert.throws(() => compile(r), (/** @type {any} */ e) => e instanceof RuleError && e.code === 'bad-rules' && e.message.includes('actions.play.do[0].move'))
})

test('una jugada no permitida se rechaza y no toca el estado', () => {
  const engine = makeEngine(loadRules('crazy-eights'), { seats: ['p1', 'p2'] })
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

test('monsters: una carta con guard obliga a atacarla primero', () => {
  const rules = loadRules('monsters')
  const engine = makeEngine(rules, { seats: ['p1', 'p2'] })
  const rng = seededRng(2)
  const s = engine.initialState(rng)
  const me = s.players[s.current]
  const opp = s.players[(s.current + 1) % 2]
  // Pone a mano un atacante listo y una guardia rival.
  const mine = Object.values(s.cards).find((/** @type {any} */ c) => c._home === me.id && c.attack > 0)
  const guard = Object.values(s.cards).find((/** @type {any} */ c) => c._home === opp.id && c.keywords.includes('guard'))
  for (const [c, z] of [[mine, `board@${me.id}`], [guard, `board@${opp.id}`]]) {
    const card = /** @type {any} */ (c)
    s.zones[card._z].splice(s.zones[card._z].indexOf(card.id), 1)
    s.zones[z].push(card.id); card._z = z; card.damage = 0; card.ready = true
  }
  const r = engine.options(s, me.id, 'attack', { attacker: /** @type {any} */ (mine).id })
  assert.deepEqual(r.options.map((/** @type {any} */ o) => o.id), [/** @type {any} */ (guard).id])
})

/** @param {number} n */
const seatsFor = (n) => Array.from({ length: n }, (_, i) => `p${i + 1}`)

test('cuarenta: se juega entre 2 o entre 4, y con otra cantidad no empieza', () => {
  const rules = compile(loadRules('cuarenta'))
  assert.deepEqual(playerCounts(rules), [2, 4])
  assert.equal(minPlayers(rules), 2)
  for (const n of [1, 3, 5]) {
    assert.throws(() => makeEngine(rules, { seats: seatsFor(n) }).initialState(seededRng(1)),
      (/** @type {any} */ e) => e instanceof RuleError && e.code === 'bad-player-count' && e.detail === `${n} (allowed: 2, 4)`)
  }
})

test('cuarenta: entre 4 se juega en parejas alternadas', () => {
  const s = makeEngine(loadRules('cuarenta'), { seats: seatsFor(4) }).initialState(seededRng(1))
  assert.deepEqual(s.players.map((/** @type {any} */ p) => p.team), [0, 1, 0, 1])
})

for (const n of [2, 4]) {
  test(`cuarenta: 20 partidas completas al azar entre ${n}`, () => {
    for (let seed = 100; seed < 120; seed++) {
      const { engine, state, moves } = playout(loadRules('cuarenta'), seed, n)
      assert.ok(engine.isOver(state), `semilla ${seed}: sin terminar tras ${moves} jugadas`)
      assert.equal(state.over.reason, 'forty')
      assert.equal(state.over.winners.length, n / 2)
    }
  })
}

/**
 * El levante, probando todas las formas: la carta (o dos que la sumen) y después la escalera.
 * @param {any[]} cards @param {number} v @param {boolean} [atBase] @returns {boolean}
 */
function capturable (cards, v, atBase = true) {
  if (!cards.length) return true
  /** @param {any[]} gone */
  const rest = (...gone) => cards.filter(c => !gone.includes(c))
  if (cards.some(c => c.seq === v && capturable(rest(c), v + 1, false))) return true
  return atBase && v <= 7 && cards.some(a => a.sum != null && cards.some(b => b !== a && b.sum != null && a.sum + b.sum === v && capturable(rest(a, b), v + 1, false)))
}

test('cuarenta: el levante coincide con probar todas las formas, y levantar media baraja no pasa el tope', () => {
  const engine = makeEngine(loadRules('cuarenta'), { seats: ['p1', 'p2'] })
  const s = engine.initialState(seededRng(1))
  const rnd = seededRng(9)
  const all = /** @type {any[]} */ (Object.values(s.cards))
  /** ¿Vale levantar `captured` con `card`? Se arma la mesa a mano. @param {any} card @param {any[]} captured */
  const valid = (card, captured) => {
    for (const key of Object.keys(s.zones)) s.zones[key] = []
    for (const c of all) {
      c._z = c === card ? 'hand@p1' : captured.includes(c) ? 'table' : 'deck'
      s.zones[c._z].push(c.id)
    }
    s.current = 0
    const r = engine.options(s, 'p1', 'play', { card: card.id, captured: captured.map(c => c.id) })
    assert.equal(r.done, true, JSON.stringify(r))
    return r.valid
  }
  const seen = { yes: 0, no: 0 }
  for (let i = 0; i < 3000; i++) {
    const deck = all.slice()
    for (let j = deck.length - 1; j > 0; j--) { const k = Math.floor(rnd() * (j + 1)); [deck[j], deck[k]] = [deck[k], deck[j]] }
    const card = /** @type {any} */ (deck.pop())
    /** @type {any[]} */
    const captured = []
    /** @param {(c: any) => boolean} f */
    const take = (f) => { const at = deck.findIndex(f); if (at >= 0) captured.push(deck.splice(at, 1)[0]) }
    // La mitad parte de un levante bueno; a veces le sobra una carta.
    if (i % 2) {
      if (rnd() < 0.5 && card.seq > 1 && card.seq <= 7) {
        const a = 1 + Math.floor(rnd() * (card.seq - 1))
        take(c => c.seq === a); take(c => c.seq === card.seq - a)
      } else take(c => c.seq === card.seq)
      for (let v = card.seq + 1; v <= 10 && rnd() < 0.7; v++) take(c => c.seq === v)
      if (rnd() < 0.3) take(() => true)
    } else for (let k = 1 + Math.floor(rnd() * 4); k > 0; k--) take(() => true)
    const expected = capturable(captured, card.seq)
    seen[expected ? 'yes' : 'no']++
    assert.equal(valid(card, captured), expected, `${card.rank} ← ${captured.map(c => c.rank).join(' ')}`)
  }
  assert.ok(seen.yes > 500 && seen.no > 500, JSON.stringify(seen))
  for (const card of all) for (const n of [20, 39]) assert.equal(valid(card, all.filter(c => c !== card).slice(0, n)), false)
})

test('players con min y max: valen todas las cantidades del rango', () => {
  const rules = compile(loadRules('crazy-eights'))
  const min = /** @type {number} */ (rules.players.min)
  const max = /** @type {number} */ (rules.players.max)
  assert.equal(minPlayers(rules), min)
  const counts = playerCounts(rules)
  assert.deepEqual([counts[0], counts.at(-1), counts.length], [min, max, max - min + 1])
  for (const n of counts) makeEngine(rules, { seats: seatsFor(n) }).initialState(seededRng(1))
  for (const n of [min - 1, max + 1]) {
    assert.throws(() => makeEngine(rules, { seats: seatsFor(n) }).initialState(seededRng(1)),
      (/** @type {any} */ e) => e.code === 'bad-player-count' && e.detail === `${n} (min ${min}, max ${max})`)
  }
})

test('compile valida players', () => {
  /** @type {Array<[unknown, string]>} */
  const bad = [
    [undefined, 'players: '],
    [{}, 'players: '],
    [{ min: 2 }, 'players: '],
    [{ min: 3, max: 2 }, 'players: '],
    [{ min: 2, max: 4, counts: [2, 4] }, 'players: '],
    [{ max: 4, counts: [2, 4] }, 'players: '],
    [{ counts: [] }, 'players.counts: '],
    [{ counts: 2 }, 'players.counts: '],
    [{ counts: null }, 'players.counts: '],
    [{ counts: [0, 2] }, 'players.counts[0]: '],
    [{ counts: [2, '4'] }, 'players.counts[1]: '],
    [{ counts: [2, 2.5] }, 'players.counts[1]: '],
    [{ counts: [2, 2] }, 'players.counts[1]: '],
    [{ counts: [4, 2] }, 'players.counts[1]: ']
  ]
  for (const [players, path] of bad) {
    assert.throws(() => compile({ ...loadRules('cuarenta'), players }),
      (/** @type {any} */ e) => e instanceof RuleError && e.code === 'bad-rules' && !!e.detail?.startsWith(path), JSON.stringify(players))
  }
  for (const players of [{ counts: [3] }, { counts: [2, 4, 6] }, { min: 1, max: 1 }]) compile({ ...loadRules('cuarenta'), players })
})
