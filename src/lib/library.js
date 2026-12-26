// La biblioteca de juegos: los que vienen con la app y los del usuario.
//
//   cards.games   { id, rules, created, ts }   un juego por entrada; id = uuid
//
// Los de fábrica no se guardan: vienen en @dotrino/cards. El almacén fusiona por id y
// entre aparatos gana el `ts` más alto.
import { compile } from '@dotrino/cards'
import monsters from '@dotrino/cards/rules/monsters.json'
import crazyEights from '@dotrino/cards/rules/crazy-eights.json'
import cuarenta from '@dotrino/cards/rules/cuarenta.json'
import { getStore } from '../services/store.js'

/** @typedef {import('../types').Game} Game */
/** @typedef {import('@dotrino/cards').Rules} Rules */

export const GAMES = 'cards.games'

/** @type {Game[]} */
export const FACTORY = [monsters, crazyEights, cuarenta].map((r) => ({
  id: `factory:${r.id}`,
  rules: /** @type {Rules} */ (/** @type {unknown} */ (r)),
  factory: true,
  created: 0,
  ts: 0,
}))

/** @returns {Promise<Game[]>} */
export async function listMine () {
  const store = await getStore()
  const entries = await store.listThread(GAMES)
  return entries
    .map((e) => /** @type {Record<string, unknown>} */ (e))
    .filter((e) => e.rules && typeof e.rules === 'object')
    .map((e) => ({
      id: String(e.id),
      rules: /** @type {Rules} */ (e.rules),
      factory: false,
      created: Number(e.created || e.ts || 0),
      ts: Number(e.ts || 0),
    }))
    .sort((a, b) => b.ts - a.ts)
}

/**
 * Guarda un juego del usuario (nuevo si no trae id). Las reglas se validan antes: un
 * juego guardado siempre se puede abrir.
 * @param {{ id?: string, rules: Rules, created?: number }} draft
 * @returns {Promise<Game>}
 */
export async function saveGame (draft) {
  compile(draft.rules)
  const store = await getStore()
  const now = Date.now()
  /** @type {Game} */
  const game = {
    id: draft.id || crypto.randomUUID(),
    rules: draft.rules,
    factory: false,
    created: draft.created || now,
    ts: now,
  }
  await store.appendMessage(GAMES, { id: game.id, rules: game.rules, created: game.created, ts: game.ts })
  return game
}

/** @param {string} id @returns {Promise<void>} */
export async function removeGame (id) {
  const store = await getStore()
  // Deja lápida: el juego no vuelve desde la bóveda ni desde otro aparato.
  await store.removeMessage(GAMES, id)
}
