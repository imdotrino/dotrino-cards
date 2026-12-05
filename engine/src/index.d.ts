// Tipos de @dotrino/cards. El código es JS; esto describe su superficie pública.

/** Texto en un idioma o en varios: `"Hola"` o `{ es: "Hola", en: "Hello" }`. */
export type Text = string | { [lang: string]: string }

/** Un set de reglas (formato `dotrino-cards/1`). Ver README para cada campo. */
export interface Rules {
  format: 'dotrino-cards/1'
  id?: string
  name?: Text
  description?: Text
  notes?: Text
  players: { min: number, max: number }
  teams?: number
  vars?: { game?: Record<string, unknown>, player?: Record<string, unknown> }
  zones: Record<string, { owner: 'shared' | 'player', visibility: 'all' | 'owner' | 'none', layout?: 'row' | 'stack' | 'fan', label?: Text }>
  cards: Array<Record<string, unknown>>
  functions?: Record<string, { params: string[], body: string }>
  procedures?: Record<string, { params: string[], do: unknown[] }>
  setup?: unknown[]
  turn: { first?: string | number, phases: Array<{ id: string, label?: Text, enter?: unknown[], actions?: string[], auto?: boolean }> }
  actions?: Record<string, { label?: Text, who?: 'current' | 'any' | 'others', phases?: string[] | 'any', when?: string, params?: Array<{ name: string, type: ParamType, label?: Text, options: string, min?: number, max?: number, optional?: boolean }>, if?: string, error?: string, do?: unknown[], onInvalid?: unknown[] }>
  triggers?: unknown[]
  end?: Array<{ if: string, winners: string, reason?: string }>
  display?: { title?: string, subtitle?: string, text?: string, color?: string, stats?: Array<{ label?: Text, icon?: string, value: string }>, player?: Array<{ label?: Text, icon?: string, value: string }> }
  [extra: string]: unknown
}

export type ParamType = 'card' | 'cards' | 'player' | 'choice' | 'target'

export interface Card {
  id: string
  tpl: number
  hidden?: boolean
  /** zona donde está (`mano@p1`, `mesa`) */
  _z: string
  /** dueño actual (asiento) o null */
  _o: string | null
  [prop: string]: unknown
}

export interface Player {
  id: string
  index: number
  team: number | null
  out: boolean
  [v: string]: unknown
}

export interface GameEvent { type: string, [k: string]: unknown }

/** El estado (o la vista de un asiento, con `view` puesto): JSON plano. */
export interface State {
  format: string
  players: Player[]
  current: number
  turn: number
  phase: string
  vars: Record<string, unknown>
  cards: Record<string, Card>
  zones: Record<string, string[]>
  log: Array<{ turn: number, text: Text }>
  events: GameEvent[]
  over: null | { winners: string[], reason: string }
  /** solo en una vista: de quién es */
  view?: string | null
}

export interface ActionInfo {
  name: string
  label: Text
  params: Array<{ name: string, type: ParamType, label: Text, min?: number, max?: number, optional: boolean }>
}

export type OptionRef = { kind: 'card', id: string } | { kind: 'player', id: string } | { kind: 'value', value: unknown }

export type OptionsResult =
  | { error: string, at?: string }
  | { done: true, valid: boolean }
  | { param: { name: string, type: ParamType, label: Text, min: number, max: number, optional: boolean }, options: OptionRef[] }

export interface Move { action: string, args?: Record<string, unknown> }

export interface Face {
  title: unknown
  subtitle: unknown
  text: unknown
  color: unknown
  stats: Array<{ label?: Text, icon: string | null, value: unknown }>
}

export interface Engine {
  rules: Rules
  setSeats (seats: string[]): void
  initialState (rng: () => number): State
  reducer (state: State, action: Move, ctx: { seat: string, rng: () => number }): State
  view (state: State, seat: string | null): State
  isOver (state: State): null | { winner: string, reason: string }
  actions (state: State, seat: string): ActionInfo[]
  options (state: State, seat: string, name: string, args: Record<string, unknown>): OptionsResult
  face (card: Card): Face
  playerFace (state: State, seat: string): Array<{ label?: Text, icon: string | null, value: unknown }>
}

export const FORMAT: 'dotrino-cards/1'
export function compile (rules: unknown): Rules
export function initialState (rules: Rules, seats: string[], rng: () => number): State
export function availableActions (rules: Rules, state: State, seat: string): ActionInfo[]
export function paramOptions (rules: Rules, state: State, seat: string, name: string, args?: Record<string, unknown>): OptionsResult
export function applyMove (rules: Rules, state: State, seat: string, move: Move, rng: () => number): State
export function viewFor (rules: Rules, state: State, seat: string | null): State
export function cardFace (rules: Rules, card: Card): Face
export function playerFace (rules: Rules, state: State, seat: string): Array<{ label?: Text, icon: string | null, value: unknown }>
export function makeEngine (rules: unknown, opts?: { seats?: string[] }): Engine
export function seededRng (seed: number): () => number
export function parse (src: string): unknown
export class RuleError extends Error {
  constructor (code: string, detail?: string)
  code: string
  detail?: string
}
