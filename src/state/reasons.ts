import type { Reason } from '../source/source';
import type { TextKey } from '../text';

/** One plain sentence for each reason. */
export const REASON_TEXT: Record<Reason, TextKey> = {
  node: 'reasonNode',
  declined: 'reasonDeclined',
  signIn: 'reasonSignIn',
  waiting: 'reasonWaiting',
  gone: 'reasonGone',
  locked: 'reasonLocked',
  blocked: 'reasonBlocked',
  several: 'reasonSeveral',
  unknown: 'reasonUnknown',
};
