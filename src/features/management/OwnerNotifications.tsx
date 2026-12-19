import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Bell } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { Modal, Notice } from '../../components/ui';
import { ownerRequest, ownerToken } from './OwnerAccess';

type Entry = {
  id: string;
  label: string;
  detail: string;
  date: string;
  appointment: string | null;
  day: string;
  client: string | null;
  seen: boolean;
};
const url = '/api/management/notifications';
const stamp = new Intl.DateTimeFormat('es-ES', { dateStyle: 'medium', timeStyle: 'short' });

/** Las solicitudes siguen visibles hasta que se resuelvan en agenda o ficha. */
export function OwnerNotifications() {
  const [open, setOpen] = useState(false);
  const [failed, setFailed] = useState(false);
  const inbox = useQuery({
    queryKey: ['owner-notifications', ownerToken()],
    gcTime: 0,
    refetchInterval: 30000,
    refetchOnWindowFocus: 'always',
    retry: false,
    queryFn: async ({ signal }): Promise<{ pending: Entry[]; activity: Entry[] }> =>
      (await ownerRequest(url, { signal })).json(),
  });
  const count = inbox.data?.pending.length ?? 0;
  function row(entry: Entry, activity = false) {
    const to = entry.client
      ? '/gestion/clientes?cliente=' + encodeURIComponent(entry.client)
      : '/gestion?' + new URLSearchParams({ cita: entry.appointment ?? '', dia: entry.day });
    return (
      <Link
        key={entry.id}
        className="owner-event"
        to={to}
        onClick={() => {
          setOpen(false);
          if (activity && !entry.seen)
            void ownerRequest(url + '/' + entry.id + '/read', { method: 'PUT' })
              .then(() => inbox.refetch())
              .catch(() => setFailed(true));
        }}
      >
        <strong>
          {entry.label}
          {activity && !entry.seen ? ' · Nuevo' : ''}
        </strong>
        <span>{entry.detail}</span>
        <small>{stamp.format(new Date(entry.date))}</small>
      </Link>
    );
  }
  return (
    <>
      <button
        type="button"
        className="owner-bell"
        aria-label={'Notificaciones, ' + count + ' pendientes'}
        title="Notificaciones"
        onClick={() => {
          setOpen(true);
          void inbox.refetch();
        }}
      >
        <Bell size={20} />
        {count > 0 && <b>{count}</b>}
        {inbox.isError
          ? '!'
          : inbox.data?.activity.some((e) => !e.seen) && (
              <span className="owner-unread" aria-label="Actividad nueva" />
            )}
      </button>
      <Modal open={open} onOpenChange={setOpen} title="Notificaciones" placement="right">
        {inbox.isPending && <p>Cargando avisos…</p>}
        {inbox.isError && <Notice error>No se han podido actualizar los avisos.</Notice>}
        {failed && <Notice error>No se pudo marcar el aviso como leído.</Notice>}
        {inbox.data && (
          <>
            <h3>Pendientes</h3>
            {count ? inbox.data.pending.map((e) => row(e)) : <p>Sin pendientes</p>}
            <h3>Actividad</h3>
            {inbox.data.activity.length ? (
              inbox.data.activity.map((e) => row(e, true))
            ) : (
              <p>Sin actividad reciente</p>
            )}
          </>
        )}
      </Modal>
    </>
  );
}
