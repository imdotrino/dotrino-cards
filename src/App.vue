<script setup>
import { ref, computed, onMounted } from 'vue'
import '@dotrino/topbar'
import { minPlayers } from '@dotrino/cards'
import { useBackLayer } from '@dotrino/nav/vue'
import { lang, setLang, t, tx, errorText } from './i18n.js'
import { getIdentity } from './services/identity.js'
import { getReputation } from './services/reputation.js'
import { getStore } from './services/store.js'
import { FACTORY, listMine, saveGame, removeGame } from './lib/library.js'
import Library from './components/Library.vue'
import Setup from './components/Setup.vue'
import Table from './components/Table.vue'
import Editor from './components/Editor.vue'

/** @typedef {import('./types').Game} Game */

/** @type {import('vue').Ref<import('@dotrino/topbar').DotrinoTopbar | null>} */
const topbar = ref(null)

/** @type {import('vue').Ref<'library' | 'setup' | 'play' | 'edit'>} */
const screen = ref('library')
const mine = ref(/** @type {Game[]} */ ([]))
const mineError = ref('')
const busy = ref(false)
const notice = ref('')
/** El juego elegido para jugar o editar. */
const current = ref(/** @type {Game | null} */ (null))
const players = ref(2)
/** Si la partida es una prueba desde el editor, al salir se vuelve al editor. */
const fromEditor = ref(false)

// «Volver» (botón, gesto o atrás) cierra la pantalla abierta y vuelve a la biblioteca.
const away = computed({
  get: () => screen.value !== 'library',
  set: (v) => { if (!v) back() },
})
useBackLayer(away)

function back () {
  if (screen.value === 'play' && fromEditor.value) { screen.value = 'edit'; return }
  screen.value = 'library'
  fromEditor.value = false
}

async function loadMine () {
  mineError.value = ''
  try { mine.value = await listMine() } catch (e) { mineError.value = errorText(e) }
}

/** @param {Game} g */
function play (g) { current.value = g; fromEditor.value = false; screen.value = 'setup' }
/** @param {number} n */
function start (n) { players.value = n; screen.value = 'play' }

/** @param {Game} g */
function edit (g) { current.value = g; notice.value = ''; screen.value = 'edit' }

/** @param {Game} g */
function copy (g) {
  const rules = structuredClone(g.rules)
  const base = tx(rules.name)
  rules.name = t('library.copyName', { name: base })
  rules.id = undefined
  current.value = { id: '', rules, factory: false, created: 0, ts: 0 }
  notice.value = ''
  screen.value = 'edit'
}

/** @param {import('@dotrino/cards').Rules} rules @param {boolean} asNew */
async function save (rules, asNew) {
  const g = current.value
  if (!g) return
  busy.value = true
  try {
    const saved = await saveGame({ id: asNew || !g.id ? undefined : g.id, rules, created: asNew ? undefined : g.created })
    current.value = saved
    notice.value = t('editor.saved')
    await loadMine()
  } catch (e) {
    notice.value = errorText(e)
  } finally {
    busy.value = false
  }
}

/** @param {import('@dotrino/cards').Rules} rules */
function test (rules) {
  const g = current.value
  if (!g) return
  current.value = { ...g, rules }
  fromEditor.value = true
  players.value = minPlayers(rules)
  screen.value = 'play'
}

/** @param {Game} g */
async function remove (g) {
  try { await removeGame(g.id); await loadMine() } catch (e) { mineError.value = errorText(e) }
}

/** @param {CustomEvent<{ lang: string }>} e */
function onLang (e) { setLang(e.detail.lang) }

/** El topbar ya montado; sin él no hay dónde poner la identidad, y se dice. */
function mountedTopbar () {
  if (!topbar.value) throw new Error('topbar is not mounted')
  return topbar.value
}

onMounted(() => {
  loadMine()
  // Identidad del topbar (§6.1), después del primer pintado.
  getIdentity().then(async (id) => {
    const tb = mountedTopbar()
    tb.identity = id
    // Si la cuenta de este navegador se borra, lo que hay en pantalla ya no existe: se recarga.
    id.onVault?.((e) => { if (e?.phase === 'account-removed') location.reload() })
    tb.reputation = await getReputation()
  }).catch((e) => console.error('[cards] topbar identity:', e))
  // El estado del respaldo, también en el botón de perfil.
  getStore().then((store) => { mountedTopbar().store = store })
    .catch((e) => console.error('[cards] topbar store:', e))
})
</script>

<template>
  <dotrino-topbar
    ref="topbar"
    brand="Cards"
    icon="./icon.svg"
    support-repo="imdotrino/dotrino-cards"
    support-discord="https://discord.gg/D648uq7cth"
    profile theme
    @dotrino-lang="onLang"
  >
    <dotrino-install slot="end" class="cc-install sm" :lang="lang"></dotrino-install>
  </dotrino-topbar>

  <main>
    <Library v-if="screen === 'library'" :factory="FACTORY" :mine="mine" :mine-error="mineError" @play="play" @edit="edit" @copy="copy" @remove="remove" @retry="loadMine" />
    <Setup v-else-if="screen === 'setup' && current" :game="current" @start="start" @cancel="back" />
    <Table v-else-if="screen === 'play' && current" :key="`${current.id}:${players}`" :rules="current.rules" :players="players" @exit="back" />
    <template v-else-if="screen === 'edit' && current">
      <p v-if="notice" class="notice" role="status" data-testid="notice">{{ notice }}</p>
      <Editor :key="current.id + ':' + current.ts" :game="current" :busy="busy" @save="(r) => save(r, false)" @save-as-new="(r) => save(r, true)" @test="test" @cancel="back" />
    </template>
  </main>
</template>

<style scoped>
.notice { text-align: center; margin: 8px 0 0; color: var(--dt-text-dim); }
</style>
