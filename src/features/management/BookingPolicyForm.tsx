import { SettingsSection } from './SettingsSection';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Button, Field, Notice } from '../../components/ui';
import { appointmentsUrl, ownerRequest } from './ManualBooking';

export function BookingPolicyForm() {
  const path = `${appointmentsUrl}/policy`;
  const queryClient = useQueryClient();
  const policy = useQuery({
    queryKey: ['owner-booking-policy'],
    queryFn: async ({
      signal,
    }): Promise<{ cancellationHours: number; startIntervalMinutes?: number }> =>
      (await ownerRequest(path, { signal })).json(),
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(false);
  const [saved, setSaved] = useState(false);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const cancellationHours = Number(data.get('hours'));
    const startIntervalMinutes = Number(data.get('startInterval'));
    setError(false);
    setSaved(false);
    setSaving(true);
    try {
      await ownerRequest(path, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cancellationHours, startIntervalMinutes }),
      });
      await Promise.all([
        policy.refetch(),
        ...['owner-availability', 'online-booking-slots', 'reschedule-slots'].map((key) =>
          queryClient.invalidateQueries({ queryKey: [key] }),
        ),
      ]);
      setSaved(true);
    } catch {
      setError(true);
    } finally {
      setSaving(false);
    }
  }

  return (
    <SettingsSection title="Disponibilidad y cancelación">
      <p>
        El plazo guardado se aplica a las nuevas citas. Cada cita conserva el plazo con el que se
        reservó.
      </p>
      {policy.isPending && <p role="status">Cargando plazo…</p>}
      {policy.isError && <Notice error>No se pudo consultar el plazo de cancelación.</Notice>}
      {policy.data && (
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
              Se cuenta desde la apertura de cada tramo. Las citas guardadas mantienen su hora.
            </small>
          </Field>
          <Button type="submit" disabled={saving}>
            Guardar política de reservas
          </Button>
        </form>
      )}
      {error && <Notice error>No se pudo guardar la política de reservas.</Notice>}
      {saved && <Notice>Política de reservas guardada.</Notice>}
    </SettingsSection>
  );
}
