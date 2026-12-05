// Almacén del usuario (@dotrino/store, obligatorio §4), separado por PERFIL. Aquí viven
// los juegos (sets de reglas) que el usuario crea o copia.
import { Store } from '@dotrino/store'
import { getIdentity } from './identity.js'
import { codeError } from '../lib/errors.js'

/** @type {Promise<Store> | null} */
let connecting = null

/**
 * El almacén del perfil activo, conectado una vez.
 * @returns {Promise<Store>}
 */
export function getStore () {
  if (!connecting) {
    connecting = connect().catch((e) => {
      connecting = null
      throw e
    })
  }
  return connecting
}

/** @returns {Promise<Store>} */
async function connect () {
  const identity = await getIdentity()
  let store
  try {
    store = await Store.connect({ identity })
  } catch (e) {
    // «Sin perfil» u «otro perfil» no son «no contesta»: se arreglan distinto, y el
    // código no se pierde al envolver.
    const code = /** @type {{ code?: unknown }} */ (e)?.code
    if (code === 'store-no-profile' || code === 'store-identity-mismatch') throw e
    throw codeError('store-unreachable', `store unreachable: ${e instanceof Error ? e.message : e}`, { cause: e })
  }
  const profile = await identity.currentProfile()
  if (!profile?.id || store.profileId !== profile.id) {
    throw codeError('store-profile-mismatch', `the store is not bound to the active profile (store: ${store.profileId}, profile: ${profile?.id})`)
  }
  return store
}
