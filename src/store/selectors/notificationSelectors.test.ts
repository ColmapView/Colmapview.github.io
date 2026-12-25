import { renderHook, act } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { useNotificationStore } from '../stores/notificationStore';
import { notifyUser, useAddNotification } from './notificationSelectors';

beforeEach(() => {
  useNotificationStore.getState().clearAll();
});

describe('notificationSelectors', () => {
  it('notifyUser adds a notification imperatively', () => {
    const id = notifyUser('warning', 'Test warning', 4000);
    expect(typeof id).toBe('string');
    expect(useNotificationStore.getState().notifications).toMatchObject([
      { id, type: 'warning', message: 'Test warning' },
    ]);
  });

  it('useAddNotification returns the store action', () => {
    const { result } = renderHook(useAddNotification);
    act(() => {
      result.current('info', 'Hello');
    });
    expect(useNotificationStore.getState().notifications).toMatchObject([
      { type: 'info', message: 'Hello' },
    ]);
  });
});
