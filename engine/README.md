# @dotrino/cards

**Motor de juegos de cartas definido por reglas.** Un juego entero —cartas, zonas, fases del
turno, acciones, disparadores y cómo termina— es un objeto JSON, y el motor lo juega.

> **Parte del ecosistema [Dotrino](https://dotrino.com).** Dotrino es un ecosistema de
> aplicaciones centradas en la privacidad de los datos: tu información es tuya, y las
> decisiones sobre ella también — qué compartes, con quién, cuándo y por qué. Sin
> anuncios, sin cookies, sin rastreo de datos, sin vender tu identidad a nadie.

La app que lo usa es [cards.dotrino.com](https://cards.dotrino.com). El lenguaje de reglas está
en [`LANGUAGE.md`](LANGUAGE.md) y hay tres juegos completos en [`rules/`](rules/).

## Uso

```js
import { makeEngine, seededRng } from '@dotrino/cards'
import rules from '@dotrino/cards/rules/crazy-eights.json' with { type: 'json' }

const engine = makeEngine(rules, { seats: ['p1', 'p2'] })
const rng = seededRng(42)
let state = engine.initialState(rng)

const view = engine.view(state, 'p1')                       // lo que ve p1 (sin cartas ajenas)
engine.actions(view, 'p1')                                  // qué puede empezar
engine.options(view, 'p1', 'play', {})                      // opciones del siguiente parámetro
state = engine.reducer(state, { action: 'play', args: { card: 'c12', suit: '♥' } }, { seat: 'p1', rng })
engine.isOver(state)                                        // { winner, reason } | null
```

- **Tiene la interfaz de motor de `@dotrino/lobby`** (`initialState`, `reducer`, `view`,
  `isOver`): el mismo juego se juega en un aparato o en red. Con el lobby, los asientos se fijan
  antes con `engine.setSeats([...])`.
- **La vista tiene la forma del estado**: quien solo recibe la vista (un invitado en red)
  pregunta sus acciones y opciones con las mismas funciones. Las cartas que no puede ver llegan
  como huecos sin propiedades.
- **Determinista**: el azar sale solo del `rng` que se le pasa. Misma semilla y mismas jugadas,
  misma partida.
- **Sin `eval`**: las expresiones de las reglas se interpretan con un mini-lenguaje cerrado y con
  tope de pasos por jugada. Jugar las reglas de otra persona no ejecuta su código.
- **Entre cuántos se juega** lo dice `players`: un rango (`{ "min": 2, "max": 4 }`) o solo ciertas
  cantidades (`{ "counts": [2, 4] }`, como el Cuarenta). `playerCounts(rules)` da la lista y
  `minPlayers(rules)`, la menor. Con otra cantidad, `initialState` lanza `bad-player-count`.
- **Errores con código** (`RuleError.code`): `bad-rules` (con la ruta exacta del fallo),
  `bad-player-count`, `invalid-move`, `action-not-available`, `step-limit`…

## Pruebas

`npm test` juega partidas enteras de los tres juegos con jugadores al azar (2 y 4 jugadores),
comprueba que la misma semilla da la misma partida y que la vista no enseña cartas ajenas. La
captura del Cuarenta escrita en el lenguaje se compara en 3 000 casos con una función que prueba
todas las formas de levantar.

## Licencia

MIT.
