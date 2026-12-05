<script setup>
// La mesa: una partida en este aparato. Todo lo que se puede hacer lo dice el motor
// (engine.actions / engine.options) preguntando con la VISTA del jugador de turno, igual
// que lo haría un invitado en red.
import { ref, shallowRef, computed, watch } from 'vue'
import { makeEngine, seededRng } from '@dotrino/cards'
import CardView from './CardView.vue'
import { t, tx, errorText } from '../i18n.js'

const props = defineProps({
  rules: { type: /** @type {import('vue').PropType<import('@dotrino/cards').Rules>} */ (Object), required: true },
  players: { type: Number, required: true },
})
const emit = defineEmits(['exit'])

/** @typedef {import('@dotrino/cards').State} State */
/** @typedef {import('@dotrino/cards').OptionRef} OptionRef */

const seats = Array.from({ length: props.players }, (_, i) => `p${i + 1}`)
const engine = makeEngine(props.rules, { seats })
/** @type {() => number} */
let rng = seededRng(newSeed())
/** @type {import('vue').ShallowRef<State>} */
const state = shallowRef(engine.initialState(rng))

/** ¿Hay algo que solo ve su dueño? Entonces hay que pasar el aparato entre turnos. */
const secret = Object.values(props.rules.zones).some((z) => z.visibility === 'owner') && props.players > 1
/** Quién está mirando la pantalla ahora (null = nadie: tapada). */
const viewer = ref(/** @type {string | null} */ (secret ? null : seats[0]))
const error = ref('')

/** @returns {number} */
function newSeed () {
  const a = new Uint32Array(1)
  crypto.getRandomValues(a)
  return a[0]
}

const currentSeat = computed(() => state.value.players[state.value.current].id)
// Sin secretos, la pantalla sigue siempre al jugador de turno.
const seat = computed(() => (secret ? viewer.value : currentSeat.value))
const view = computed(() => engine.view(state.value, seat.value))
const over = computed(() => state.value.over)
const covered = computed(() => secret && !over.value && viewer.value !== currentSeat.value)

watch(currentSeat, () => { if (secret) viewer.value = null })

/** @param {string} id */
function playerName (id) {
  return t('play.player', { n: seats.indexOf(id) + 1 })
}

// ── selección de parámetros ──
/** @type {import('vue').Ref<null | { action: string, args: Record<string, unknown>, param: { name: string, type: string, label: unknown, min: number, max: number, optional: boolean }, options: OptionRef[], picks: string[] }>} */
const sel = ref(null)

const actions = computed(() => (seat.value && !over.value && !covered.value) ? engine.actions(view.value, seat.value) : [])

const optionIds = computed(() => new Set((sel.value?.options || []).filter((o) => o.kind !== 'value').map((o) => /** @type {{ id: string }} */ (o).id)))

/** @param {string} name */
function startAction (name) {
  error.value = ''
  sel.value = null
  step(name, {})
}

/** @param {string} name @param {Record<string, unknown>} args */
function step (name, args) {
  const who = seat.value
  if (!who) return
  const r = engine.options(view.value, who, name, args)
  if ('error' in r) { error.value = errorText({ code: r.error }); sel.value = null; return }
  if ('done' in r) {
    sel.value = null
    if (!r.valid && !props.rules.actions?.[name]?.onInvalid) { error.value = t('play.invalid'); return }
    apply({ action: name, args })
    return
  }
  // Una sola opción de elegir entre valores (p. ej. el palo cuando no hay 8): sin preguntar.
  if (r.param.type === 'choice' && r.options.length === 1) {
    const o = r.options[0]
    step(name, { ...args, [r.param.name]: o.kind === 'value' ? o.value : o.id })
    return
  }
  sel.value = { action: name, args, param: r.param, options: r.options, picks: [] }
}

/** @param {import('@dotrino/cards').Move} move */
function apply (move) {
  const who = seat.value
  if (!who) return
  try {
    state.value = engine.reducer(state.value, move, { seat: who, rng })
  } catch (e) {
    error.value = errorText(e)
  }
}

/** @param {string} id */
function pickRef (id) {
  const s = sel.value
  if (!s || !optionIds.value.has(id)) return false
  if (s.param.type === 'cards') {
    const i = s.picks.indexOf(id)
    if (i >= 0) s.picks.splice(i, 1)
    else if (s.picks.length < s.param.max) s.picks.push(id)
    return true
  }
  step(s.action, { ...s.args, [s.param.name]: id })
  return true
}

