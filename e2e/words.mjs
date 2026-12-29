/** What the app says, in the language of the check: its own texts, so a check finds its buttons in all twelve. */
import { en } from '../src/text/en.ts';
import { directionOf, setTexts } from '../src/text/index.ts';

export { locale, t } from '../src/text/index.ts';

let texts = en;
export async function speak(code) {
  texts = code === 'en' ? en : (await import(`../src/text/${code}.ts`)).texts;
  setTexts(code, texts);
  return directionOf(code);
}

export const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Finds a text whatever stands in place of its values, or with the ones that are given: like('queueRunning', { i: /\d/, all: 4 }). */
export function like(key, values = {}) {
  const forms = typeof texts[key] === 'string' ? [texts[key]] : Object.values(texts[key]);
  const source = (form) =>
    form
      .split(/(\{\w+\})/)
      .map((part) => {
        const value = values[/^\{(\w+)\}$/.exec(part)?.[1]];
        if (!/^\{\w+\}$/.test(part)) return escape(part).replace(/\s+/g, '\\s+');
        return value === undefined ? '.+' : value instanceof RegExp ? value.source : `\u2068?${escape(String(value))}\u2069?`;
      })
      .join('');
  return new RegExp([...new Set(forms.map(source))].join('|'));
}
