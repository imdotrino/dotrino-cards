// Textos es/en. Español neutro, con tuteo. El idioma lo decide el toggle de
// <dotrino-topbar> (clave común 'dotrino.lang'); aquí solo se sigue su evento.
import { ref } from 'vue'

export const messages = {
  es: {
    boot: { loading: 'Abriendo tus juegos…', retry: 'Reintentar' },
    library: {
      factory: 'Vienen con la app',
      mine: 'Tus juegos',
      emptyMine: 'Todavía no tienes juegos propios. Copia uno de los que vienen con la app y cambia sus reglas.',
      players: '{min}–{max} jugadores',
      playersOne: '{n} jugadores',
      play: 'Jugar',
      edit: 'Editar',
      copy: 'Copiar y editar',
      remove: 'Borrar',
      removeTitle: '¿Borrar «{name}»?',
      removeBody: 'Se borra en todos tus aparatos. No se puede deshacer.',
      removeConfirm: 'Sí, borrar',
      cancel: 'Cancelar',
      copyName: '{name} (copia)',
    },
    setup: {
      title: '¿Cuántos juegan?',
      start: 'Empezar',
      local: 'Se juega en este aparato, pasándolo de mano en mano.',
    },
    play: {
      turn: 'Turno {n}',
      player: 'Jugador {n}',
      you: 'tú',
      handOff: 'Turno de {name}',
      handOffBody: 'Pásale el aparato. Lo que tiene en la mano solo se ve cuando lo pide.',
      reveal: 'Ver mi mano',
      choose: 'Elige: {what}',
      chooseMany: 'Elige: {what} ({n} elegidas)',
      done: 'Listo',
      cancel: 'Cancelar',
      invalid: 'Esa jugada no vale con estas reglas.',
      noActions: 'No tienes nada que hacer ahora.',
      won: 'Ganó {names}',
      wonMany: 'Ganaron {names}',
      tie: 'Empate',
      again: 'Otra partida',
      exit: 'Salir',
      resign: 'Abandonar',
      cards: '{n} cartas',
      log: 'Lo que pasó',
      out: 'fuera',
    },
    editor: {
      name: 'Nombre',
      rules: 'Reglas (JSON)',
      valid: 'Las reglas se pueden jugar.',
      invalidJson: 'No es JSON válido: {message}',
      save: 'Guardar',
      saveAsNew: 'Guardar como nuevo',
      saved: 'Guardado.',
      test: 'Probar',
      prompt: 'Copiar instrucciones para una IA',
      promptCopied: 'Copiado. Pégalo en tu IA y describe el juego que quieres.',
      factoryNote: 'Este juego viene con la app: se guarda como uno nuevo.',
      summary: 'Resumen',
      zones: 'Zonas: {list}',
      actions: 'Acciones: {list}',
      phases: 'Fases del turno: {list}',
      cardsCount: '{n} cartas por partida (con {p} jugadores)',
    },
    errors: {
      'store-unreachable': 'No se pudo abrir tu almacén. Revisa la conexión y vuelve a intentar.',
      'store-no-profile': 'Abre o crea un perfil desde el botón de perfil para guardar tus juegos.',
      'store-identity-mismatch': 'El almacén está abierto con otro perfil. Recarga la página.',
      'store-profile-mismatch': 'El almacén está abierto con otro perfil. Recarga la página.',
      'identity-unreachable': 'No se pudo abrir tu identidad. Revisa la conexión y vuelve a intentar.',
      'bad-rules': 'Las reglas tienen un error: {detail}',
      'invalid-move': 'Esa jugada no vale con estas reglas.',
      'step-limit': 'Una regla hizo demasiados pasos y se cortó. Revisa las funciones que se llaman a sí mismas.',
      unknown: 'Algo falló: {message}',
    },
  },
  en: {
    boot: { loading: 'Opening your games…', retry: 'Retry' },
    library: {
      factory: 'Included with the app',
      mine: 'Your games',
      emptyMine: "You don't have games of your own yet. Copy one of the included games and change its rules.",
      players: '{min}–{max} players',
      playersOne: '{n} players',
      play: 'Play',
      edit: 'Edit',
      copy: 'Copy and edit',
      remove: 'Delete',
      removeTitle: 'Delete “{name}”?',
      removeBody: 'It is deleted on all your devices. This cannot be undone.',
      removeConfirm: 'Yes, delete',
      cancel: 'Cancel',
      copyName: '{name} (copy)',
    },
    setup: {
      title: 'How many players?',
      start: 'Start',
      local: 'Played on this device, passing it from hand to hand.',
    },
    play: {
      turn: 'Turn {n}',
      player: 'Player {n}',
      you: 'you',
      handOff: "{name}'s turn",
      handOffBody: 'Hand them the device. Their hand is only shown when they ask.',
      reveal: 'Show my hand',
      choose: 'Choose: {what}',
      chooseMany: 'Choose: {what} ({n} chosen)',
      done: 'Done',
      cancel: 'Cancel',
      invalid: "That move isn't allowed by these rules.",
      noActions: 'Nothing for you to do right now.',
      won: '{names} won',
      wonMany: '{names} won',
      tie: 'Tie',
      again: 'Play again',
      exit: 'Exit',
      resign: 'Resign',
      cards: '{n} cards',
      log: 'What happened',
      out: 'out',
    },
    editor: {
      name: 'Name',
      rules: 'Rules (JSON)',
      valid: 'These rules can be played.',
      invalidJson: 'Not valid JSON: {message}',
      save: 'Save',
      saveAsNew: 'Save as new',
      saved: 'Saved.',
      test: 'Try it',
      prompt: 'Copy instructions for an AI',
      promptCopied: 'Copied. Paste it into your AI and describe the game you want.',
      factoryNote: 'This game comes with the app: it is saved as a new one.',
      summary: 'Summary',
      zones: 'Zones: {list}',
      actions: 'Actions: {list}',
      phases: 'Turn phases: {list}',
      cardsCount: '{n} cards per game (with {p} players)',
    },
    errors: {
      'store-unreachable': "Couldn't open your storage. Check the connection and try again.",
      'store-no-profile': 'Open or create a profile from the profile button to save your games.',
      'store-identity-mismatch': 'Your storage is open with another profile. Reload the page.',
      'store-profile-mismatch': 'Your storage is open with another profile. Reload the page.',
      'identity-unreachable': "Couldn't open your identity. Check the connection and try again.",
      'bad-rules': 'The rules have an error: {detail}',
      'invalid-move': "That move isn't allowed by these rules.",
      'step-limit': 'A rule took too many steps and was stopped. Check functions that call themselves.',
      unknown: 'Something failed: {message}',
    },
  },
}

