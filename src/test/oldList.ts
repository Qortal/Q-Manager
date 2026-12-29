import { ME } from './qdn';

/** Lists as 0.2.7 writes them, with made-up files. */
export const folder = (name: string, ...children: unknown[]) => ({ type: 'folder', name, children });
export const oldFile = (name: string, more: Record<string, unknown> = {}) => ({
  type: 'file',
  name,
  displayName: name,
  mimeType: 'text/plain',
  sizeInBytes: 420,
  qortalName: 'Mara Lind',
  identifier: `pub-q-manager-${name.replace(/\.\w+$/, '').toLowerCase().slice(0, 20)}`,
  service: 'DOCUMENT',
  ...more,
});
export const oldPrivate = (name: string, id: string, more: Record<string, unknown> = {}) => oldFile(name, { service: 'DOCUMENT_PRIVATE', identifier: id, encryptionType: 'private', ...more });

interface Trees {
  public?: unknown[];
  private?: unknown[];
  group?: Record<string, unknown[]>;
}

/** What lies in its database, in the second copy and in the backup. */
export const oldList = ({ public: open = [folder('Root')], private: sealed = [folder('Root')], group = {} }: Trees, updatedAt = Date.UTC(2026, 10, 3), index: Record<string, unknown> = {}) => ({
  address: ME,
  version: 2,
  updatedAt,
  data: { public: open, private: sealed, group },
  privateResourceIndex: { version: 1, updatedAt, entries: index },
});
