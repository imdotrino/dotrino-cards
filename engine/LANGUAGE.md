# El lenguaje de reglas de `@dotrino/cards` (formato `dotrino-cards/1`)

Un juego es un objeto JSON. Todo lo que va entre comillas en un campo de expresión es una
**expresión** del mini-lenguaje (más abajo); los números y `true`/`false` van tal cual.

## Campos de arriba

| Campo | Qué es |
|---|---|
| `format` | siempre `"dotrino-cards/1"` |
| `id`, `name`, `description`, `notes` | identificador y textos. Un texto puede ser `"Hola"` o `{ "es": "Hola", "en": "Hello" }` |
| `players` | entre cuántos se juega: un rango, `{ "min": 2, "max": 4 }`, o solo ciertas cantidades, `{ "counts": [2, 4] }` (de menor a mayor, sin repetir). Uno u otro, no los dos |
| `teams` | opcional: número de equipos; los jugadores se reparten alternando (0, 1, 0, 1…) y `player.team` dice el suyo |
| `vars` | valores de partida: `{ "game": { "ronda": 0 }, "player": { "vida": 20 } }`. Se leen como `game.ronda` y `me.vida` |
| `zones` | dónde puede estar una carta (ver abajo) |
| `cards` | las cartas (ver abajo) |
| `functions` | funciones puras: `{ "nombre": { "params": ["a", "b"], "body": "<expresión>" } }`. Pueden llamarse a sí mismas |
| `procedures` | listas de efectos con nombre: `{ "nombre": { "params": [], "do": [ …efectos ] } }`, se usan con `call` |
| `setup` | efectos al empezar la partida (barajar, repartir…) |
| `turn` | `{ "first": "<expresión: índice o jugador>", "phases": [ … ] }` |
| `actions` | lo que un jugador puede hacer (ver abajo) |
| `triggers` | disparadores: `{ "on": "evento", "if": "<expr>", "do": [ …efectos ] }` |
| `end` | cuándo termina: `[{ "if": "<expr>", "winners": "<expr: lista de jugadores>", "reason": "texto" }]` |
| `display` | cómo se dibuja una carta y qué se enseña de cada jugador (ver abajo) |

## Zonas

```json
"zones": {
  "deck":  { "owner": "shared", "visibility": "none",  "label": { "es": "Mazo", "en": "Deck" } },
  "hand":  { "owner": "player", "visibility": "owner" },
  "board": { "owner": "player", "visibility": "all", "layout": "row" }
}
```

- `owner`: `shared` (una para la mesa) o `player` (una por jugador).
- `visibility`: `all` (todos la ven), `owner` (solo su dueño), `none` (nadie; solo se ve cuántas hay).
- `layout`: `row` (en fila, por defecto) o `stack` (montón: se ve la de arriba).
- En expresiones: `zone('deck')`, `zone('hand', me)`. Una zona tiene `.cards`, `.count`, `.top`, `.bottom`, `.name`, `.owner`.

## Cartas

Cada entrada de `cards` es una plantilla. Sus campos son las propiedades de la carta
(`name`, `cost`, `attack`, lo que quieras), más:

- `zone`: zona donde empieza (por defecto `deck`). Si es de jugador, **cada jugador** recibe sus copias.
- `copies`: cuántas copias (por defecto 1).
- `product`: genera la baraja combinando listas: `[[{"suit":"♠"},{"suit":"♥"}], [{"rank":"A"},{"rank":"2"}]]` da 4 cartas.
- `keywords`: lista de palabras clave; `has(carta, 'haste')` las consulta.
- `triggers`: disparadores de la carta. Dentro, `this` es la carta y `me` su dueño. Sin `while`
  solo saltan con eventos de esa carta; con `"while": "board"` saltan con cualquier evento
  mientras la carta está en esa zona.

Propiedades que pone el motor: `id`, `zone` (como zona), `owner` (jugador), `index`.

## Turno y fases

```json
"turn": { "first": "random(count(players))", "phases": [
  { "id": "start", "auto": true, "enter": [ …efectos ] },
  { "id": "main", "actions": ["play", "attack", "finish"] }
] }
```

Al empezar cada turno se entra en la primera fase. `enter` corre al entrar; una fase `auto`
pasa sola a la siguiente (y la última, al turno siguiente). Una fase con `actions` espera a
que el jugador haga algo.

## Acciones

