import { afterEach, describe, expect, it, vi } from 'vitest';
import { t } from './index';
import { LANGUAGE_KEY, languageFromMessage, readLanguage, speak, startLanguage } from './language';

const at = (search: string) => window.history.replaceState(null, '', `/${search}`);
const page = window as { _qdnLang?: string };
const says = (language: unknown) => window.dispatchEvent(new MessageEvent('message', { data: { action: 'LANGUAGE_CHANGED', language } }));

afterEach(() => {
  at('');
  delete page._qdnLang;
  vi.restoreAllMocks();
});

describe('F43: the language Hub speaks', () => {
  it('comes from the address and is remembered for a reload without it', () => {
    at('?lang=de&theme=dark');
    expect(readLanguage()).toBe('de');
    expect(localStorage.getItem(LANGUAGE_KEY)).toBe('de');
    at('');
    // Core says "en" when nobody told it anything.
    page._qdnLang = 'en';
    expect(readLanguage()).toBe('de');
  });

  it('comes from Core when only that says it, and from the browser when nobody does', () => {
    vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['nl-BE', 'fi-FI', 'de']);
    expect(readLanguage()).toBe('fi');
    page._qdnLang = 'ru';
    expect(readLanguage()).toBe('ru');
  });

  it('is English for one there are no texts for, and for nonsense', () => {
    at('?lang=pt-BR');
    expect(readLanguage()).toBe('pt');
    at('?lang=sv');
    expect(readLanguage()).toBe('en');
    at('?lang=../../de');
    expect(readLanguage()).toBe('en');
    localStorage.setItem(LANGUAGE_KEY, 'constructor');
    at('');
    expect(readLanguage()).toBe('en');
  });

  it('only listens to Hub’s own message', () => {
    expect(languageFromMessage({ action: 'LANGUAGE_CHANGED', language: 'et' })).toBe('et');
    expect(languageFromMessage({ action: 'LANGUAGE_CHANGED', language: 7 })).toBe('');
    expect(languageFromMessage({ action: 'OTHER', language: 'et' })).toBe('');
    expect(languageFromMessage(null)).toBe('');
    expect(languageFromMessage('et')).toBe('');
  });

  it('shows from the start, changes when Hub says so, and that is newer than the address', async () => {
    at('?lang=it');
    await startLanguage();
    expect(t('myFiles')).toBe('I miei file');
    expect(document.documentElement).toHaveAttribute('lang', 'it');
    says('es');
    await vi.waitFor(() => expect(t('myFiles')).toBe('Mis archivos'));
    expect(readLanguage()).toBe('es');
    says('nothing we know');
    await vi.waitFor(() => expect(t('myFiles')).toBe('My files'));
  });

  it('turns the page round for Arabic, and back', async () => {
    await speak('ar');
    expect(document.documentElement).toHaveAttribute('dir', 'rtl');
    await speak('fr');
    expect(document.documentElement).toHaveAttribute('dir', 'ltr');
  });

  it('shows the last one asked for, however long each takes', async () => {
    await Promise.all([speak('zh'), speak('en'), speak('et')]);
    expect(t('myFiles')).toBe('Minu failid');
    await Promise.all([speak('zh'), speak('en')]);
    expect(t('myFiles')).toBe('My files');
  });

  it('stays with the one before when the texts can’t be loaded, and tries once more', async () => {
    vi.useFakeTimers();
    let tries = 0;
    vi.doMock('./pt', () => {
      tries += 1;
      throw new Error('gone');
    });
    await speak('de');
    const asked = speak('pt').then(
      () => 'shown',
      () => 'not shown',
    );
    await vi.advanceTimersByTimeAsync(2500);
    expect(await asked).toBe('not shown');
    expect(tries).toBe(2);
    expect(t('myFiles')).toBe('Meine Dateien');
    expect(document.documentElement).toHaveAttribute('lang', 'de');
    vi.doUnmock('./pt');
  });

  it('begins in English when they take too long', async () => {
    vi.useFakeTimers();
    let arrive = (): void => undefined;
    const later = new Promise<void>((done) => (arrive = done));
    vi.doMock('./ja', async (original) => {
      await later;
      return original();
    });
    at('?lang=ja');
    const begun = startLanguage();
    await vi.advanceTimersByTimeAsync(1600);
    await begun;
    expect(t('myFiles')).toBe('My files');
    vi.useRealTimers();
    arrive();
    await vi.waitFor(() => expect(t('myFiles')).toBe('マイファイル'));
    vi.doUnmock('./ja');
  });
});
