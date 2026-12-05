<script setup>
// Antes de jugar: cuántos juegan.
import { ref } from 'vue'
import { t, tx } from '../i18n.js'

const props = defineProps({
  game: { type: /** @type {import('vue').PropType<import('../types').Game>} */ (Object), required: true },
})
const emit = defineEmits(['start', 'cancel'])
const { min, max } = props.game.rules.players
const n = ref(Math.max(min, Math.min(2, max)))
const counts = Array.from({ length: max - min + 1 }, (_, i) => min + i)
</script>

<template>
  <section class="setup">
    <h2>{{ tx(game.rules.name) }}</h2>
    <p class="muted">{{ tx(game.rules.description) }}</p>
    <p v-if="game.rules.notes" class="muted small">{{ tx(game.rules.notes) }}</p>
    <h3>{{ t('setup.title') }}</h3>
    <div class="counts" role="radiogroup">
      <button v-for="c in counts" :key="c" type="button" class="count" role="radio" :aria-checked="n === c" :class="{ on: n === c }" :data-testid="`players-${c}`" @click="n = c">{{ c }}</button>
    </div>
    <p class="muted small">{{ t('setup.local') }}</p>
    <div class="buttons">
      <button type="button" class="primary" data-testid="start" @click="emit('start', n)">{{ t('setup.start') }}</button>
      <button type="button" class="ghost" @click="emit('cancel')">{{ t('play.cancel') }}</button>
    </div>
  </section>
</template>

<style scoped>
.setup { max-width: 560px; margin: 0 auto; padding: 16px; }
.counts { display: flex; gap: 8px; flex-wrap: wrap; margin-bottom: 8px; }
.count { min-width: 44px; padding: 8px 12px; border-radius: var(--dt-radius-pill); border: 1px solid var(--dt-line); background: var(--dt-surface); color: var(--dt-text); font: inherit; cursor: pointer; }
.count.on { background: var(--dt-accent); color: var(--dt-accent-ink); border-color: var(--dt-accent); }
.buttons { display: flex; gap: 8px; margin-top: 12px; }
.small { font-size: 0.85rem; }
</style>
