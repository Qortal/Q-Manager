import { cleanPhoto, NotCleaned } from '../files/photos';
import { Problem, type ToPublish } from './source';

/** The file as it goes out. A photo that can't be cleaned doesn't go at all. */
export async function contentToSend({ file, clean }: Omit<ToPublish, 'entry'>): Promise<Blob> {
  if (!clean) return file;
  try {
    return await cleanPhoto(file);
  } catch (e) {
    throw e instanceof NotCleaned ? new Problem('photo') : e;
  }
}
