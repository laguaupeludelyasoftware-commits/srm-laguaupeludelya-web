import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Button, Notice } from '../../components/ui';
import { usePublicBusiness } from '../../data/public-business';
import { bookingParams, useBookingQuote } from '../booking/BookingExtras';
import { ownerToken, ownerRequest } from './OwnerAccess';
import { appointmentsUrl } from './ManualBooking';
type Item = {
  startsAt: string;
  id: string;
  clientId: string;
  petId: string;
  serviceId?: string;
  serviceName: string;
  extraIds?: string[];
  extraNames?: string[];
  hasKnots?: boolean;
  revision?: number;
  price: number;
  duration: number;
  publicNote?: string | null;
};
export function AppointmentEditor({ item, close }: { item: Item; close: () => void }) {
  const [open, setOpen] = useState(false);
  const [expected, setExpected] = useState(item.revision);
  const [serviceId, setService] = useState(item.serviceId ?? '');
  const [extraIds, setExtras] = useState(item.extraIds ?? []);
  const [hasKnots, setKnots] = useState(!!item.hasKnots);
  const [error, setError] = useState(false);
  const [saving, setSaving] = useState(false);
  const cache = useQueryClient();
  const catalog = usePublicBusiness();
  const quote = useBookingQuote(
    appointmentsUrl,
    ownerToken(),
    bookingParams(
      { date: item.startsAt.slice(0, 10), serviceId, clientId: item.clientId, petId: item.petId },
      extraIds,
      hasKnots,
    ),
    open && !!serviceId,
  );
  if (!open)
    return (
      <Button
        variant="outline"
        type="button"
        onClick={() => {
          setExpected(item.revision);
          setOpen(true);
        }}
      >
        Editar servicio y precio
      </Button>
    );
  const changed =
    serviceId !== item.serviceId ||
    hasKnots !== !!item.hasKnots ||
    JSON.stringify([...extraIds].sort()) !== JSON.stringify([...(item.extraIds ?? [])].sort());
  const q = quote.data;
  return (
    <form
      className="form-stack"
      onSubmit={async (e) => {
        e.preventDefault();
        const form = new FormData(e.currentTarget);
        const price = Number(form.get('price')),
          duration = Number(form.get('duration'));
        if (
          !window.confirm(
            'Antes: ' +
              item.serviceName +
              ' · ' +
              item.duration +
              ' min · ' +
              item.price +
              ' €. Ahora: ' +
              (catalog.data?.services.find((s) => s.id === serviceId)?.name ?? item.serviceName) +
              ' · ' +
              duration +
              ' min · ' +
              price +
              ' €. ¿Guardar y avisar al cliente?',
          )
        )
          return;
        setSaving(true);
        setError(false);
        try {
          await ownerRequest(appointmentsUrl + '/' + item.id, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              serviceId,
              extraIds,
              hasKnots,
              revision: expected,
              price,
              duration,
              quotedPrice: q?.price,
              quotedDuration: q?.duration,
              reason: form.get('reason'),
              publicNote: form.get('publicNote'),
            }),
          });
          await Promise.all(
            [
              'owner-agenda',
              'owner-availability',
              'online-booking-slots',
              'online-booking-visits',
              'reschedule-slots',
            ].map((key) => cache.invalidateQueries({ queryKey: [key] })),
          );
          close();
        } catch {
          setError(true);
          void quote.refetch();
        } finally {
          setSaving(false);
        }
      }}
    >
      {item.revision !== expected && (
        <Notice error>
          Otra persona ha modificado la cita. Vuelve a abrirla para consultar los últimos datos.
        </Notice>
      )}
      <fieldset className="form-stack" disabled={saving || expected !== item.revision}>
        <legend>Editar cita</legend>
        <label>
          Servicio
          <select
            value={serviceId}
            required
            onChange={(e) => {
              setService(e.target.value);
              setExtras([]);
              setKnots(false);
            }}
          >
            {catalog.data?.services.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
        {q?.availableExtras.map((ex) => (
          <label key={ex.id}>
            <input
              type="checkbox"
              checked={extraIds.includes(ex.id)}
              onChange={(e) =>
                setExtras(
                  e.target.checked ? [...extraIds, ex.id] : extraIds.filter((x) => x !== ex.id),
                )
              }
            />
            {ex.name}
          </label>
        ))}
        {!!(q?.knotMinutes || hasKnots) && (
          <label>
            <input
              type="checkbox"
              checked={hasKnots}
              onChange={(e) => setKnots(e.target.checked)}
            />
            Con nudos
          </label>
        )}
        {quote.isError && (
          <Notice error>Consulta la tarifa para esta mascota o elige otro servicio.</Notice>
        )}
        {q && (
          <p>
            Tarifa actual: {q.price} € · {q.duration} min
          </p>
        )}
        <div
          className="form-grid"
          key={JSON.stringify([serviceId, extraIds, hasKnots, q?.price, q?.duration])}
        >
          <label>
            Precio (€)
            <input
              type="number"
              step="0.01"
              min="0"
              name="price"
              required
              defaultValue={changed ? q?.price : item.price}
            />
          </label>
          <label>
            Duración (min)
            <input
              type="number"
              min="1"
              max="1440"
              name="duration"
              required
              defaultValue={changed ? q?.duration : item.duration}
            />
          </label>
        </div>
        <label>
          Observaciones para el cliente
          <textarea name="publicNote" defaultValue={item.publicNote ?? ''} maxLength={500} />
        </label>
        <label>
          Motivo del cambio
          <textarea name="reason" required maxLength={500} />
        </label>
        {error && (
          <Notice error>
            No se guardó. Comprueba el hueco y la tarifa o vuelve a abrir la cita si se ha
            modificado.
          </Notice>
        )}
        <Button type="submit" disabled={quote.isFetching || (changed && !q)}>
          Confirmar y avisar
        </Button>
        <Button type="button" variant="outline" onClick={close}>
          Cancelar edición
        </Button>
      </fieldset>
    </form>
  );
}
