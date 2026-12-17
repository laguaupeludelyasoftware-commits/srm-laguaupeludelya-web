import { readAvailability } from '../booking/availability';
import { useEffect, useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, Field, Modal, Notice } from '../../components/ui';
import { SelectField } from '../../components/SelectField';
import { usePublicBusiness } from '../../data/public-business';
import { ownerRequest, ownerToken } from './OwnerAccess';
import { BookingExtras, bookingParams, useBookingQuote } from '../booking/BookingExtras';
import { InlineBookingProfile, type BookingClient, type BookingPet } from './InlineBookingProfile';
import { useManagementSearch, type ManagementPage } from './ManagementPagination';
import { clientLabel } from './clientLabel';

export const appointmentsUrl = '/api/management/appointments';

export { ownerRequest };

export function ManualBooking({
  onPreview,
  room,
  day,
  initialStart = '',
  onClose,
  onSaved,
}: {
  onPreview?: (value?: { stamp: string; duration: number }) => void;
  room?: number;
  day: string;
  initialStart?: string;
  onClose: () => void;
  onSaved: (day: string) => void;
}) {
  const [clientId, setClient] = useState('');
  const [selectedClient, setSelectedClient] = useState<BookingClient>();
  const [clientSearch, setClientSearch] = useState('');
  const term = useManagementSearch(clientSearch);
  const [petId, setPet] = useState('');
  const [serviceId, setService] = useState('');
  const [extraIds, setExtras] = useState<string[]>([]);
  const [hasKnots, setHasKnots] = useState(false);
  const [date, setDate] = useState(day);
  const [chosen, setStart] = useState('');
  const startsAt = chosen || (date && initialStart.startsWith(date + 'T') ? initialStart : '');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [adding, setAdding] = useState<'client' | 'pet'>();
  const [profileMessage, setProfileMessage] = useState('');
  const queryClient = useQueryClient();
  const business = usePublicBusiness();
  const clients = useQuery({
    queryKey: ['booking-clients', term],
    queryFn: async ({ signal }): Promise<ManagementPage<BookingClient>> =>
      (
        await ownerRequest(`/api/management/clients/page?${new URLSearchParams({ q: term })}`, {
          signal,
        })
      ).json(),
  });
  const clientOptions = clients.data?.items ?? [];
  const selectableClients =
    selectedClient && !clientOptions.some((client) => client.id === selectedClient.id)
      ? [selectedClient, ...clientOptions]
      : clientOptions;
  const pets = useQuery({
    queryKey: ['booking-pets', clientId],
    enabled: !!clientId,
    queryFn: async ({ signal }): Promise<BookingPet[]> =>
      (
        await ownerRequest(`/api/management/clients/${encodeURIComponent(clientId)}/pets`, {
          signal,
        })
      ).json(),
  });

  function selectPet(id: string) {
    setPet(id);
    setService('');
    setExtras([]);
    setHasKnots(false);
    setStart('');
  }

  function profileSaved(pet: BookingPet, client?: BookingClient) {
    const ownerId = client?.id ?? clientId;
    if (client) {
      setSelectedClient(client);
      setClient(client.id);
    }
    queryClient.setQueryData<BookingPet[]>(['booking-pets', ownerId], (existing) => [
      ...(existing ?? []).filter((row) => row.id !== pet.id),
      pet,
    ]);
    selectPet(pet.id);
    setAdding(undefined);
    setProfileMessage(client ? 'Ficha y mascota guardadas.' : 'Mascota guardada.');
    void queryClient.invalidateQueries({ queryKey: ['booking-clients'] });
    void queryClient.invalidateQueries({ queryKey: ['registered-clients'] });
    void queryClient.invalidateQueries({ queryKey: ['booking-pets', ownerId] });
    void queryClient.invalidateQueries({ queryKey: ['client-pets'] });
  }
  const pet = pets.data?.find((entry) => entry.id === petId);
  const services = business.data?.services.filter(
    (service) => pet && service.species.includes(pet.species),
  );
  const canQuote = !!(clientId && petId && services?.some((service) => service.id === serviceId));
  const quote = useBookingQuote(
    appointmentsUrl,
    ownerToken(),
    bookingParams({ clientId, petId, serviceId }, extraIds, hasKnots),
    canQuote,
  );
  const canSearch = !!(canQuote && date && quote.isSuccess && !quote.isPlaceholderData);
  const slots = useQuery({
    queryKey: ['owner-availability', clientId, petId, serviceId, date, extraIds, hasKnots],
    enabled: canSearch,
    queryFn: async ({ signal }) => {
      const params = bookingParams({ clientId, petId, serviceId, date }, extraIds, hasKnots);
      const response = await ownerRequest(appointmentsUrl + '/availability?' + params, { signal });
      return readAvailability(response);
    },
  });

  const duration = quote.data?.duration;
  const valid = !!slots.data?.starts?.includes(startsAt);
  useEffect(() => {
    onPreview?.(valid && duration ? { stamp: startsAt, duration } : undefined);
    return () => onPreview?.(undefined);
  }, [startsAt, valid, duration, onPreview]);
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || !quote.data || quote.isFetching || !slots.data?.starts?.includes(startsAt))
      return;
    setSaving(true);
    setError('');
    try {
      await ownerRequest(appointmentsUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          clientId,
          petId,
          serviceId,
          startsAt,
          extraIds,
          hasKnots,
          respectMaintenancePrice:
            new FormData(event.currentTarget).get('respectMaintenancePrice') === 'on',
          expectedPrice: quote.data.price,
          expectedDuration: quote.data.duration,
          expectedPriceMax: quote.data.priceMax ?? quote.data.price,
        }),
      });
      onSaved(date);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'No se pudo guardar la cita.');
      setStart('');
      await Promise.all([slots.refetch(), quote.refetch()]);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open
      onOpenChange={(open) => {
        if (!open && !saving) onClose();
      }}
      placement="right"
      title="Nueva cita"
      description={
        initialStart
          ? 'Franja elegida: ' + initialStart.slice(0, 16).replace('T', ' · ')
          : 'Selecciona un hueco en el horario del negocio.'
      }
    >
      {adding ? (
        <InlineBookingProfile
          clientId={adding === 'pet' ? clientId : undefined}
          saving={saving}
          setSaving={setSaving}
          onBack={() => setAdding(undefined)}
          onSaved={profileSaved}
        />
      ) : (
        <form onSubmit={save}>
          <fieldset disabled={saving} className="form-stack">
            {profileMessage && <Notice>{profileMessage}</Notice>}
            <Field
              label="Buscar cliente por nombre, alias, teléfono, correo o mascota"
              htmlFor="booking-client-search"
            >
              <input
                id="booking-client-search"
                type="search"
                maxLength={150}
                value={clientSearch}
                onChange={(event) => setClientSearch(event.target.value)}
              />
            </Field>
            {clients.isFetching && <p role="status">Buscando clientes…</p>}
            {clients.data?.hasNext && <p>Escribe más datos para acotar los resultados.</p>}
            <Field label="Cliente" htmlFor="booking-client">
              <SelectField
                id="booking-client"
                required
                value={clientId}
                onValueChange={(id) => {
                  setClient(id);
                  setSelectedClient(selectableClients.find((client) => client.id === id));
                  selectPet('');
                }}
                placeholder="Selecciona un cliente"
                options={selectableClients.map((client) => ({
                  value: client.id,
                  label: [
                    clientLabel(client.name, client.alias),
                    client.phone || client.email,
                    client.hasAccount === false && 'Sin cuenta web',
                  ]
                    .filter(Boolean)
                    .join(' · '),
                }))}
              />
            </Field>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setProfileMessage('');
                setAdding('client');
              }}
            >
              Nueva ficha de cliente
            </Button>
            <Field label="Mascota" htmlFor="booking-pet">
              <SelectField
                id="booking-pet"
                required
                value={petId}
                disabled={!clientId}
                onValueChange={selectPet}
                placeholder="Selecciona una mascota"
                options={(pets.data ?? []).map(({ id, name }) => ({ value: id, label: name }))}
              />
            </Field>
            {clientId && (
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setProfileMessage('');
                  setAdding('pet');
                }}
              >
                Añadir mascota a este cliente
              </Button>
            )}
            <Field label="Servicio" htmlFor="booking-service">
              <SelectField
                id="booking-service"
                required
                value={serviceId}
                disabled={!petId}
                onValueChange={(id) => {
                  setService(id);
                  setExtras([]);
                  setHasKnots(false);
                  setStart('');
                }}
                placeholder="Selecciona un servicio"
                options={(services ?? []).map(({ id, name, duration, requiresMatchingTariff }) => ({
                  value: id,
                  label: requiresMatchingTariff ? name : `${name} · ${duration} min`,
                }))}
              />
            </Field>
            {canQuote && (
              <BookingExtras
                quote={quote}
                selected={extraIds}
                hasKnots={hasKnots}
                onKnotsChange={(checked) => {
                  setHasKnots(checked);
                  setStart('');
                }}
                onChange={(ids) => {
                  setExtras(ids);
                  setStart('');
                }}
              />
            )}
            <Field label="Fecha" htmlFor="booking-date">
              <input
                id="booking-date"
                required
                type="date"
                value={date}
                onChange={(e) => {
                  setDate(e.target.value);
                  setStart('');
                }}
              />
            </Field>
            {quote.data?.maintenanceUntil && date > quote.data.maintenanceUntil && (
              <label className="checkbox-line">
                <input
                  key={`${petId}:${serviceId}:${date}`}
                  type="checkbox"
                  name="respectMaintenancePrice"
                  required
                />
                Respetar el precio de iguala. Confirmo que no había hueco en plazo y que esta es la
                cita disponible más cercana al cumplimiento del mes.
              </label>
            )}
            <Field label="Hora de Madrid" htmlFor="booking-time">
              <SelectField
                id="booking-time"
                required
                disabled={!slots.data?.starts?.length || slots.isFetching}
                value={slots.data?.starts?.includes(startsAt) ? startsAt : ''}
                onValueChange={setStart}
                placeholder="Selecciona un hueco"
                options={(slots.data?.starts ?? []).map((slot) => ({
                  value: slot,
                  label:
                    slot.slice(11, 16) +
                    (slots.data?.recommended.includes(slot.slice(11, 16)) ? ' · Recomendada' : ''),
                }))}
              />
            </Field>
            {(clients.isError || pets.isError || business.isError || slots.isError) && (
              <Notice error>No se pudieron cargar los datos de la cita.</Notice>
            )}
            {clients.data?.items.length === 0 && (
              <p>
                {term
                  ? 'No hay clientes que coincidan con la búsqueda.'
                  : 'El directorio todavía no tiene fichas de clientes.'}
              </p>
            )}
            {clientId && pets.data?.length === 0 && (
              <p>Añade la mascota para continuar con la cita.</p>
            )}
            {petId && services?.length === 0 && <p>No hay servicios activos para esta especie.</p>}
            {canSearch && slots.isFetching && <p role="status">Buscando huecos…</p>}
            {startsAt && slots.data?.starts?.includes(startsAt) && quote.data && (
              <p role="status">
                Horario previsto: {startsAt.slice(11, 16)} –{' '}
                {new Date(Date.parse(startsAt + 'Z') + quote.data.duration * 60000)
                  .toISOString()
                  .slice(11, 16)}{' '}
                · {quote.data.duration} min
              </p>
            )}
            {canSearch && startsAt && slots.isSuccess && !slots.data?.starts.includes(startsAt) && (
              <Notice error>
                La cita necesita {quote.data?.duration} minutos y no cabe a las{' '}
                {startsAt.slice(11, 16)}.{' '}
                {room != null &&
                  startsAt === initialStart &&
                  'Había ' + room + ' minutos libres al seleccionar la franja.'}{' '}
                Elige otra hora o fecha.
              </Notice>
            )}
            {slots.data?.starts?.length === 0 && (
              <p>No quedan huecos para este servicio en la fecha elegida.</p>
            )}
            {error && <Notice error>{error}</Notice>}
            <Button
              type="submit"
              disabled={
                !slots.data?.starts?.includes(startsAt) ||
                slots.isFetching ||
                quote.isFetching ||
                saving
              }
            >
              {saving ? 'Guardando…' : 'Guardar cita'}
            </Button>
          </fieldset>
        </form>
      )}
    </Modal>
  );
}
