// Instrucciones para que una IA escriba un juego en el formato de @dotrino/cards. Se copian
// al portapapeles: la app no habla con ninguna IA.
import language from '@dotrino/cards/LANGUAGE.md?raw'
import example from '@dotrino/cards/rules/crazy-eights.json?raw'

/**
 * @param {'es' | 'en'} lang
 * @param {string} current las reglas que hay ahora en el editor
 * @returns {string}
 */
export function aiPrompt (lang, current) {
  const head = lang === 'es'
    ? 'Quiero que escribas un juego de cartas en el formato JSON que explico abajo. Responde SOLO con el JSON completo, sin texto antes ni después. Pon los textos en español y en inglés ({ "es": …, "en": … }). Usa solo lo que describe el lenguaje.'
    : 'I want you to write a card game in the JSON format explained below. Reply ONLY with the complete JSON, no text before or after. Write texts in Spanish and English ({ "es": …, "en": … }). Use only what the language describes.'
  const ex = lang === 'es' ? 'Ejemplo completo (Ocho locos):' : 'Complete example (Crazy Eights):'
  const cur = lang === 'es' ? 'Reglas de partida (cámbialas o empieza de cero):' : 'Starting rules (change them or start from scratch):'
  const ask = lang === 'es' ? 'El juego que quiero:' : 'The game I want:'
  return `${head}\n\n${language}\n\n${ex}\n\n${example}\n\n${cur}\n\n${current}\n\n${ask}\n`
}
