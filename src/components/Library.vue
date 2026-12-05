<script setup>
// La biblioteca: los juegos que vienen con la app y los tuyos. Pantalla administrativa (§5.1).
import { ref } from 'vue'
import { t, tx } from '../i18n.js'

defineProps({
  factory: { type: /** @type {import('vue').PropType<import('../types').Game[]>} */ (Array), required: true },
  mine: { type: /** @type {import('vue').PropType<import('../types').Game[]>} */ (Array), required: true },
  mineError: { type: String, default: '' },
})
const emit = defineEmits(['play', 'edit', 'copy', 'remove', 'retry'])

/** Juego que se está por borrar (diálogo de confirmación propio, nunca confirm()). */
const confirming = ref(/** @type {import('../types').Game | null} */ (null))

/** @param {import('../types').Game} g */
function players (g) {
  const { min, max } = g.rules.players
  return min === max ? t('library.playersOne', { n: min }) : t('library.players', { min, max })
}
</script>

<template>
  <section class="library">
    <h2>{{ t('library.factory') }}</h2>
    <ul class="games">
      <li v-for="g in factory" :key="g.id" class="game" :data-game-id="g.id">
        <div class="head">
          <strong>{{ tx(g.rules.name) }}</strong>
          <span class="muted">{{ players(g) }}</span>
        </div>
        <p class="desc">{{ tx(g.rules.description) }}</p>
        <div class="buttons">
          <button type="button" class="primary" :data-testid="`play-${g.id}`" @click="emit('play', g)">{{ t('library.play') }}</button>
          <button type="button" class="ghost" :data-testid="`copy-${g.id}`" @click="emit('copy', g)">{{ t('library.copy') }}</button>
        </div>
      </li>
    </ul>

    <h2>{{ t('library.mine') }}</h2>
    <p v-if="mineError" class="error" role="alert">
      {{ mineError }}
      <button type="button" class="ghost sm" @click="emit('retry')">{{ t('boot.retry') }}</button>
    </p>
    <p v-else-if="!mine.length" class="muted">{{ t('library.emptyMine') }}</p>
    <ul class="games">
      <li v-for="g in mine" :key="g.id" class="game" :data-game-id="g.id">
        <div class="head">
          <strong>{{ tx(g.rules.name) }}</strong>
          <span class="muted">{{ players(g) }}</span>
          <button type="button" class="x" :aria-label="t('library.remove')" :title="t('library.remove')" :data-testid="`remove-${g.id}`" @click="confirming = g">✕</button>
        </div>
        <p class="desc">{{ tx(g.rules.description) }}</p>
        <div class="buttons">
          <button type="button" class="primary" :data-testid="`play-${g.id}`" @click="emit('play', g)">{{ t('library.play') }}</button>
          <button type="button" class="ghost" :data-testid="`edit-${g.id}`" @click="emit('edit', g)">{{ t('library.edit') }}</button>
        </div>
      </li>
    </ul>

    <div v-if="confirming" class="modal" role="dialog" aria-modal="true" data-testid="remove-dialog">
      <div class="box">
        <h3>{{ t('library.removeTitle', { name: tx(confirming.rules.name) }) }}</h3>
        <p>{{ t('library.removeBody') }}</p>
        <div class="buttons">
          <button type="button" class="danger" data-testid="remove-confirm" @click="emit('remove', confirming); confirming = null">{{ t('library.removeConfirm') }}</button>
          <button type="button" class="ghost" @click="confirming = null">{{ t('library.cancel') }}</button>
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped>
.library { max-width: 880px; margin: 0 auto; padding: 12px 16px 40px; }
h2 { font-size: 1rem; margin: 18px 0 8px; color: var(--dt-text-dim); }
.games { list-style: none; padding: 0; margin: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(250px, 1fr)); gap: 12px; }
.game { border: 1px solid var(--dt-line); border-radius: var(--dt-radius-lg); background: var(--dt-surface); padding: 12px; display: flex; flex-direction: column; gap: 8px; }
.head { display: flex; align-items: baseline; gap: 8px; flex-wrap: wrap; }
.head .x { margin-left: auto; background: none; border: 0; color: var(--dt-text-faint); cursor: pointer; font-size: 1rem; }
.desc { margin: 0; font-size: 0.88rem; color: var(--dt-text-dim); flex: 1; }
.buttons { display: flex; gap: 8px; flex-wrap: wrap; }
.modal { position: fixed; inset: 0; background: rgb(0 0 0 / 0.45); display: grid; place-items: center; padding: 16px; z-index: 20; }
.box { background: var(--dt-surface); border-radius: var(--dt-radius-lg); padding: 18px; max-width: 420px; }
.error { color: var(--dt-error); }
</style>
