# Cards · Dotrino

**Juegos de cartas cuyas reglas escribes tú.** Las cartas, las zonas de la mesa, los turnos y
lo que hace cada carta se describen como datos, y la app los juega.
[`cards.dotrino.com`](https://cards.dotrino.com/)

> **Parte del ecosistema [Dotrino](https://dotrino.com).** Dotrino es un ecosistema de
> aplicaciones centradas en la privacidad de los datos: tu información es tuya, y las
> decisiones sobre ella también — qué compartes, con quién, cuándo y por qué. Sin
> anuncios, sin cookies, sin rastreo de datos, sin vender tu identidad a nadie.

**Cómo se usa:** [wiki.dotrino.com/apps/juegos](https://wiki.dotrino.com/apps/juegos/#cards).
Este README es para quien desarrolla.

## Qué trae

- **Tres juegos de fábrica**: Monstruos (original, de criaturas con energía y ataque),
  Ocho locos y Cuarenta. Se juegan tal cual o se copian para cambiarles las reglas.
- **Partidas en un solo aparato**, pasándolo de mano en mano: si el juego tiene cartas que
  solo ve su dueño, la pantalla se tapa entre turnos.
- **Editor de reglas** con el JSON validado mientras se escribe, un resumen legible, «Probar»
  y «Copiar instrucciones para una IA» (copia el formato y un ejemplo; la app no habla con
  ninguna IA).
- **Tus juegos se guardan en tu almacén** (`@dotrino/store`, hilo `cards.games`).

## Piezas

| Qué | Dónde |
|---|---|
| El motor y el lenguaje de reglas (paquete `@dotrino/cards`) | [`engine/`](engine/) — referencia del lenguaje en [`engine/LANGUAGE.md`](engine/LANGUAGE.md) |
| Los juegos de fábrica | `engine/rules/`: `monsters.json`, `crazy-eights.json`, `cuarenta.json` |
| La biblioteca (fábrica + almacén) | `src/lib/library.js` |
| La mesa: pregunta al motor qué se puede hacer, con la vista del jugador | `src/components/Table.vue` |
| Una carta (su cara sale de `display` de las reglas) | `src/components/CardView.vue` |
| El editor | `src/components/Editor.vue` |

## Lo que falta (decidido, no olvidado)

- **Partidas en red.** El motor ya tiene la interfaz de `@dotrino/lobby` (`initialState`,
  `reducer`, `view`, `isOver`); falta cablear la sala en la app.
- **El host ve las manos.** Con host autoritativo, quien hospeda ve todas las cartas. Para
  que nadie las vea hace falta barajado criptográfico (*mental poker*). Anotado en
  `PENDIENTES.md` del ecosistema.
- **Editor de reglas como texto.** Hoy se edita el JSON; la norma de reglas legibles con
  «Editar» al lado es la siguiente fase.
- **Compartir un juego por enlace** (`#fragment`) y el **arte** de las cartas de Monstruos.
- **Cuarenta**: sin corte inicial, sin ventana de robo y sin cartas expuestas fuera de turno.
- **Gamificación (§12).** Cards es un sandbox de reglas, no un juego con niveles: no lleva mapa
  ni estrellas.

## Desarrollo

```bash
npm install
npm run dev          # https://localhost:3170
npm test             # las pruebas del motor
npm run type-check   # la app y el motor
```

El código es JavaScript con JSDoc comprobado por TypeScript (`checkJs`, `strict`). Los tipos del
motor están en [`engine/src/index.d.ts`](engine/src/index.d.ts).

Publicar el motor: subir `engine/package.json`, commit y tag `engine-vX.Y.Z` (firmados); la forja
lo comprueba y lo publica en el espejo `dotrino-deps` (`dotrino.release` en `package.json`). La
app se despliega con cada push a `main`, también por la forja, que antes corre `type-check` y
`build`.

## Licencia

MIT.
