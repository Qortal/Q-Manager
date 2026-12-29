import { words } from '../device/words';

/** What was read once on this device and needn't be said again. */
const seen = words('q-manager-2-seen');

export const wasSeen = (what: string): boolean => seen.all().includes(what);
export const remember = (what: string): void => seen.add(what);