/** @typedef {import('./types').Lang} Lang */

/** @type {import('vue').Ref<Lang>} */
export const lang = ref(initialLang())

/** @returns {Lang} */
function initialLang () {
  try {
    const saved = localStorage.getItem('dotrino.lang')
    if (saved === 'es' || saved === 'en') return saved
  } catch { /* modo privado */ }
  return (navigator.language || 'es').toLowerCase().startsWith('es') ? 'es' : 'en'
}

/** @param {unknown} l @returns {void} */
export function setLang (l) {
  if (l !== 'es' && l !== 'en') throw new Error(`unsupported language: ${l}`)
  lang.value = l
  document.documentElement.lang = l
}

/**
 * El texto de una clave ('library.play'), con `{var}` sustituidas.
 * @param {string} path
 * @param {Record<string, unknown>} [vars]
 * @returns {string}
 */
export function t (path, vars) {
  const value = lookup(path)
  if (typeof value !== 'string') throw new Error(`missing translation: ${lang.value}.${path}`)
  return vars ? value.replace(/\{(\w+)\}/g, (_, /** @type {string} */ k) => (k in vars ? String(vars[k]) : `{${k}}`)) : value
}

/** @param {string} path @returns {unknown} */
function lookup (path) {
  return path.split('.').reduce((/** @type {unknown} */ o, k) => (o == null ? o : /** @type {Record<string, unknown>} */ (o)[k]), messages[lang.value])
}

/**
 * Un texto de las reglas: cadena tal cual, u objeto `{ es, en }` en el idioma activo
 * (o el primero que haya).
 * @param {unknown} v
 * @returns {string}
 */
export function tx (v) {
  if (v == null) return ''
  if (typeof v === 'object' && !Array.isArray(v)) {
    const o = /** @type {Record<string, unknown>} */ (v)
    const s = o[lang.value] ?? Object.values(o)[0]
    return s == null ? '' : String(s)
  }
  return String(v)
}

/**
 * Entre cuántos se juega: «2–4 jugadores», «2 jugadores» o «2 o 4 jugadores».
 * @param {import('@dotrino/cards').Rules} rules
 * @returns {string}
 */
export function playersText (rules) {
  const { min, max, counts } = rules.players
  if (counts) return t('library.playersOne', { n: new Intl.ListFormat(lang.value, { type: 'disjunction' }).format(counts.map(String)) })
  return min === max ? t('library.playersOne', { n: min }) : t('library.players', { min, max })
}

/**
 * Mensaje para un error con `code`; los desconocidos dicen lo que pasó, tal cual.
 * @param {unknown} e
 * @returns {string}
 */
export function errorText (e) {
  const err = /** @type {{ code?: unknown, message?: unknown, detail?: unknown } | null | undefined} */ (e)
  const code = err?.code
  /** @type {Record<string, string>} */
  const errors = messages[lang.value].errors
  const known = typeof code === 'string' && code ? errors[code] : undefined
  if (known) return known.replace('{detail}', String(err?.detail ?? ''))
  return t('errors.unknown', { message: err?.message || String(e) })
}
