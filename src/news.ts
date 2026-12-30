import type { TextKey } from './text';

/**
 * Every version and what it brought, newest first; its text has a line for each point. The first one
 * is the version that is running. news.test.ts holds all of it against package.json and CHANGELOG.md.
 */
export const VERSIONS = [
  { version: '1.0.3', day: '2026-12-30', text: 'newIn103' },
  { version: '1.0.2', day: '2026-12-30', text: 'newIn102' },
  { version: '1.0.1', day: '2026-12-30', text: 'newIn101' },
  { version: '1.0.0', day: '2026-12-30', text: 'newIn100' },
] as const satisfies readonly { version: string; day: string; text: TextKey }[];

export const VERSION = VERSIONS[0].version;
