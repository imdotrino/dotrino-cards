// Tipos de @dotrino/cards. El código es JS; esto describe su superficie pública y las formas
// de datos que usa por dentro (engine.js y expr.js las importan de aquí).

/** Texto en un idioma o en varios: `"Hola"` o `{ es: "Hola", en: "Hello" }`. */
export type Text = string | { [lang: string]: string }

/** Un campo de expresión de las reglas: el texto de la expresión, o un valor tal cual. */
export type Expr = string | number | boolean | null

/** Un efecto: lo dice la clave que lleva. Ver LANGUAGE.md. */
export type Effect =
  | { move: Expr, to: Expr, at?: string }
  | { deal: Expr, from: Expr, to: string, players?: Expr }
  | { shuffle: Expr }
  | { set: string, to: Expr }
  | { add: string, value: Expr }
  | { let: Record<string, Expr> }
  | { if: Expr, then?: Effect[], else?: Effect[] }
  | { forEach: Expr, as: string, do?: Effect[] }
  | { emit: string, with?: Record<string, Expr> }
  | { endTurn: unknown, next?: Expr }
  | { phase: string }
  | { end: Expr, reason?: string }
  | { log: Expr | { [lang: string]: string } }
  | { call: string, args?: Expr[] }

export interface Trigger {
  on: string
  /** solo en disparadores de carta: la zona en la que tiene que estar */
  while?: string
  if?: Expr
  do?: Effect[]
}

export interface ZoneDef {
  owner: 'shared' | 'player'
  visibility: 'all' | 'owner' | 'none'
  layout?: 'row' | 'stack' | 'fan'
  label?: Text
}

/** Una plantilla de `cards`: lo que no es del motor son propiedades de la carta. */
export interface CardTemplate {
  zone?: string
  copies?: number
  product?: unknown[][]
  triggers?: Trigger[]
  [prop: string]: unknown
}

export type ParamType = 'card' | 'cards' | 'player' | 'choice' | 'target'

export interface ParamDef { name: string, type: ParamType, label?: Text, options: Expr, min?: number, max?: number, optional?: boolean }

export interface ActionDef {
  label?: Text
  who?: 'current' | 'any' | 'others'
  phases?: string[] | 'any'
  when?: Expr
  params?: ParamDef[]
  if?: Expr
  error?: string
  do?: Effect[]
  onInvalid?: Effect[]
}

export interface PhaseDef { id: string, label?: Text, enter?: Effect[], actions?: string[], auto?: boolean }

export interface StatDef { label?: Text, icon?: string, value: Expr }

/** Entre cuántos se juega: un rango, o la lista de cantidades permitidas (de menor a mayor). */
export type PlayersDef =
  | { min: number, max: number, counts?: undefined }
  | { counts: number[], min?: undefined, max?: undefined }

/** Un set de reglas (formato `dotrino-cards/1`). Ver README para cada campo. */
export interface Rules {
  format: 'dotrino-cards/1'
  id?: string
  name?: Text
  description?: Text
  notes?: Text
  players: PlayersDef
  teams?: number
  vars?: { game?: Record<string, unknown>, player?: Record<string, unknown> }
  zones: Record<string, ZoneDef>
  cards: CardTemplate[]
  functions?: Record<string, { params: string[], body: string }>
  procedures?: Record<string, { params: string[], do?: Effect[] }>
  setup?: Effect[]
  turn: { first?: Expr, phases: PhaseDef[] }
  actions?: Record<string, ActionDef>
  triggers?: Trigger[]
  end?: Array<{ if: Expr, winners: Expr, reason?: string }>
  display?: { title?: Expr, subtitle?: Expr, text?: Expr, color?: Expr, stats?: StatDef[], player?: StatDef[] }
  [extra: string]: unknown
}

export interface Card {
  id: string
  /** índice de su plantilla en `cards` de las reglas (-1 si es un hueco) */
  tpl: number
  hidden?: boolean
  /** zona donde está (`hand@p1`, `table`) */
  _z: string
  /** dueño actual (asiento) o null */
  _o: string | null
  /** dueño con el que empezó la partida (asiento) o null; no va en los huecos de una vista */
  _home?: string | null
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

/** Un dato de una carta o de un jugador, ya calculado. */
export interface Stat { label?: Text, icon: string | null, value: unknown }

export interface Face {
  title: unknown
  subtitle: unknown
  text: unknown
  color: unknown
  stats: Stat[]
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
  playerFace (state: State, seat: string): Stat[]
}

export type LambdaNode = { k: 'lambda', params: string[], body: ExprNode }

/** El árbol de una expresión ya parseada. */
export type ExprNode =
  | { k: 'lit', v: string | number | boolean | null }
  | { k: 'name', name: string }
  | { k: 'list', items: ExprNode[] }
  | { k: 'get', o: ExprNode, name: string }
  | { k: 'idx', o: ExprNode, i: ExprNode }
  | { k: 'not', a: ExprNode }
  | { k: 'neg', a: ExprNode }
  | { k: 'cond', c: ExprNode, a: ExprNode, b: ExprNode }
  | { k: 'bin', op: string, a: ExprNode, b: ExprNode }
  | { k: 'call', f: ExprNode, args: ExprNode[] }
  | LambdaNode

export const FORMAT: 'dotrino-cards/1'
export function compile (rules: unknown): Rules
/** Cuántas cartas tiene una partida de `players` jugadores. */
export function countCards (rules: Rules, players: number): number
/** Las cantidades de jugadores con las que se puede jugar, de menor a mayor. */
export function playerCounts (rules: Rules): number[]
/** La menor cantidad de jugadores con la que se puede jugar. */
export function minPlayers (rules: Rules): number
/** Lanza `RuleError('bad-player-count')` si no se puede jugar entre `seats.length`. */
export function initialState (rules: Rules, seats: string[], rng: () => number): State
export function availableActions (rules: Rules, state: State, seat: string, rng?: () => number): ActionInfo[]
export function paramOptions (rules: Rules, state: State, seat: string, name: string, args?: Record<string, unknown>, rng?: () => number): OptionsResult
export function applyMove (rules: Rules, state: State, seat: string, move: Move, rng: () => number): State
export function viewFor (rules: Rules, state: State, seat: string | null): State
export function cardFace (rules: Rules, card: Card): Face
export function playerFace (rules: Rules, state: State, seat: string): Stat[]
export function makeEngine (rules: unknown, opts?: { seats?: string[] }): Engine
export function seededRng (seed: number): () => number
export function parse (src: string): ExprNode
export class RuleError extends Error {
  constructor (code: string, detail?: string)
  code: string
  detail?: string
}
