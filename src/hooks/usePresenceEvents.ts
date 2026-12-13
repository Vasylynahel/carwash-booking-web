import { useEffect } from 'react';
import { socket } from '@/services/socket';
import { useAuthStore } from '@/stores/authStore';
import { useOnlineStore } from '@/stores/onlineStore';
import { useSocketEvent } from './useSocketEvent';

interface PresenceUpdate {
  id: number | null;
  data: { user_id: number; role: string; online: boolean };
}

interface PresenceListAck {
  ok: boolean;
  users?: { user_id: number }[];
}

// Онлайн-статус бачить лише адміністратор: початковий список сервер віддає у відповідь
// на запит presence:list (з підтвердженням), а зміни приходять подією presence:update.
// Викликається один раз (у DashboardLayout).
export function usePresenceEvents() {
  const isAdmin = useAuthStore((s) => s.user?.role === 'admin');
  const { setAll, setOnline, setOffline } = useOnlineStore.getState();

  useEffect(() => {
    if (!isAdmin) return;
    const load = () =>
      socket.emit('presence:list', {}, (res: PresenceListAck) => {
        if (res.ok && res.users) setAll(res.users.map((u) => u.user_id));
      });
    socket.on('connect', load);
    if (socket.connected) load();
    return () => {
      socket.off('connect', load);
    };
  }, [isAdmin, setAll]);

  useSocketEvent<PresenceUpdate>('presence:update', ({ data }) =>
    data.online ? setOnline(data.user_id) : setOffline(data.user_id)
  );
}
