import { SettingsSection } from './SettingsSection';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef, useState, type FormEvent } from 'react';
import { Pencil, SlidersHorizontal } from 'lucide-react';
import { Button, Field, Modal, Notice } from '../../components/ui';
import { appointmentsUrl, ownerRequest } from './ManualBooking';

type BookingPolicy = {
  cancellationHours: number;
  startIntervalMinutes?: number;
  preparationMinutes: number;
  minimumHours: number;
  maximumDays: number;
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
    const preparationMinutes = Number(data.get('preparationMinutes'));
    const minimumHours = Number(data.get('minimumHours'));
    const maximumDays = Number(data.get('maximumDays'));
    if (minimumHours >= maximumDays * 24) {
      setError(true);
      return;
    }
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
          preparationMinutes,
          minimumHours,
          maximumDays,
        }),
      });
      await Promise.all([
        policy.refetch(),
        ...['owner-agenda', 'owner-availability', 'online-booking-slots', 'reschedule-slots'].map(
          (key) => queryClient.invalidateQueries({ queryKey: [key] }),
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
              <dt>Inicios en web y gestión</dt>
              <dd>Cada {policy.data.startIntervalMinutes ?? 15} min</dd>
            </div>
            <div>
              <dt>Preparación entre citas</dt>
              <dd>{policy.data.preparationMinutes ?? 0} min</dd>
            </div>
            <div>
              <dt>Antelación</dt>
              <dd>
                Desde {policy.data.minimumHours ?? 2} h hasta {policy.data.maximumDays ?? 60} días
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
              La última hora depende de la duración completa. Si cerramos a las 14:00, a las 12:30
              cabe un servicio de 90 minutos, pero uno de dos horas ya no cabe.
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
                Desde la apertura de cada turno. Con 15 minutos y apertura a las 9:00 se ofrecen
                9:00, 9:15, 9:30… en la web y en gestión.
              </small>
            </Field>
            <Field label="Preparación entre citas (minutos)" htmlFor="preparationMinutes">
              <input
                id="preparationMinutes"
                name="preparationMinutes"
                type="number"
                min={0}
                max={240}
                required
                defaultValue={policy.data.preparationMinutes ?? 0}
              />
              <small>
                Si terminas a las 10:20 y necesitas 5 minutos, podrás empezar a las 10:25.
              </small>
            </Field>
            <Field label="Antelación mínima (horas)" htmlFor="minimumHours">
              <input
                id="minimumHours"
                name="minimumHours"
                type="number"
                min={0}
                max={720}
                required
                defaultValue={policy.data.minimumHours ?? 2}
              />
              <small>Con 2 horas, a las 9:00 puedes reservar desde las 11:00 de hoy.</small>
            </Field>
            <Field label="Antelación máxima (días)" htmlFor="maximumDays">
              <input
                id="maximumDays"
                name="maximumDays"
                type="number"
                min={1}
                max={365}
                required
                defaultValue={policy.data.maximumDays ?? 60}
              />
              <small>Con 60 días puedes reservar hasta dentro de 60 días a esta misma hora.</small>
            </Field>
            {error && (
              <Notice error>
                No se pudo guardar. Comprueba que la antelación mínima sea menor que la máxima.
              </Notice>
            )}
            <Button type="submit" disabled={saving}>
              Guardar política de reservas
            </Button>
          </form>
        )}
      </Modal>
    </SettingsSection>
  );
}
