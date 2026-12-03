import { SettingsSection } from './SettingsSection';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef, useState, type FormEvent } from 'react';
import { Pencil, SlidersHorizontal } from 'lucide-react';
import { Button, Field, Modal, Notice } from '../../components/ui';
import { appointmentsUrl, ownerRequest } from './ManualBooking';

type BookingPolicy = {
  cancellationHours: number;
  startIntervalMinutes?: number;
  morningLastStart?: string | null;
  afternoonLastStart?: string | null;
};

export function BookingPolicyForm() {
  const path = `${appointmentsUrl}/policy`;
  const queryClient = useQueryClient();
  const policy = useQuery({
    queryKey: ['owner-booking-policy'],
    queryFn: async ({ signal }): Promise<BookingPolicy> =>
      (await ownerRequest(path, { signal })).json(),
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(false);
  const [saved, setSaved] = useState(false);
  const [editing, setEditing] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const cancellationHours = Number(data.get('hours'));
    const startIntervalMinutes = Number(data.get('startInterval'));
    const morningLastStart = String(data.get('morningLastStart'));
    const afternoonLastStart = String(data.get('afternoonLastStart'));
    setError(false);
    setSaved(false);
    setSaving(true);
    try {
      await ownerRequest(path, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          cancellationHours,
          startIntervalMinutes,
          morningLastStart,
          afternoonLastStart,
        }),
      });
      await Promise.all([
        policy.refetch(),
        ...['owner-availability', 'online-booking-slots', 'reschedule-slots'].map((key) =>
          queryClient.invalidateQueries({ queryKey: [key] }),
        ),
      ]);
      setEditing(false);
      setSaved(true);
    } catch {
      setError(true);
    } finally {
      setSaving(false);
    }
  }

  return (
    <SettingsSection
      title="Reglas de reserva"
      icon={<SlidersHorizontal size={20} aria-hidden="true" />}
    >
      {policy.isPending && <p role="status">Cargando plazo…</p>}
      {policy.isError && <Notice error>No se pudo consultar el plazo de cancelación.</Notice>}
      {policy.data && (
        <>
          <dl className="schedule-overview-rules">
            <div>
              <dt>Plazo de cancelación</dt>
              <dd>{policy.data.cancellationHours} h antes</dd>
            </div>
            <div>
              <dt>Inicios online</dt>
              <dd>A las :00 y :30</dd>
            </div>
            <div>
              <dt>Intervalo en gestión</dt>
              <dd>{policy.data.startIntervalMinutes ?? 15} min</dd>
            </div>
            <div>
              <dt>Último inicio en gestión</dt>
              <dd>
                {policy.data.morningLastStart || policy.data.afternoonLastStart
                  ? [policy.data.morningLastStart, policy.data.afternoonLastStart]
                      .filter(Boolean)
                      .join(' / ')
                  : 'Sin límite adicional'}
              </dd>
            </div>
          </dl>
          <div>
            <Button
              type="button"
              variant="outline"
              onClick={(event) => {
                trigger.current = event.currentTarget;
                setError(false);
                setSaved(false);
                setEditing(true);
              }}
            >
              <Pencil size={16} aria-hidden="true" /> Editar reglas de reserva
            </Button>
          </div>
        </>
      )}
      {saved && <Notice>Política de reservas guardada.</Notice>}
      <Modal
        open={editing}
        onOpenChange={(open) => {
          if (!open && !saving) setEditing(false);
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          trigger.current?.focus({ preventScroll: true });
        }}
        placement="responsive-editor"
        title="Editar reglas de reserva"
        description="El plazo guardado se aplica a las nuevas citas. Cada cita conserva su plazo original."
      >
        {editing && policy.data && (
          <form className="form-stack" onSubmit={save}>
            <Field label="Plazo de cancelación (horas)" htmlFor="live-cancellation-hours">
              <input
                id="live-cancellation-hours"
                name="hours"
                type="number"
                min={0}
                max={168}
                required
                key={policy.data.cancellationHours}
                defaultValue={policy.data.cancellationHours}
              />
            </Field>
            <p>
              Las reservas online empiezan en punto o y media y pueden terminar justo al cierre.
            </p>
            <Field label="Intervalo entre horas de inicio (minutos)" htmlFor="start-interval">
              <input
                id="start-interval"
                name="startInterval"
                type="number"
                min={5}
                max={60}
                required
                key={policy.data.startIntervalMinutes}
                defaultValue={policy.data.startIntervalMinutes ?? 15}
              />
              <small>
                En las citas gestionadas desde el panel, se cuenta desde la apertura de cada tramo.
              </small>
            </Field>
            <fieldset className="form-stack">
              <legend>Hora de la última cita</legend>
              <p>
                Limita la hora de inicio de las citas gestionadas desde el panel. Deja un campo
                vacío para quitar su límite.
              </p>
              <Field
                label="Última cita de la mañana"
                htmlFor="morning-last-start"
                hint="Para citas que empiezan antes de las 15:00."
              >
                <input
                  id="morning-last-start"
                  name="morningLastStart"
                  type="time"
                  max="14:59"
                  key={policy.data.morningLastStart}
                  defaultValue={policy.data.morningLastStart ?? ''}
                />
              </Field>
              <Field
                label="Última cita de la tarde"
                htmlFor="afternoon-last-start"
                hint="Para citas que empiezan a partir de las 15:00."
              >
                <input
                  id="afternoon-last-start"
                  name="afternoonLastStart"
                  type="time"
                  min="15:00"
                  key={policy.data.afternoonLastStart}
                  defaultValue={policy.data.afternoonLastStart ?? ''}
                />
              </Field>
            </fieldset>
            {error && <Notice error>No se pudo guardar la política de reservas.</Notice>}
            <Button type="submit" disabled={saving}>
              Guardar política de reservas
            </Button>
          </form>
        )}
      </Modal>
    </SettingsSection>
  );
}
