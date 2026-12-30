/** Each page is an element, so a PDF shows at most this many. */
export const PDF_MAX_PAGES = 2000;
/** The most pixels a picture of somebody else is drawn with. */
export const IMAGE_MAX_PIXELS = 50_000_000;
/** Up to this a file is loaded only to find out what it is. */
export const GUESS_MAX_BYTES = 50 * 1024 * 1024;
/** The most text that is shown at once. */
export const TEXT_MAX_BYTES = 1024 * 1024;
/** A page of Markdown with more parts than this is shown as plain text: drawing it would stop the app. */
export const PAGE_MAX_PARTS = 20_000;
