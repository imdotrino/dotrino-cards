<script setup>
// Editor de un juego: el JSON de las reglas, validado mientras se escribe.
import { ref, computed } from 'vue'
import { compile } from '@dotrino/cards'
import { t, tx, lang, errorText } from '../i18n.js'
import { aiPrompt } from '../lib/aiPrompt.js'

const props = defineProps({
  game: { type: /** @type {import('vue').PropType<import('../types').Game>} */ (Object), required: true },
  busy: { type: Boolean, default: false },
})
const emit = defineEmits(['save', 'saveAsNew', 'test', 'cancel'])

const text = ref(JSON.stringify(props.game.rules, null, 2))
const notice = ref('')

/** El resultado de leer y validar el texto: las reglas, o el error. */
const parsed = computed(() => {
  let raw
  try { raw = JSON.parse(text.value) } catch (e) {
    return { error: t('editor.invalidJson', { message: e instanceof Error ? e.message : String(e) }) }
  }
  try { return { rules: compile(raw) } } catch (e) { return { error: errorText(e) } }
})
const rules = computed(() => ('rules' in parsed.value ? parsed.value.rules : null))

const name = computed({
  get: () => (rules.value ? tx(rules.value.name) : ''),
  set: (v) => {
    const r = JSON.parse(text.value)
    if (r.name && typeof r.name === 'object') r.name = { ...r.name, [lang.value]: v }
    else r.name = v
    text.value = JSON.stringify(r, null, 2)
  },
})

const summary = computed(() => {
  const r = rules.value
  if (!r) return []
  const p = r.players.min
  const perPlayer = (/** @type {Record<string, unknown>} */ c) => r.zones[String(c.zone || 'deck')]?.owner === 'player'
  const n = r.cards.reduce((acc, c) => {
    const variants = Array.isArray(c.product) ? c.product.reduce((a, l) => a * (Array.isArray(l) ? l.length : 1), 1) : 1
    return acc + variants * Number(c.copies ?? 1) * (perPlayer(c) ? p : 1)
  }, 0)
  return [
    t('editor.cardsCount', { n, p }),
    t('editor.zones', { list: Object.entries(r.zones).map(([k, z]) => tx(z.label) || k).join(', ') }),
    t('editor.phases', { list: r.turn.phases.map((ph) => tx(ph.label) || ph.id).join(' → ') }),
    t('editor.actions', { list: Object.entries(r.actions || {}).map(([k, a]) => tx(a.label) || k).join(', ') }),
  ]
})

async function copyPrompt () {
  await navigator.clipboard.writeText(aiPrompt(lang.value, text.value))
  notice.value = t('editor.promptCopied')
}
</script>

<template>
  <section class="editor">
    <label class="field">
      <span>{{ t('editor.name') }}</span>
      <input v-model.lazy="name" type="text" data-testid="editor-name" :disabled="!rules" />
    </label>

    <p v-if="'error' in parsed" class="error" role="alert" data-testid="editor-error">{{ parsed.error }}</p>
    <p v-else class="ok" data-testid="editor-ok">{{ t('editor.valid') }}</p>

    <ul v-if="summary.length" class="summary" :aria-label="t('editor.summary')">
      <li v-for="(s, i) in summary" :key="i">{{ s }}</li>
    </ul>

    <label class="field grow">
      <span>{{ t('editor.rules') }}</span>
      <textarea v-model="text" spellcheck="false" data-testid="editor-json"></textarea>
    </label>

    <p v-if="game.factory" class="muted small">{{ t('editor.factoryNote') }}</p>
    <p v-if="notice" class="muted small" role="status">{{ notice }}</p>

    <div class="buttons">
      <button type="button" class="primary" data-testid="editor-save" :disabled="!rules || game.factory || busy" @click="emit('save', rules)">{{ t('editor.save') }}</button>
      <button type="button" class="ghost" data-testid="editor-save-new" :disabled="!rules || busy" @click="emit('saveAsNew', rules)">{{ t('editor.saveAsNew') }}</button>
      <button type="button" class="ghost" data-testid="editor-test" :disabled="!rules" @click="emit('test', rules)">{{ t('editor.test') }}</button>
      <button type="button" class="ghost" data-testid="editor-prompt" @click="copyPrompt">{{ t('editor.prompt') }}</button>
      <button type="button" class="ghost" @click="emit('cancel')">{{ t('play.cancel') }}</button>
    </div>
  </section>
</template>

<style scoped>
.editor { max-width: 980px; margin: 0 auto; padding: 12px 16px 24px; display: flex; flex-direction: column; gap: 10px; min-height: calc(100dvh - 90px); }
.field { display: flex; flex-direction: column; gap: 4px; font-weight: 600; }
.field input { font: inherit; font-weight: 400; padding: 8px 10px; border-radius: var(--dt-radius); border: 1px solid var(--dt-line); background: var(--dt-surface); color: var(--dt-text); }
.grow { flex: 1; }
textarea { flex: 1; min-height: 50vh; font-family: var(--dt-font-mono); font-size: 0.82rem; padding: 10px; border-radius: var(--dt-radius); border: 1px solid var(--dt-line); background: var(--dt-surface); color: var(--dt-text); resize: vertical; tab-size: 2; }
.summary { margin: 0; padding-left: 18px; color: var(--dt-text-dim); font-size: 0.88rem; }
.error { color: var(--dt-error); margin: 0; word-break: break-word; }
.ok { color: var(--dt-ok); margin: 0; }
.buttons { display: flex; gap: 8px; flex-wrap: wrap; }
.small { font-size: 0.85rem; margin: 0; }
</style>
