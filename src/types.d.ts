// Las formas de datos de la app. Solo tipos: el código es JS con JSDoc.
import type { Rules } from '@dotrino/cards'

export type Lang = 'es' | 'en'

/** Un juego de la biblioteca: los de fábrica vienen con la app; los del usuario, del almacén. */
export interface Game {
  id: string
  rules: Rules
  /** viene con la app: no se edita ni se borra, se copia */
  factory: boolean
  created: number
  ts: number
}

/** Un error con `code`: se decide por el código, no por la frase. */
export interface CodedError extends Error {
  code: string
  [extra: string]: unknown
}
