import { SettingsSection } from './SettingsSection';
import { useQueryClient } from '@tanstack/react-query';
import { useRef, useState, type FormEvent } from 'react';
import { CalendarDays, Pencil, Plus, X } from 'lucide-react';
import { Button, Field, Modal, Notice } from '../../components/ui';
import { businessDays, usePublicBusiness, type BusinessInterval } from '../../data/public-business';
import { ownerToken } from './OwnerAccess';

type EditableInterval = BusinessInterval & { key: string };

export function BusinessHoursForm() {
  const business = usePublicBusiness();
  return (
    <SettingsSection title="Horario semanal" icon={<CalendarDays size={20} aria-hidden="true" />}>
      {business.isPending && <p role="status">Cargando el horario…</p>}
      {business.isError && <Notice error>No se pudo consultar el horario.</Notice>}
      {business.data && <ScheduleEditor hours={business.data.hours ?? []} />}
    </SettingsSection>
  );
}

function ScheduleEditor({ hours }: { hours: BusinessInterval[] }) {
  const queryClient = useQueryClient();
  const [day, setDay] = useState<number>();
  const [rows, setIntervals] = useState<EditableInterval[]>([]);
  const trigger = useRef<HTMLButtonElement>(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const label = day ? businessDays[day - 1] : '';

  function edit(nextDay: number, button: HTMLButtonElement) {
    trigger.current = button;
    setIntervals(
      hours
        .filter((interval) => interval.day === nextDay)
        .map((interval, index) => ({
          ...interval,
          key: `saved-${index}`,
        })),
    );
    setError('');
    setMessage('');
    setDay(nextDay);
  }

  function change(key: string, field: 'start' | 'end', value: string) {
    setIntervals((rows) => rows.map((row) => (row.key === key ? { ...row, [field]: value } : row)));
    setMessage('');
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage('');
    setError('');
    setSaving(true);
    try {
      const response = await fetch('/api/management/hours', {
        method: 'PUT',
        headers: { Authorization: `Bearer ${ownerToken()}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(
          [...hours.filter((interval) => interval.day !== day), ...rows]
            .map(({ day, start, end }) => ({ day, start, end }))
            .sort((a, b) => a.day - b.day || a.start.localeCompare(b.start)),
        ),
      });
      if (response.status === 409) {
        setError(
          'Hay citas o solicitudes fuera del nuevo horario. Revisa la agenda o conserva el turno con una excepción de fecha.',
        );
        return;
      }
      if (response.status === 400) {
        setError(
          'Revisa que cada cierre sea posterior a su apertura y que los tramos del día no se solapen.',
        );
        return;
      }
      if (response.status === 401 || response.status === 403) {
        setError('Vuelve a iniciar sesión para publicar el horario.');
        return;
      }
      if (!response.ok) throw new Error();
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['public-business'] }),
        queryClient.invalidateQueries({ queryKey: ['owner-schedule-exceptions'] }),
        queryClient.invalidateQueries({ queryKey: ['owner-agenda'] }),
        queryClient.invalidateQueries({ queryKey: ['owner-availability'] }),
        queryClient.invalidateQueries({ queryKey: ['online-booking-slots'] }),
        queryClient.invalidateQueries({ queryKey: ['reschedule-slots'] }),
      ]);
      setDay(undefined);
      setMessage('Horario actualizado en la web.');
    } catch {
      setError('No se pudo guardar el horario.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <ul className="schedule-overview-list" aria-label="Horario de la semana">
        {businessDays.map((label, index) => {
          const nextDay = index + 1;
          const intervals = hours.filter((interval) => interval.day === nextDay);
          return (
            <li key={label} className="schedule-overview-row">
              <div>
                <strong>{label}</strong>
                {intervals.length ? (
                  <div className="schedule-overview-times">
                    {intervals.map(({ start, end }) => (
                      <span key={start}>
                        {start}–{end}
                      </span>
                    ))}
                  </div>
                ) : (
                  <span className="muted">Cerrado</span>
                )}
              </div>
              <Button
                type="button"
                variant="outline"
                aria-label={`Editar horario de ${label}`}
                onClick={(event) => edit(nextDay, event.currentTarget)}
              >
                <Pencil size={16} aria-hidden="true" /> Editar
              </Button>
            </li>
          );
        })}
      </ul>
      {message && <Notice>{message}</Notice>}
      <Modal
        open={day !== undefined}
        onOpenChange={(open) => {
          if (!open && !saving) setDay(undefined);
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          trigger.current?.focus({ preventScroll: true });
        }}
        placement="responsive-editor"
        title={`Horario de ${label}`}
        description="Añade dos tramos para un turno partido. Deja el día sin tramos para cerrarlo."
      >
        {day && (
          <form className="form-stack" onSubmit={save}>
            <fieldset className="business-hours-day" disabled={saving}>
              <legend>Tramos de atención</legend>
              {!rows.length && <p>Cerrado todo el día</p>}
              {rows.map((interval, rowIndex) => (
                <div className="business-hours-row" key={interval.key}>
                  <Field label="Apertura" htmlFor={`start-${interval.key}`}>
                    <input
                      id={`start-${interval.key}`}
                      type="time"
                      required
                      value={interval.start}
                      aria-label={`Apertura ${label}, tramo ${rowIndex + 1}`}
                      onChange={(event) => change(interval.key, 'start', event.target.value)}
                    />
                  </Field>
                  <Field label="Cierre" htmlFor={`end-${interval.key}`}>
                    <input
                      id={`end-${interval.key}`}
                      type="time"
                      required
                      value={interval.end}
                      aria-label={`Cierre ${label}, tramo ${rowIndex + 1}`}
                      onChange={(event) => change(interval.key, 'end', event.target.value)}
                    />
                  </Field>
                  <Button
                    type="button"
                    variant="ghost"
                    aria-label={`Quitar tramo ${rowIndex + 1} de ${label}`}
                    onClick={() => {
                      setIntervals((current) => current.filter((row) => row.key !== interval.key));
                      setMessage('');
                    }}
                  >
                    <X size={17} aria-hidden="true" />
                  </Button>
                </div>
              ))}
              <Button
                type="button"
                variant="outline"
                aria-label={`Añadir tramo de ${label}`}
                onClick={() => {
                  const row = { day, start: '', end: '', key: crypto.randomUUID() };
                  setIntervals((current) => [...current, row]);
                  setMessage('');
                }}
              >
                <Plus size={17} aria-hidden="true" /> Añadir tramo
              </Button>
            </fieldset>
            {error && <Notice error>{error}</Notice>}
            <Button type="submit" disabled={saving}>
              {saving ? 'Guardando…' : 'Publicar horario'}
            </Button>
          </form>
        )}
      </Modal>
    </>
  );
}
