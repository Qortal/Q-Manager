import { reasonOf, wordsOf, type Reason } from '../source/source';
import { t, type TextKey } from '../text';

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
  list: 'reasonList',
  photo: 'reasonPhoto',
  closed: 'reasonClosed',
  notReplaced: 'reasonNotReplaced',
  notThere: 'reasonNotThere',
  stopped: 'reasonStopped',
  large: 'reasonLarge',
  noKey: 'reasonNoKey',
  late: 'reasonLate',
  noName: 'noName',
  unknown: 'reasonUnknown',
};

/** The sentence for one problem. Where nobody knows better, what Hub or the node said to it. */
export const sayWhy = (reason: Reason, said = ''): string => (reason === 'unknown' && said ? t('hubSays', { said }) : t(REASON_TEXT[reason]));
export const whyOf = (e: unknown): string => sayWhy(reasonOf(e), wordsOf(e));
