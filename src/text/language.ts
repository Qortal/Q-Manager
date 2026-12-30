/** Hub's language: how the app learns about it, now and while it is open. Light and dark work alike (../hub-theme/mode.ts). */
import { directionOf, setTexts } from './index';
import { en, type Texts } from './en';

/** Each in a file of its own: only the one that shows is loaded. */
const OTHERS: Record<string, () => Promise<{ texts: Texts }>> = {
  ar: () => import('./ar'),
  de: () => import('./de'),
  es: () => import('./es'),
  et: () => import('./et'),
  fi: () => import('./fi'),
  fr: () => import('./fr'),
  it: () => import('./it'),
  ja: () => import('./ja'),
  pt: () => import('./pt'),
  ru: () => import('./ru'),
  zh: () => import('./zh'),
};
export const LANGUAGES: readonly string[] = ['en', ...Object.keys(OTHERS)];
export const textsOf = async (code: string): Promise<Texts> => (code === 'en' ? en : (await OTHERS[code]()).texts);

/** Remembered for reloads that lose it. */
export const LANGUAGE_KEY = 'q-manager-2-hub-language';

/** What Hub said while this page is open: newer than the address. */
let told = '';
/** What was asked for last. */
let wanted = 'en';

/** "pt-BR" is "pt". What there are no texts for shows in English, and what isn't said at all is ''. */
function readable(code: unknown): string {
  const base = typeof code === 'string' ? code.toLowerCase().split(/[-_]/)[0] : '';
  return !base || LANGUAGES.includes(base) ? base : 'en';
}

function remember(code: string): void {
  try {
    localStorage.setItem(LANGUAGE_KEY, code);
  } catch {
    // Private windows: it holds for this page.
  }
}

/**
 * Hub and GO open an app with `?lang=de`, and Core repeats it as `_qdnLang`. A reload without it
 * makes Core say "en" whatever Hub shows, so what was remembered comes before that. Outside of
 * Hub nobody says anything, then it is the browser's.
 */
export function readLanguage(): string {
  if (told) return told;
  const fromUrl = readable(new URLSearchParams(location.search).get('lang'));
  if (fromUrl) {
    remember(fromUrl);
    return fromUrl;
  }
  let kept: string | null = null;
  try {
    kept = localStorage.getItem(LANGUAGE_KEY);
  } catch {
    // Private windows.
  }
  return readable(kept) || readable((window as { _qdnLang?: string })._qdnLang) || (navigator.languages ?? []).find((l) => LANGUAGES.includes(l.split('-')[0]))?.split('-')[0] || 'en';
}

/** Hub posts `{ action: 'LANGUAGE_CHANGED', language }` when another one is chosen there. */
export function languageFromMessage(data: unknown): string {
  const { action, language } = (data ?? {}) as { action?: unknown; language?: unknown };
  return action === 'LANGUAGE_CHANGED' ? readable(language) : '';
}

const pause = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

/** Loads the texts and shows them. The last wish counts, and one that can't be loaded changes nothing. */
export async function speak(code: string): Promise<void> {
  wanted = code;
  const texts = await textsOf(code).catch(() => pause(2000).then(() => textsOf(code)));
  if (wanted !== code) return;
  document.documentElement.lang = code;
  document.documentElement.dir = directionOf(code);
  setTexts(code, texts);
}

/** As long as the texts may take before the app shows in English first. */
const PATIENCE_MS = 1500;

/** Before anything is drawn: Hub's language now, and from then on whenever it changes there. */
export async function startLanguage(): Promise<void> {
  window.addEventListener('message', (event: MessageEvent) => {
    const next = languageFromMessage(event.data);
    if (!next) return;
    told = next;
    remember(next);
    void speak(next).catch(() => undefined);
  });
  await Promise.race([speak(readLanguage()).catch(() => undefined), pause(PATIENCE_MS)]);
}

/** English again, and nothing said (tests). */
export function forgetLanguage(): void {
  told = '';
  void speak('en');
}
