import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, MessageCircle } from 'lucide-react';
import { Button, Notice } from '../../components/ui';

type Preference = { phone: string; optedIn: boolean; appointmentNotices?: boolean };
const path = '/api/auth/client/whatsapp-reminders';

export function ReminderPreference({ token }: { token: string }) {
  const client = useQueryClient();
  const key = ['whatsapp-reminder-preference', token];
  const preference = useQuery({
    queryKey: key,
    gcTime: 0,
    queryFn: async ({ signal }): Promise<Preference> => {
      const response = await fetch(path, { signal, headers: { Authorization: `Bearer ${token}` } });
      if (!response.ok) throw new Error();
      return response.json();
    },
  });
  const save = useMutation({
    mutationFn: async ({
      optedIn,
      appointmentNotices,
    }: Omit<Preference, 'phone'>): Promise<Preference> => {
      const response = await fetch(path, {
        method: 'PUT',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ optedIn, appointmentNotices }),
      });
      if (response.status === 400)
        throw new Error('Pide a la peluquería que revise el teléfono de tu cuenta.');
      if (!response.ok) throw new Error('No se pudieron guardar tus preferencias.');
      return response.json();
    },
    onSuccess: (value) => client.setQueryData(key, value),
  });
  const current = preference.data;

  return (
    <section className="panel profile-reminders" aria-labelledby="profile-whatsapp">
      <div className="profile-reminder-heading">
        <span className="profile-reminder-icon">
          <MessageCircle size={23} aria-hidden="true" />
        </span>
        <h2 id="profile-whatsapp">Avisos por WhatsApp</h2>
      </div>
      <p>Recibe un recordatorio de tus próximas citas en el teléfono de tu cuenta.</p>
      {current && (
        <p className="profile-reminder-status" data-enabled={current.optedIn}>
          <Bell size={15} aria-hidden="true" />
          {current.optedIn ? 'Avisos activados' : 'Avisos desactivados'}
        </p>
      )}
      {preference.isPending && <p role="status">Cargando preferencias…</p>}
      {preference.isError && (
        <>
          <Notice error>No se pudieron consultar tus preferencias.</Notice>
          <Button type="button" variant="outline" onClick={() => void preference.refetch()}>
            Reintentar
          </Button>
        </>
      )}
      {current &&
        (current.phone ? (
          <div className="form-stack">
            <p>
              {current.optedIn
                ? `Enviaremos tus avisos al +${current.phone}.`
                : `Al activar los avisos, aceptas recibir recordatorios por WhatsApp en el +${current.phone}.`}
            </p>
            <Button
              type="button"
              variant={current.optedIn ? 'outline' : 'default'}
              disabled={save.isPending}
              onClick={() => save.mutate({ optedIn: !current.optedIn })}
            >
              {current.optedIn ? 'Desactivar avisos' : 'Aceptar y activar avisos'}
            </Button>
            <p>
              Confirmaciones, cambios y cancelaciones por WhatsApp al +{current.phone}. Esta
              autorización es independiente de los recordatorios.
            </p>
            <Button
              type="button"
              disabled={save.isPending}
              variant="outline"
              onClick={() =>
                save.mutate({
                  optedIn: current.optedIn,
                  appointmentNotices: !current.appointmentNotices,
                })
              }
            >
              {current.appointmentNotices
                ? 'Desactivar avisos de cambios'
                : 'Aceptar avisos de cambios'}
            </Button>
          </div>
        ) : (
          <Notice>
            Pide a la peluquería que revise el teléfono de tu cuenta para activar los avisos.
          </Notice>
        ))}
      {save.isError && <Notice error>{save.error.message}</Notice>}
      {save.isSuccess && <Notice>Preferencias guardadas.</Notice>}
    </section>
  );
}
