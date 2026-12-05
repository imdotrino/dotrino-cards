import { readFileSync } from 'node:fs'
import { makeEngine, seededRng } from '../src/index.js'

/** @param {string} id */
export function loadRules (id) {
  return JSON.parse(readFileSync(new URL(`../rules/${id}.json`, import.meta.url), 'utf8'))
}

/**
 * Un jugador que elige al azar entre lo que el motor le ofrece. Pregunta con la VISTA
 * (lo que tendría un invitado en red), no con el estado entero.
 * @param {any} engine @param {any} state @param {string} seat @param {() => number} rnd
 */
export function randomMove (engine, state, seat, rnd) {
  const view = engine.view(state, seat)
  const acts = engine.actions(view, seat)
  const order = acts.slice().sort(() => rnd() - 0.5)
  for (const a of order) {
    for (let attempt = 0; attempt < 30; attempt++) {
      const args = {}
      let r = engine.options(view, seat, a.name, args)
      let dead = false
      while (!r.done) {
        if (r.error) { dead = true; break }
        const opts = r.options
        if (r.param.type === 'cards') {
          const pick = opts.filter(() => rnd() < (attempt < 25 ? 0.35 : 0)).map(o => o.id)
          args[r.param.name] = pick.slice(0, r.param.max)
        } else {
          if (!opts.length) { dead = true; break }
          const o = opts[Math.floor(rnd() * opts.length)]
          args[r.param.name] = o.kind === 'value' ? o.value : o.id
        }
        r = engine.options(view, seat, a.name, args)
      }
      if (dead) break
      if (r.valid) return { action: a.name, args }
    }
  }
  return null
}

/**
 * Juega una partida entera con jugadores al azar.
 * @param {any} rules @param {number} seed @param {number} nPlayers @param {number} [maxMoves]
 */
export function playout (rules, seed, nPlayers, maxMoves = 3000) {
  const seats = Array.from({ length: nPlayers }, (_, i) => `p${i + 1}`)
  const engine = makeEngine(rules, { seats })
  const rng = seededRng(seed)
  const rnd = seededRng(seed * 7 + 1)
  let state = engine.initialState(rng)
  let moves = 0
  while (!engine.isOver(state) && moves < maxMoves) {
    const seat = state.players[state.current].id
    const mv = randomMove(engine, state, seat, rnd) || { action: '$resign' }
    state = engine.reducer(state, mv, { seat, rng })
    moves++
  }
  return { engine, state, moves }
}
