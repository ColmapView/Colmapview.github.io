import { useNotificationStore, type NotificationState } from '../stores/notificationStore';

export const notifyUser: NotificationState['addNotification'] = (type, message, duration) =>
  useNotificationStore.getState().addNotification(type, message, duration);

export function useAddNotification(): NotificationState['addNotification'] {
  return useNotificationStore((s) => s.addNotification);
}