/** @param {unknown} value */
function pickValue (value) {
  const s = sel.value
  if (!s) return
  step(s.action, { ...s.args, [s.param.name]: value })
}

function confirmMany () {
  const s = sel.value
  if (!s) return
  step(s.action, { ...s.args, [s.param.name]: s.picks.slice() })
}

/**
 * Tocar una carta (o un jugador) sin estar eligiendo empieza la primera acción que la
 * acepta como primer parámetro.
 * @param {string} id
 */
function touch (id) {
  if (pickRef(id)) return
  if (sel.value) return
  const who = seat.value
  if (!who) return
  for (const a of actions.value) {
    const r = engine.options(view.value, who, a.name, {})
    if (!('param' in r) || r.param.type === 'choice') continue
    if (!r.options.some((o) => o.kind !== 'value' && o.id === id)) continue
    error.value = ''
    if (r.param.type === 'cards') {
      sel.value = { action: a.name, args: {}, param: r.param, options: r.options, picks: [id] }
    } else {
      step(a.name, { [r.param.name]: id })
    }
    return
  }
}

/** Una carta se puede tocar si es opción ahora, o si empieza alguna acción. @param {string} id */
function selectable (id) {
  if (sel.value) return optionIds.value.has(id)
  return startable.value.has(id)
}
const startable = computed(() => {
  const out = new Set()
  const who = seat.value
  if (!who || sel.value) return out
  for (const a of actions.value) {
    const r = engine.options(view.value, who, a.name, {})
    if (!('param' in r) || r.param.type === 'choice') continue
    for (const o of r.options) if (o.kind !== 'value') out.add(o.id)
  }
  return out
})

// ── la mesa ──
const zoneNames = Object.keys(props.rules.zones)
/** @param {string | null} owner */
function zonesOf (owner) {
  return zoneNames
    .map((name) => ({ name, key: owner ? `${name}@${owner}` : name, def: props.rules.zones[name] }))
    .filter((z) => (owner ? z.def.owner === 'player' : z.def.owner === 'shared'))
}
/** El que mira va abajo; los demás, arriba en orden de turno. */
const opponents = computed(() => {
  const me = seat.value ?? currentSeat.value
  const i = seats.indexOf(me)
  return [...seats.slice(i + 1), ...seats.slice(0, i)]
})
const bottomSeat = computed(() => seat.value ?? currentSeat.value)

/** @param {string} key */
function cardsIn (key) {
  const v = view.value
  return (v.zones[key] || []).map((id) => v.cards[id])
}
/** Un montón (o una zona que nadie ve) se dibuja con la carta de arriba y cuántas hay. @param {{ layout?: string, visibility: string }} def */
function isStack (def) { return def.layout === 'stack' || def.visibility === 'none' }
/** @param {import('@dotrino/cards').Card} c */
function face (c) { return c.hidden ? null : engine.face(c) }

const winnersText = computed(() => {
  const o = over.value
  if (!o) return ''
  if (!o.winners.length) return t('play.tie')
  const names = o.winners.map(playerName).join(', ')
  return o.winners.length > 1 ? t('play.wonMany', { names }) : t('play.won', { names })
})

function again () {
  rng = seededRng(newSeed())
  sel.value = null
  error.value = ''
  state.value = engine.initialState(rng)
  viewer.value = secret ? null : seats[0]
}

function resign () {
  sel.value = null
  apply({ action: '$resign' })
}

const lastLog = computed(() => view.value.log.slice(-4).reverse())
</script>

