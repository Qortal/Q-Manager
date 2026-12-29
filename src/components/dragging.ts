import { useState, type DragEvent, type PointerEvent } from 'react';
import { branchOf } from '../files/order';
import type { FileEntry, Folder } from '../files/types';
import { moveTo } from '../state/actions';
import { library, shelfOf } from '../state/library';
import { view } from '../state/view';
import { t } from '../text';

interface Held {
  files: readonly FileEntry[];
  folders: readonly Folder[];
}

/** What hangs on the mouse. A browser tells what it is only when it is dropped, and a folder has to know before. */
let held: Held | null = null;
/** Not a file, so nothing takes it for one that comes from outside, and the other way round. */
const OURS = 'application/x-q-manager';
/** Many laptops have a mouse and a touch screen. */
let finger = false;

/** Goes along with the mouse instead of a picture of the whole row. */
function label(text: string): HTMLElement {
  const { color, backgroundColor, fontFamily } = getComputedStyle(document.body);
  const box = document.createElement('div');
  box.textContent = text;
  Object.assign(box.style, { position: 'fixed', top: '-200px', left: '0', maxWidth: '280px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', padding: '8px 14px', border: '1px solid', borderRadius: '10px', fontFamily, fontSize: '14px', fontWeight: '600', color, backgroundColor });
  document.body.append(box);
  // The browser has made its picture of it by then.
  setTimeout(() => box.remove());
  return box;
}

/** For a row or tile that can be dragged with the mouse into another folder. */
export const dragged = (what: () => Held) => ({
  draggable: true,
  onPointerDown: (e: PointerEvent<HTMLElement>) => {
    finger = e.pointerType === 'touch';
  },
  onDragStart: (e: DragEvent<HTMLElement>) => {
    if (finger) return e.preventDefault();
    const all = what();
    const n = all.files.length + all.folders.length;
    held = all;
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData(OURS, String(n));
    e.dataTransfer.setDragImage(label(n === 1 ? (all.files[0] ?? all.folders[0]).name : t('items', { n })), -14, -6);
  },
  onDragEnd: () => {
    held = null;
  },
});

/** A folder doesn't take what lies in it already, nor itself or one it lies in. */
function takes(to: string | null, { dataTransfer }: DragEvent): boolean {
  // Nobody hears of the end of a drag whose row was scrolled away, so `held` can be from the last one.
  if (!held || !dataTransfer.types.includes(OURS)) return false;
  const all = shelfOf(library.get(), view.get().place).list?.folders ?? [];
  if (to && held.folders.some((f) => branchOf(all, f.id).has(to))) return false;
  return held.files.some((f) => f.folder !== to) || held.folders.some((f) => f.parent !== to);
}

/** For a folder, or a step of the path at the top: what is dropped on it goes there. Everything else takes nothing (F48). */
export function useDrop(to: string | null) {
  const [over, setOver] = useState(false);
  const onOver = (e: DragEvent<HTMLElement>) => {
    if (!takes(to, e)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    setOver(true);
  };
  return {
    over,
    target: {
      onDragEnter: onOver,
      onDragOver: onOver,
      onDragLeave: (e: DragEvent<HTMLElement>) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false);
      },
      onDrop: (e: DragEvent<HTMLElement>) => {
        setOver(false);
        if (!held || !takes(to, e)) return;
        e.preventDefault();
        moveTo(view.get().place, held.files, held.folders, to);
        held = null;
      },
    },
  };
}

export const OVER = { outline: '2px solid', outlineColor: 'primary.main', outlineOffset: '-2px', bgcolor: 'action.selected' } as const;
