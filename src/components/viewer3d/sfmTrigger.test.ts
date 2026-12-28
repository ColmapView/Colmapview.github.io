import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  clearPendingSfmTrigger,
  registerSfmTrigger,
  requestOpenAndStartSfm,
} from './sfmTrigger';
import {
  clearPendingTrainingTrigger,
  requestOpenAndStartTraining,
  subscribeOpenAndStartTraining,
} from './shared/trainingTrigger';

afterEach(() => {
  registerSfmTrigger(null);
  clearPendingSfmTrigger();
  clearPendingTrainingTrigger();
});

describe('sfmTrigger', () => {
  it('supports zero-arg and chainTraining options immediately when registered', () => {
    const handler = vi.fn();
    registerSfmTrigger(handler);

    requestOpenAndStartSfm();
    requestOpenAndStartSfm({ chainTraining: true });

    expect(handler).toHaveBeenCalledTimes(2);
    expect(handler).toHaveBeenNthCalledWith(1, undefined);
    expect(handler).toHaveBeenNthCalledWith(2, { chainTraining: true });
  });

  it('queues a pending request when called before registration and flushes once', () => {
    requestOpenAndStartSfm({ chainTraining: true });
    const handler = vi.fn();
    registerSfmTrigger(handler);

    expect(handler).toHaveBeenCalledTimes(1);
    expect(handler).toHaveBeenCalledWith({ chainTraining: true });

    const second = vi.fn();
    registerSfmTrigger(second);
    expect(second).not.toHaveBeenCalled();
  });
});

describe('trainingTrigger', () => {
  it('notifies active subscribers immediately', () => {
    const cb = vi.fn();
    const unsub = subscribeOpenAndStartTraining(cb);

    requestOpenAndStartTraining();
    expect(cb).toHaveBeenCalledTimes(1);

    unsub();
    requestOpenAndStartTraining();
    expect(cb).toHaveBeenCalledTimes(1);
  });

  it('queues a pending request if no subscriber is mounted yet and flushes once on mount', () => {
    requestOpenAndStartTraining();

    const first = vi.fn();
    const unsub1 = subscribeOpenAndStartTraining(first);
    expect(first).toHaveBeenCalledTimes(1);

    const second = vi.fn();
    const unsub2 = subscribeOpenAndStartTraining(second);
    expect(second).not.toHaveBeenCalled();

    unsub1();
    unsub2();
  });
});