<template>
  <section class="table" data-testid="table">
    <header class="bar">
      <strong>{{ tx(rules.name) }}</strong>
      <span class="muted">{{ t('play.turn', { n: view.turn }) }} · {{ playerName(currentSeat) }}</span>
      <span class="spacer"></span>
      <button v-if="!over" type="button" class="ghost sm" data-testid="resign" :disabled="covered" @click="resign">{{ t('play.resign') }}</button>
      <button type="button" class="ghost sm" data-testid="exit" @click="emit('exit')">{{ t('play.exit') }}</button>
    </header>

    <div v-if="covered" class="cover" data-testid="handoff">
      <h2>{{ t('play.handOff', { name: playerName(currentSeat) }) }}</h2>
      <p class="muted">{{ t('play.handOffBody') }}</p>
      <button type="button" class="primary" data-testid="reveal" @click="viewer = currentSeat">{{ t('play.reveal') }}</button>
    </div>

    <template v-else>
      <div v-for="p in opponents" :key="p" class="player other" :class="{ turn: p === currentSeat }" :data-testid="`player-${p}`">
        <button type="button" class="pname" :class="{ selectable: selectable(p) }" :disabled="!selectable(p)" @click="touch(p)">
          {{ playerName(p) }}
          <span v-if="view.players.find(x => x.id === p)?.out" class="tag">{{ t('play.out') }}</span>
        </button>
        <span v-for="(s, i) in engine.playerFace(view, p)" :key="i" class="pstat" :title="tx(s.label)">{{ s.icon || tx(s.label) }} {{ s.value }}</span>
        <div class="zones">
          <div v-for="z in zonesOf(p)" :key="z.key" class="zone" :class="isStack(z.def) ? 'stack' : 'row'">
            <span class="zlabel">{{ tx(z.def.label) || z.name }} · {{ cardsIn(z.key).length }}</span>
            <div class="cards">
              <template v-if="isStack(z.def)">
                <CardView v-if="cardsIn(z.key).length" :card="cardsIn(z.key)[cardsIn(z.key).length - 1]" :face="face(cardsIn(z.key)[cardsIn(z.key).length - 1])" />
              </template>
              <template v-else>
                <CardView v-for="c in cardsIn(z.key)" :key="c.id" :card="c" :face="face(c)" :selectable="selectable(c.id)" :selected="!!sel?.picks.includes(c.id)" @pick="touch" />
              </template>
            </div>
          </div>
        </div>
      </div>

      <div class="shared">
        <div v-for="z in zonesOf(null)" :key="z.key" class="zone" :class="isStack(z.def) ? 'stack' : 'row'" :data-testid="`zone-${z.name}`">
          <span class="zlabel">{{ tx(z.def.label) || z.name }} · {{ cardsIn(z.key).length }}</span>
          <div class="cards">
            <template v-if="isStack(z.def)">
              <CardView v-if="cardsIn(z.key).length" :card="cardsIn(z.key)[cardsIn(z.key).length - 1]" :face="face(cardsIn(z.key)[cardsIn(z.key).length - 1])" :selectable="selectable(cardsIn(z.key)[cardsIn(z.key).length - 1].id)" @pick="touch" />
            </template>
            <template v-else>
              <CardView v-for="c in cardsIn(z.key)" :key="c.id" :card="c" :face="face(c)" :selectable="selectable(c.id)" :selected="!!sel?.picks.includes(c.id)" @pick="touch" />
            </template>
          </div>
        </div>
      </div>

      <div class="player me" :class="{ turn: bottomSeat === currentSeat }" :data-testid="`player-${bottomSeat}`">
        <button type="button" class="pname" :class="{ selectable: selectable(bottomSeat) }" :disabled="!selectable(bottomSeat)" @click="touch(bottomSeat)">
          {{ playerName(bottomSeat) }}
        </button>
        <span v-for="(s, i) in engine.playerFace(view, bottomSeat)" :key="i" class="pstat" :title="tx(s.label)">{{ s.icon || tx(s.label) }} {{ s.value }}</span>
        <div class="zones">
          <div v-for="z in zonesOf(bottomSeat)" :key="z.key" class="zone" :class="isStack(z.def) ? 'stack' : 'row'">
            <span class="zlabel">{{ tx(z.def.label) || z.name }} · {{ cardsIn(z.key).length }}</span>
            <div class="cards">
              <template v-if="isStack(z.def)">
                <CardView v-if="cardsIn(z.key).length" :card="cardsIn(z.key)[cardsIn(z.key).length - 1]" :face="face(cardsIn(z.key)[cardsIn(z.key).length - 1])" />
              </template>
              <template v-else>
                <CardView v-for="c in cardsIn(z.key)" :key="c.id" :card="c" :face="face(c)" :selectable="selectable(c.id)" :selected="!!sel?.picks.includes(c.id)" @pick="touch" />
              </template>
            </div>
          </div>
        </div>
      </div>

      <div v-if="lastLog.length" class="log" :aria-label="t('play.log')">
        <span v-for="(l, i) in lastLog" :key="i">{{ tx(l.text) }}</span>
      </div>
    </template>

    <footer class="actions" data-testid="actions">
      <p v-if="error" class="error" role="alert" data-testid="error">{{ error }}</p>
      <template v-if="over">
        <strong class="result" data-testid="result">{{ winnersText }}</strong>
        <button type="button" class="primary" data-testid="again" @click="again">{{ t('play.again') }}</button>
      </template>
      <template v-else-if="sel">
        <span class="prompt">
          {{ sel.param.type === 'cards' ? t('play.chooseMany', { what: tx(sel.param.label), n: sel.picks.length }) : t('play.choose', { what: tx(sel.param.label) }) }}
        </span>
        <template v-if="sel.param.type === 'choice'">
          <button v-for="(o, i) in sel.options" :key="i" type="button" class="choice" :data-testid="`choice-${i}`" @click="pickValue(o.kind === 'value' ? o.value : o.id)">{{ o.kind === 'value' ? tx(o.value) : o.id }}</button>
        </template>
        <button v-if="sel.param.type === 'cards'" type="button" class="primary" data-testid="confirm" :disabled="sel.picks.length < sel.param.min" @click="confirmMany">{{ t('play.done') }}</button>
        <button type="button" class="ghost" data-testid="cancel" @click="sel = null">{{ t('play.cancel') }}</button>
      </template>
      <template v-else-if="!covered">
        <button v-for="a in actions" :key="a.name" type="button" class="action" :data-testid="`action-${a.name}`" @click="startAction(a.name)">{{ tx(a.label) }}</button>
        <span v-if="!actions.length" class="muted">{{ t('play.noActions') }}</span>
      </template>
    </footer>
  </section>
