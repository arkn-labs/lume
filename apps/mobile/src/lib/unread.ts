import { usePathname } from 'expo-router';
import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { apiJson } from './api';

/**
 * How many notifications are unread, for the bell's dot. It is read again whenever the person moves to
 * another screen and when the app returns to the front, so reading or archiving one clears the dot.
 */
export function useUnreadNotifications() {
  const pathname = usePathname();
  const [unread, setUnread] = useState(0);
  const [returned, setReturned] = useState(0);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', state => { if (state === 'active') setReturned(count => count + 1); });
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    let live = true;
    apiJson<{ unread: number }>('/api/notifications/count')
      .then(body => { if (live) setUnread(body.unread); })
      .catch(() => { /* The dot keeps its last value; the list shows the error. */ });
    return () => { live = false; };
  }, [pathname, returned]);

  return unread;
}
