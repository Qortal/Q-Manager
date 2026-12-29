/** On a phone the app runs in Qortal GO, which never calls itself Hub. Hub is the one with Electron in it. */
export const inGo = (): boolean => typeof navigator !== 'undefined' && /Android|iPhone|iPad/.test(navigator.userAgent) && !/Electron/.test(navigator.userAgent);