```json
"play": {
  "label": { "es": "Tirar", "en": "Play" },
  "who": "current",
  "when": "zone('board', me).count < 6",
  "params": [
    { "name": "card", "type": "card", "options": "filter(zone('hand', me), c => c.cost <= me.mana)" },
    { "name": "targets", "type": "cards", "options": "zone('table')", "min": 0, "max": 3 }
  ],
  "if": "<expresión que decide si la jugada vale>",
  "do": [ …efectos ],
  "onInvalid": [ …efectos si no vale (opcional; sin él, la jugada se rechaza) ]
}
```

- `who`: `current` (el de turno, por defecto), `any` u `others`.
- `when`: si la acción se ofrece ahora. `phases`: lista de fases o `"any"`; por defecto, las fases que la nombran.
- `params`, en orden: tipo `card`, `cards` (varias, con `min`/`max`), `player`, `target` (carta o jugador) o
  `choice` (un valor de una lista). `options` es la lista de lo que se puede elegir y ve los parámetros anteriores.

## Efectos

| Efecto | Qué hace |
|---|---|
| `{ "move": "<cartas>", "to": "<zona>", "at": "bottom" }` | mueve una carta, una lista o una zona entera (arriba, salvo `at: bottom`) |
| `{ "deal": 5, "from": "zone('deck')", "to": "hand" }` | reparte de una en una a cada jugador (`players` opcional) |
| `{ "shuffle": "zone('deck')" }` | baraja |
| `{ "set": "me.vida", "to": "20" }` | cambia una propiedad (de `game`, un jugador, una carta o `game.lista[i]`) |
| `{ "add": "me.vida", "value": "-2" }` | suma |
| `{ "let": { "x": "<expr>" } }` | nombra un valor para los efectos que siguen |
| `{ "if": "<expr>", "then": [ … ], "else": [ … ] }` | condición |
| `{ "forEach": "<lista>", "as": "c", "do": [ … ] }` | repite |
| `{ "emit": "evento", "with": { "k": "<expr>" } }` | lanza un evento propio para los disparadores |
| `{ "call": "procedimiento", "args": [ … ] }` | corre un procedimiento |
| `{ "endTurn": true }` | termina el turno (al acabar la jugada); `"next"` elige quién sigue |
| `{ "phase": "id" }` | pasa a otra fase |
| `{ "log": "<expr>" }` | escribe en la crónica de la partida |
| `{ "end": "<lista de ganadores>", "reason": "texto" }` | termina la partida |

Un jugador con `out = true` deja de jugar; cuando queda un solo bando, gana.

## Eventos

`gameStart`, `turnStart` y `turnEnd` (con `event.player`), `phaseStart` (`event.phase`),
`move` (`event.card`, `event.from`, `event.to`: zonas, así que `event.to.name == 'board'`) y los
que lances con `emit`.

## Mini-lenguaje de expresiones

- Valores: números, `'texto'`, `true`, `false`, `null`, listas `[1, 2]`.
- Operadores: `+ - * / %`, `== != < <= > >=`, `&& || !`, `c ? a : b`, `a.b`, `a[i]`.
- Funciones de una línea: `c => c.cost <= 3`, `(a, b) => a + b`.
- Nombres: `me` (quien actúa o el dueño de la carta), `current` (el de turno), `players`, `game`
  (`game.turn`, `game.phase`, `game.current` y tus `vars.game`), los parámetros de la acción,
  `event` en disparadores y `this` en disparadores de carta.
- Funciones: `zone`, `count`, `sum(l, f)`, `min`, `max`, `filter`, `map`, `flatMap`, `any`, `all`,
  `find`, `sortBy`, `first`, `last`, `top(zona, n)`, `bottom`, `contains`, `has`, `without(l, x)`,
  `concat`, `unique`, `slice`, `indexOf`, `range(a, b)`, `abs`, `floor`, `ceil`, `round`,
  `random(n)`, `isCard`, `isPlayer`, `player(i)`, `next(p)`, `opponents(p)`, `team(p)`,
  `teammates(p)`. También como método: `zone('hand', me).filter(c => c.cost < 3)`.

No hay `eval` ni JavaScript: las reglas solo pueden hacer lo que este lenguaje permite, y
cada jugada tiene un tope de pasos.

## Cómo se dibuja

```json
"display": {
  "title": "this.name", "text": "this.text", "color": "this.color",
  "stats": [{ "label": "Ataque", "icon": "⚔", "value": "this.attack" }],
  "player": [{ "label": "Vida", "icon": "♥", "value": "this.vida" }]
}
```

En `stats` y `title`, `this` es la carta; en `player`, `this` es el jugador.
