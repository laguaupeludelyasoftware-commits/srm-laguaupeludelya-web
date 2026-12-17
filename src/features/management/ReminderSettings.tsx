import { SettingsSection } from './SettingsSection';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef, useState, type FormEvent } from 'react';
import { Bell, Pencil } from 'lucide-react';
import { Button, Field, Modal, Notice } from '../../components/ui';
import { ownerRequest } from './ManualBooking';

const path = '/api/management/whatsapp-reminders';
const key = ['owner-whatsapp-reminders'];
type Policy = { emailEnabled?: boolean; enabled: boolean; leadHours: number };
type Settings = Policy & {
  providerEnabled: boolean;
  attempts: {
    appointmentId: string;
    startsAt: string;
    status: string;
    httpStatus: number | null;
  }[];
};
const labels: Record<string, string> = {
  PROCESSING: 'Intento iniciado',
  ACCEPTED: 'Aceptado por WhatsApp',
  REJECTED: 'Rechazado por WhatsApp',
  UNKNOWN: 'Resultado sin confirmar',
  SKIPPED: 'Omitido por cambio en la cita o el contacto',
};

export function ReminderSettings() {
  const client = useQueryClient();
  const [editing, setEditing] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const settings = useQuery({
    queryKey: key,
    gcTime: 0,
    queryFn: async ({ signal }): Promise<Settings> => (await ownerRequest(path, { signal })).json(),
  });
  const save = useMutation({
    mutationFn: async (policy: Policy): Promise<Settings> =>
      (
        await ownerRequest(path, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(policy),
        })
      ).json(),
    onSuccess: (value) => {
      client.setQueryData(key, value);
      setEditing(false);
    },
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    save.mutate({
      enabled: settings.data?.providerEnabled ? data.has('enabled') : false,
      emailEnabled: data.has('emailEnabled'),
      leadHours: Number(data.get('hours')),
    });
  }

  const policy = settings.data;
  const active = Boolean(policy?.providerEnabled && policy.enabled);
  const status = !policy?.providerEnabled
    ? 'Pendiente de configurar'
    : active
      ? 'Activos'
      : 'Desactivados';

  return (
    <SettingsSection
      title="Recordatorios automáticos por WhatsApp"
      icon={<Bell size={20} aria-hidden="true" />}
    >
      {settings.isPending && <p role="status">Cargando configuración…</p>}
      {settings.isError && <Notice error>No se pudo consultar la configuración.</Notice>}
      {policy && (
        <>
          <div
            className="reminder-overview"
            data-active={active || undefined}
            aria-label="Estado de los recordatorios"
          >
            <strong>{status}</strong>
            <p>
              {policy.providerEnabled
                ? `Antelación configurada: ${policy.leadHours} h antes de la cita.`
                : 'El envío requiere configurar el emisor en WhatsApp Business.'}
            </p>
          </div>
          <div>
            <Button
              type="button"
              variant="outline"
              onClick={(event) => {
                trigger.current = event.currentTarget;
                save.reset();
                setEditing(true);
              }}
            >
              <Pencil size={16} aria-hidden="true" /> Editar recordatorios
            </Button>
          </div>
          <div className="reminder-history">
            <h3>Últimos intentos</h3>
            {policy.attempts.length === 0 ? (
              <p className="muted">Todavía no hay intentos de envío.</p>
            ) : (
              <ul>
                {policy.attempts.map((attempt) => (
                  <li key={`${attempt.appointmentId}-${attempt.startsAt}`}>
                    <time dateTime={attempt.startsAt}>
                      {attempt.startsAt.slice(0, 10).split('-').reverse().join('/')} ·{' '}
                      {attempt.startsAt.slice(11, 16)}
                    </time>
                    <span>
                      {labels[attempt.status] ?? attempt.status}
                      {attempt.httpStatus && attempt.httpStatus >= 400
                        ? ` (${attempt.httpStatus})`
                        : ''}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </>
      )}
      {save.isSuccess && <Notice>Configuración guardada.</Notice>}
      <Modal
        open={editing}
        onOpenChange={(open) => {
          if (!open && !save.isPending) setEditing(false);
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          trigger.current?.focus({ preventScroll: true });
        }}
        placement="responsive-editor"
        title="Editar recordatorios"
        description="Ajusta con cuánta antelación se avisa de una cita."
      >
        {editing && policy && (
          <form className="form-stack" onSubmit={submit}>
            {!policy.providerEnabled && (
              <Notice>El envío está pendiente de configurar en WhatsApp Business.</Notice>
            )}
            <Field label="Horas de antelación" htmlFor="reminder-hours">
              <input
                id="reminder-hours"
                name="hours"
                type="number"
                min={1}
                max={168}
                step={1}
                required
                defaultValue={policy.leadHours}
              />
            </Field>
            <label className="checkbox-line">
              <input
                name="enabled"
                type="checkbox"
                disabled={!policy.providerEnabled}
                defaultChecked={active}
              />
              Activar recordatorios automáticos
            </label>
            <label className="checkbox-line">
              <input type="checkbox" name="emailEnabled" defaultChecked={policy.emailEnabled} />
              Enviar también un recordatorio por correo
            </label>
            {save.isError && <Notice error>No se pudo guardar la configuración.</Notice>}
            <Button type="submit" disabled={save.isPending}>
              Guardar recordatorios
            </Button>
          </form>
        )}
      </Modal>
    </SettingsSection>
  );
}
