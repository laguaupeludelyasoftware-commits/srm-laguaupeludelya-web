import { useMutation, useQuery } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Button, Field, Notice } from '../../components/ui';
import { SelectField } from '../../components/SelectField';
import { appointmentsUrl, ownerRequest } from './ManualBooking';

export function RescheduleAppointment({
  proposed,
  revision,
  id,
  startsAt,
  today,
  onSaved,
}: {
  revision?: number;
  proposed?: string;
  id: string;
  startsAt: string;
  today: string;
  onSaved: (day: string) => void;
}) {
  const path = `${appointmentsUrl}/${encodeURIComponent(id)}/reschedule`;
  const [open, setOpen] = useState(!!proposed);
  const [date, setDate] = useState(proposed?.slice(0, 10) || startsAt.slice(0, 10));
  const [newStart, setNewStart] = useState(proposed ?? '');
  const [reason, setReason] = useState('');
  const price = useQuery({
    queryKey: ['reschedule-price', id, date, revision],
    enabled: open && date >= today,
    gcTime: 0,
    retry: false,
    queryFn: async ({ signal }): Promise<{ price?: number; name?: string }> =>
      (await ownerRequest(path + '/price?date=' + date, { signal })).json(),
  });
  const slots = useQuery({
    queryKey: ['reschedule-slots', id, startsAt, date],
    enabled: open && date >= today,
    gcTime: 0,
    retry: false,
    queryFn: async ({ signal }): Promise<string[]> =>
      (
        await ownerRequest(`${path}/availability?${new URLSearchParams({ date })}`, { signal })
      ).json(),
  });
  const save = useMutation({
    mutationFn: async (selection: string) => {
      await ownerRequest(path, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          expectedStart: startsAt,
          startsAt: selection,
          reason,
          revision,
          expectedPrice: price.data?.price,
        }),
      });
      return selection.slice(0, 10);
    },
    onSuccess: onSaved,
    onError: async () => {
      setNewStart('');
      await Promise.all([price.refetch(), slots.refetch()]);
    },
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (
      price.isSuccess &&
      !price.isFetching &&
      !save.isPending &&
      !slots.isFetching &&
      slots.data?.includes(newStart)
    )
      save.mutate(newStart);
  }

  if (!open)
    return (
      <Button type="button" variant="outline" onClick={() => setOpen(true)}>
        Cambiar fecha u hora
      </Button>
    );
  return (
    <form className="form-stack" onSubmit={submit}>
      <fieldset disabled={save.isPending} className="form-stack">
        <legend>Nuevo horario de la cita</legend>
        <Field label="Nueva fecha" htmlFor="reschedule-date">
          <input
            id="reschedule-date"
            type="date"
            min={today}
            value={date}
            required
            onChange={(event) => {
              setDate(event.target.value);
              setNewStart('');
              save.reset();
            }}
          />
        </Field>
        <Field label="Nueva hora de Madrid" htmlFor="reschedule-time">
          <SelectField
            id="reschedule-time"
            required
            value={newStart}
            disabled={
              !price.isSuccess || price.isFetching || !slots.data?.length || slots.isFetching
            }
            onValueChange={setNewStart}
            placeholder="Elige un hueco"
            options={(slots.data ?? []).map((slot) => ({ value: slot, label: slot.slice(11, 16) }))}
          />
        </Field>
        {date >= today && slots.isFetching && <p role="status">Buscando huecos…</p>}
        {slots.isError && (
          <Notice error>
            No se pudieron consultar los huecos. Vuelve a abrir la cita para actualizarla.
          </Notice>
        )}
        {slots.data?.length === 0 && <p>No hay otro hueco disponible en esa fecha.</p>}
        {save.isError && (
          <Notice error>No se pudo reprogramar. Elige otro hueco o vuelve a abrir la cita.</Notice>
        )}
        {newStart && (
          <p>
            De {startsAt.slice(0, 16).replace('T', ' ')} a {newStart.slice(0, 16).replace('T', ' ')}
            . Se avisará al cliente.
          </p>
        )}
        {price.isError && (
          <Notice error>
            No se pudo comprobar el precio.{' '}
            <button type="button" onClick={() => void price.refetch()}>
              Reintentar
            </button>
          </Notice>
        )}
        {price.data?.price != null && (
          <p role="status">
            {price.data.name} ·{' '}
            {price.data.price.toLocaleString('es-ES', { style: 'currency', currency: 'EUR' })}
          </p>
        )}
        <label>
          Motivo del cambio
          <textarea
            required
            maxLength={500}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
        </label>
        <div className="dialog-actions">
          <Button
            type="submit"
            disabled={!slots.data?.includes(newStart) || !reason.trim() || slots.isFetching}
          >
            Confirmar cambio
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              setOpen(false);
              setNewStart('');
              save.reset();
            }}
          >
            Volver al detalle
          </Button>
        </div>
      </fieldset>
    </form>
  );
}