</template>

<style scoped>
.table { display: flex; flex-direction: column; gap: 10px; padding: 10px clamp(8px, 2vw, 20px) 120px; max-width: 1100px; margin: 0 auto; }
.bar { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.spacer { flex: 1; }
.player { border: 1px solid var(--dt-line); border-radius: var(--dt-radius-lg); padding: 8px; background: var(--dt-surface); display: flex; flex-wrap: wrap; align-items: center; gap: 6px 12px; }
.player.turn { border-color: var(--dt-accent); box-shadow: 0 0 0 2px color-mix(in srgb, var(--dt-accent) 30%, transparent); }
.pname { font: inherit; font-weight: 700; background: none; border: 0; color: var(--dt-text); padding: 2px 6px; border-radius: var(--dt-radius-sm); }
.pname.selectable { outline: 3px solid color-mix(in srgb, var(--dt-accent) 55%, transparent); cursor: pointer; }
.pname:disabled { cursor: default; }
.pstat { font-weight: 600; color: var(--dt-text-dim); }
.tag { font-size: 0.75rem; color: var(--dt-error); margin-left: 4px; }
.zones { display: flex; flex-wrap: wrap; gap: 10px; width: 100%; }
.zone { display: flex; flex-direction: column; gap: 4px; min-width: 70px; }
.zone.row { flex: 1 1 300px; min-width: 0; }
.zone.stack { flex: 0 0 auto; }
.zlabel { font-size: 0.75rem; color: var(--dt-text-dim); }
.cards { display: flex; gap: 6px; overflow-x: auto; padding: 8px 2px; min-height: 40px; }
.other .cards :deep(.back) { width: 34px; min-height: 48px; }
.other .cards { gap: 3px; }
.shared { display: flex; flex-wrap: wrap; gap: 14px; justify-content: center; padding: 6px 0; }
.log { display: flex; flex-direction: column; font-size: 0.8rem; color: var(--dt-text-dim); }
.cover { text-align: center; padding: 48px 16px; display: flex; flex-direction: column; align-items: center; gap: 10px; }
.actions {
  position: fixed; left: 0; right: 0; bottom: 0;
  display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: 8px;
  padding: 10px 12px calc(10px + env(safe-area-inset-bottom));
  background: var(--dt-surface-2); border-top: 1px solid var(--dt-line);
}
.error { width: 100%; text-align: center; color: var(--dt-error); margin: 0; }
.prompt { font-weight: 600; }
.result { font-size: 1.1rem; }
</style>
