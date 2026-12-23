import { describe, expect, it, vi } from 'vitest';
import {
  getOpenModalCount,
  registerOpenModal,
  subscribeOpenModalCount,
} from './modalDialog';

describe('modalDialog', () => {
  it('tracks a refcounted open modal count with idempotent cleanup and notifies subscribers', () => {
    const listener = vi.fn();
    const unsubscribe = subscribeOpenModalCount(listener);

    expect(getOpenModalCount()).toBe(0);

    const closeFirst = registerOpenModal();
    expect(getOpenModalCount()).toBe(1);

    const closeSecond = registerOpenModal();
    expect(getOpenModalCount()).toBe(2);

    closeFirst();
    closeFirst(); // idempotent
    expect(getOpenModalCount()).toBe(1);

    closeSecond();
    expect(getOpenModalCount()).toBe(0);
    expect(listener).toHaveBeenCalledTimes(4);

    unsubscribe();
    const closeThird = registerOpenModal();
    expect(listener).toHaveBeenCalledTimes(4);
    closeThird();
    expect(getOpenModalCount()).toBe(0);
  });
});
