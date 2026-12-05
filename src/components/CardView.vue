<script setup>
// Una carta en la mesa: su cara sale de `display` de las reglas (engine.face).
import { computed } from 'vue'
import { tx } from '../i18n.js'

const props = defineProps({
  card: { type: /** @type {import('vue').PropType<import('@dotrino/cards').Card>} */ (Object), required: true },
  face: { type: /** @type {import('vue').PropType<import('@dotrino/cards').Face | null>} */ (Object), default: null },
  selectable: { type: Boolean, default: false },
  selected: { type: Boolean, default: false },
})
defineEmits(['pick'])

const color = computed(() => (typeof props.face?.color === 'string' ? props.face.color : 'var(--dt-accent)'))
const title = computed(() => tx(props.face?.title))
const text = computed(() => tx(props.face?.text))
</script>

<template>
  <button
    v-if="!card.hidden"
    type="button"
    class="card"
    :class="{ selectable, selected, plain: !text && !face?.stats?.length }"
    :style="{ '--card-color': color }"
    :data-testid="`card-${card.id}`"
    :data-card-id="card.id"
    :title="text || title"
    :disabled="!selectable"
    @click="$emit('pick', card.id)"
  >
    <span class="title">{{ title }}</span>
    <span v-if="text" class="text">{{ text }}</span>
    <span v-if="face?.stats?.length" class="stats">
      <span v-for="(s, i) in face.stats" :key="i" class="stat" :title="tx(s.label)">
        <span v-if="s.icon" class="icon">{{ s.icon }}</span>{{ s.value }}
      </span>
    </span>
  </button>
  <span v-else class="card back" aria-hidden="true"></span>
</template>

<style scoped>
.card {
  --card-color: var(--dt-accent);
  position: relative;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: 2px;
  width: clamp(58px, 15vw, 84px);
  min-height: clamp(82px, 21vw, 118px);
  padding: 6px 5px;
  border-radius: 10px;
  border: 2px solid var(--card-color);
  /* La carta es papel: clara en los dos temas, para que el color de las reglas se lea. */
  background: #fbfaf6;
  color: #1f2933;
  font: inherit;
  text-align: left;
  flex: 0 0 auto;
  box-shadow: 0 1px 2px rgb(0 0 0 / 0.12);
}
.card:disabled { opacity: 1; cursor: default; }
.title { font-weight: 700; font-size: 0.82rem; line-height: 1.1; color: var(--card-color); word-break: break-word; }
.text { font-size: 0.6rem; line-height: 1.15; opacity: 0.85; overflow: hidden; display: -webkit-box; -webkit-line-clamp: 4; line-clamp: 4; -webkit-box-orient: vertical; }
.stats { display: flex; justify-content: space-between; gap: 2px; font-size: 0.72rem; font-weight: 700; }
.stat { white-space: nowrap; }
.icon { opacity: 0.7; margin-right: 1px; }
.selectable { cursor: pointer; outline: 3px solid color-mix(in srgb, var(--dt-accent) 55%, transparent); outline-offset: 1px; }
.selectable:hover { transform: translateY(-3px); }
.selected { outline: 3px solid var(--dt-gold); transform: translateY(-6px); }
.plain { justify-content: center; align-items: center; }
.plain .title { font-size: 1.35rem; }
.back {
  border-color: var(--dt-accent);
  background: repeating-linear-gradient(45deg, var(--dt-accent) 0 6px, color-mix(in srgb, var(--dt-accent) 75%, #fff) 6px 12px);
}
</style>
