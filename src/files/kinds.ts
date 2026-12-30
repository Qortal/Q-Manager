import type { TextKey } from '../text';
import type { FileEntry, Kind } from './types';

const TYPES: Record<string, string> = {
  jpg: 'image/jpeg', jpeg: 'image/jpeg', jfif: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif', svg: 'image/svg+xml', bmp: 'image/bmp', heic: 'image/heic', heif: 'image/heif', hif: 'image/heif', tif: 'image/tiff', tiff: 'image/tiff', jxl: 'image/jxl',
  // Photos as cameras keep them for themselves.
  dng: 'image/x-adobe-dng', nef: 'image/x-nikon-nef', nrw: 'image/x-nikon-nrw', cr2: 'image/x-canon-cr2', cr3: 'image/x-canon-cr3', arw: 'image/x-sony-arw', orf: 'image/x-olympus-orf', rw2: 'image/x-panasonic-rw2', raf: 'image/x-fuji-raf', pef: 'image/x-pentax-pef', srw: 'image/x-samsung-srw',
  mp4: 'video/mp4', m4v: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime', '3gp': 'video/3gpp', mkv: 'video/x-matroska', avi: 'video/x-msvideo',
  mp3: 'audio/mpeg', m4a: 'audio/mp4', ogg: 'audio/ogg', opus: 'audio/ogg', wav: 'audio/wav', flac: 'audio/flac', aac: 'audio/aac',
  pdf: 'application/pdf', txt: 'text/plain', md: 'text/markdown', csv: 'text/csv', json: 'application/json', log: 'text/plain', html: 'text/html',
  doc: 'application/msword', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', odt: 'application/vnd.oasis.opendocument.text', rtf: 'application/rtf',
  xls: 'application/vnd.ms-excel', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', ods: 'application/vnd.oasis.opendocument.spreadsheet',
  ppt: 'application/vnd.ms-powerpoint', pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', odp: 'application/vnd.oasis.opendocument.presentation', epub: 'application/epub+zip',
  zip: 'application/zip', '7z': 'application/x-7z-compressed', rar: 'application/vnd.rar', gz: 'application/gzip', tar: 'application/x-tar',
};

/** `report.final.pdf` → `pdf`; '' for `README` and `.profile`. */
export function endingOf(name: string): string {
  const dot = name.lastIndexOf('.');
  return dot > 0 && dot < name.length - 1 ? name.slice(dot + 1).toLowerCase() : '';
}

/** The type a file says it has, or the one its ending stands for. */
export function typeOf(name: string, said = ''): string {
  return said && said !== 'application/octet-stream' ? said : (TYPES[endingOf(name)] ?? said);
}

const ENDINGS = new Map(Object.entries(TYPES).reverse().map(([ending, type]) => [type, ending]));

/** `Private file` → `Private file.jpg`: a file without a name still opens with the right program. */
export function withEnding(name: string, type: string): string {
  const ending = typeOf(name) ? '' : ENDINGS.get(type.split(';')[0]);
  return ending ? `${name}.${ending}` : name;
}

const DOCUMENT = /^text\/|pdf|msword|officedocument|opendocument|ms-excel|ms-powerpoint|rtf|epub|json/;

/** What a file most likely is when only its place on QDN is known. DOCUMENT says nothing: 0.2.7 put everything there. */
function kindOfService(service: string): Kind {
  if (/^(IMAGE|THUMBNAIL|QCHAT_IMAGE|GIF_REPOSITORY)/.test(service)) return 'picture';
  if (service.startsWith('VIDEO')) return 'video';
  return /^(AUDIO|VOICE|PODCAST|QCHAT_AUDIO|QCHAT_VOICE)/.test(service) ? 'sound' : 'other';
}

export function kindOf(file: Pick<FileEntry, 'name' | 'type' | 'service' | 'from'>): Kind {
  // An earlier Q-Manager also put plain files there.
  if (/^(WEBSITE|APP|GAME)$/.test(file.service) && file.from !== 'old') return 'page';
  const type = typeOf(file.name, file.type);
  if (!type) return kindOfService(file.service);
  if (type.startsWith('image/')) return 'picture';
  if (type.startsWith('video/')) return 'video';
  if (type.startsWith('audio/')) return 'sound';
  if (DOCUMENT.test(type)) return 'document';
  return 'other';
}

export const KINDS: readonly Kind[] = ['picture', 'video', 'sound', 'document', 'page', 'other'];

export const KIND_TEXT: Record<Kind, TextKey> = { picture: 'kindPicture', video: 'kindVideo', sound: 'kindSound', document: 'kindDocument', page: 'kindPage', other: 'kindOther' };
export const ONE_KIND_TEXT: Record<Kind, TextKey> = { picture: 'onePicture', video: 'oneVideo', sound: 'oneSound', document: 'oneDocument', page: 'onePage', other: 'oneOther' };
