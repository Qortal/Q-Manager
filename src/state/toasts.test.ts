import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearToasts, currentToasts, dismissSeen, toast } from './toasts';

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  clearToasts();
  vi.useRealTimers();
});

describe('the next tap', () => {
  it('takes good news away once it could be read, but never a fault or something to do', () => {
    toast('2 files are deleted', { kind: 'success' });
    toast('The node did not answer', { kind: 'error' });
    toast('Moved', { action: { label: 'Undo', run: () => undefined } });
    dismissSeen();
    expect(currentToasts()).toHaveLength(3);
    vi.advanceTimersByTime(1000);
    dismissSeen();
    expect(currentToasts().map((t) => t.message)).toEqual(['The node did not answer', 'Moved']);
  });
});
