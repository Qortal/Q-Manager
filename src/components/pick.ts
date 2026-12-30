import { withType } from '../files/photos';
import { canAddTo, library } from '../state/library';
import { go, show, view } from '../state/view';

let input: HTMLInputElement | null = null;

/** The app's one file field, hidden in the frame. */
export const setPickInput = (el: HTMLInputElement | null): void => {
  input = el;
};

export function pickFiles(): void {
  if (!input) return;
  // The same file can be chosen again right after it was left out.
  input.value = '';
  input.click();
}

/** Files from the disk or dropped on the window go to the place that is open, or to one's own files where nothing can be added. */
export async function addFiles(chosen: readonly File[]): Promise<void> {
  if (!chosen.length) return;
  const files = await Promise.all(chosen.map(withType));
  const { place, dialog } = view.get();
  // Dropped onto the window that asks for a newer version.
  if (dialog?.is === 'replace') return show({ ...dialog, picked: files[0] });
  if (!canAddTo(library.get(), place)) go({ at: 'mine' });
  show({ is: 'add', files: dialog?.is === 'add' ? [...dialog.files, ...files] : files });
}
