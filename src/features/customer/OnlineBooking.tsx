import { useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight, Clock3, PawPrint } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import { Button, Field, Notice } from '../../components/ui';
import { bookingModeFor, usePublicBusiness } from '../../data/public-business';
import { initialLandingCopy } from '../../data/landing-copy';
import { addDays, bookingPrice, euros, localDate } from '../../domain/rules';
import { BookingExtras, bookingParams, useBookingQuote } from '../booking/BookingExtras';
import { ClientPets, useClientPets } from './ClientPets';

const url = '/api/auth/client/appointments';
const verifiedClientUpcomingLimit = 5;
const madridDate = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Madrid' });
const madridDateTime = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Europe/Madrid',
  dateStyle: 'short',
  timeStyle: 'medium',
  hourCycle: 'h23',
});
const shortDay = new Intl.DateTimeFormat('es-ES', { weekday: 'short' });
const fullDay = new Intl.DateTimeFormat('es-ES', { dateStyle: 'full' });
const monthAndYear = new Intl.DateTimeFormat('es-ES', { month: 'long', year: 'numeric' });
const monthShort = new Intl.DateTimeFormat('es-ES', { month: 'short' });
type Visit = {
  id: string;
  startsAt: string;
  duration: number;
  price: number;
  serviceName: string;
  petName: string;
  status:
    | 'PENDING'
    | 'CONFIRMED'
    | 'CANCELLED_ON_TIME'
    | 'CANCELLED_LATE'
    | 'ATTENDED'
    | 'ABSENT'
    | 'REJECTED';
  canCancel: boolean;
  cancellationHours: number;
  rejectionReason: string | null;
  extraNames?: string[];
  variantName?: string | null;
  priceMax?: number | null;
};

const visitLabels: Record<Exclude<Visit['status'], 'REJECTED'>, string> = {
  CONFIRMED: 'Confirmada',
  PENDING: 'Pendiente de aprobación',
  CANCELLED_ON_TIME: 'Cancelada en plazo',
  CANCELLED_LATE: 'Cancelada fuera de plazo',
  ATTENDED: 'Realizada',
  ABSENT: 'No presentación',
};

function isUpcomingVisit(visit: Visit, now: string) {
  return (visit.status === 'CONFIRMED' || visit.status === 'PENDING') && visit.startsAt >= now;
}

function VisitCard({
  visit,
  businessName,
  pending,
  confirming,
  inPersonValidated,
  onCancel,
  onKeep,
  onConfirm,
}: {
  visit: Visit;
  businessName: string;
  pending: boolean;
  confirming: boolean;
  inPersonValidated: boolean;
  onCancel: () => void;
  onKeep: () => void;
  onConfirm: () => void;
}) {
  const day = visit.startsAt.slice(0, 10);
  const date = localDate(day, '12:00');
  const status =
    visit.status === 'REJECTED' ? `Cancelada por ${businessName}` : visitLabels[visit.status];

  return (
    <article className="panel visit-card">
      <time className="visit-card-date" dateTime={visit.startsAt}>
        <span className="sr-only">{fullDay.format(date)}</span>
        <strong aria-hidden="true">{date.getDate()}</strong>
        <span aria-hidden="true">
          {monthShort.format(date)} {date.getFullYear()}
        </span>
      </time>
      <div className="visit-card-body">
        <div className="visit-card-heading">
          <h3>
            {visit.petName} · {visit.serviceName}
          </h3>
          <span className="visit-status" data-status={visit.status}>
            {status}
          </span>
        </div>
        <div className="visit-card-facts">
          <span>
            <Clock3 size={16} aria-hidden="true" /> {visit.startsAt.slice(11, 16)} ·{' '}
            {visit.duration} min
          </span>
          <strong>{bookingPrice(visit.price, visit.priceMax)}</strong>
        </div>
        {!!visit.extraNames?.length && <p>Extras: {visit.extraNames.join(', ')}</p>}
        {visit.variantName && <p>Variante: {visit.variantName}</p>}
        {visit.rejectionReason && <p className="visit-card-reason">{visit.rejectionReason}</p>}
        {visit.canCancel &&
          (confirming ? (
            <div className="visit-card-confirmation">
              <p>
                El plazo de esta cita es de {visit.cancellationHours} h.
                {!inPersonValidated &&
                  ' Mientras tu cuenta esté pendiente de validación presencial, cancelar fuera de plazo o cancelar por segunda vez en plazo requiere revisión.'}
              </p>
              <div className="visit-card-actions">
                <Button type="button" disabled={pending} variant="danger" onClick={onConfirm}>
                  Confirmar cancelación
                </Button>
                <Button type="button" disabled={pending} variant="outline" onClick={onKeep}>
                  Conservar cita
                </Button>
              </div>
            </div>
          ) : (
            <Button
              type="button"
              disabled={pending}
              variant="outline"
              size="small"
              onClick={onCancel}
            >
              Cancelar cita
            </Button>
          ))}
      </div>
    </article>
  );
}

export function OnlineBooking({
  token,
  inPersonValidated,
  emailVerified,
}: {
  token: string;
  inPersonValidated: boolean;
  emailVerified: boolean;
}) {
  const [params, setParams] = useSearchParams();
  const showingVisits = params.get('seccion') === 'citas';
  const requestParams = new URLSearchParams(params);
  requestParams.delete('seccion');
  const visitsParams = new URLSearchParams(requestParams);
  visitsParams.set('seccion', 'citas');
  const [petId, setPet] = useState('');
  const [serviceId, setService] = useState(params.get('servicio') ?? '');
  const [extraIds, setExtras] = useState<string[]>([]);
  const [hasKnots, setHasKnots] = useState(false);
  const [date, setDate] = useState('');
  const today = madridDate.format(new Date());
  const [weekStart, setWeekStart] = useState(today);
  const [firstPetSaved, setFirstPetSaved] = useState(false);
  const [start, setStart] = useState('');
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState('');
  const [cancelId, setCancelId] = useState('');
  const [error, setError] = useState('');
  const queryClient = useQueryClient();
  const business = usePublicBusiness();
  const request = async (path: string, options: RequestInit = {}) => {
    const headers = new Headers(options.headers);
    headers.set('Authorization', `Bearer ${token}`);
    return fetch(path, { ...options, headers });
  };
  const pets = useClientPets(token);
  const visitsKey = ['online-booking-visits', token];
  const visits = useQuery({
    queryKey: visitsKey,
    gcTime: 0,
    queryFn: async ({ signal }): Promise<Visit[]> => {
      const result = await request(url, { signal });
      if (!result.ok) throw new Error();
      return result.json();
    },
  });
  const now = madridDateTime.format(new Date()).replace(' ', 'T');
  const upcomingCount = visits.data?.filter((visit) => isUpcomingVisit(visit, now)).length ?? 0;
  const bookingBlocked = upcomingCount >= (inPersonValidated ? verifiedClientUpcomingLimit : 1);
  const pet = pets.data?.find((entry) => entry.id === petId);
  const services = business.data?.services.filter((service) =>
    pet
      ? service.species.includes(pet.species) && bookingModeFor(service, pet.species) !== 'CONTACT'
      : service.species.some((species) => bookingModeFor(service, species) !== 'CONTACT'),
  );
  const selected = services?.find((entry) => entry.id === serviceId);
  const contactRequired =
    pet &&
    business.data?.services.some(
      (service) =>
        service.species.includes(pet.species) && bookingModeFor(service, pet.species) === 'CONTACT',
    );
  const canQuote = emailVerified && !!(pet && selected);
  const quote = useBookingQuote(
    url,
    token,
    bookingParams({ petId, serviceId }, extraIds, hasKnots),
    canQuote,
  );
  const days = Array.from({ length: 7 }, (_, index) => addDays(weekStart, index));
  const canCheckAvailability =
    !showingVisits && !bookingBlocked && canQuote && quote.isSuccess && !quote.isPlaceholderData;
  const availability = useQueries({
    queries: days.map((day) => ({
      queryKey: ['online-booking-slots', token, petId, serviceId, day, extraIds, hasKnots],
      enabled: canCheckAvailability && day >= today,
      gcTime: 0,
      retry: false,
      queryFn: async ({ signal }): Promise<string[]> => {
        const result = await request(
          `${url}/availability?${bookingParams({ date: day, petId, serviceId }, extraIds, hasKnots)}`,
          { signal },
        );
        if (result.status === 403)
          throw new Error(
            'Contacta con Nazaret para revisar tu cuenta antes de volver a reservar.',
          );
        if (result.status === 409)
          throw new Error('Ya tienes una cita futura. Puedes consultarla en Mis citas.');
        if (!result.ok) throw new Error('No se pudieron consultar los huecos.');
        return result.json();
      },
    })),
  });
  const slots = availability[days.indexOf(date)];
  const availableStart = !!(
    slots?.data?.includes(start) &&
    !slots.isFetching &&
    !slots.isError &&
    date >= today
  );
  const availabilityError =
    slots?.error ??
    (!availability.some((day) => day.isSuccess || day.isFetching)
      ? availability.find((day) => day.isError)?.error
      : null);

  async function update(visitId?: string) {
    setPending(true);
    setError('');
    setMessage('');
    try {
      const result = await request(visitId ? `${url}/${visitId}/cancel` : url, {
        method: 'POST',
        ...(visitId
          ? {}
          : {
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                petId,
                serviceId,
                startsAt: start,
                extraIds,
                hasKnots,
                expectedPrice: quote.data?.price,
                expectedDuration: quote.data?.duration,
                expectedPriceMax: quote.data?.priceMax ?? quote.data?.price,
              }),
            }),
      });
      if (result.status === 428) throw new Error('Verifica tu correo antes de reservar.');
      if (result.status === 403) throw new Error('Contacta con Nazaret para revisar tu cuenta.');
      if (result.status === 409)
        throw new Error('La cita o el hueco ya no están disponibles. Revisa tus citas.');
      if (!result.ok) throw new Error('No se pudo completar la operación.');
      const status = result.headers.get('content-type')?.includes('application/json')
        ? (await result.json()).status
        : undefined;
      setMessage(
        status === 'PENDING'
          ? 'Solicitud enviada. El hueco queda reservado mientras Nazaret responde.'
          : visitId
            ? 'Cita cancelada.'
            : 'Cita confirmada.',
      );
      setCancelId('');
      if (!visitId) setParams(visitsParams, { replace: true });
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'No se pudo completar la operación.');
      if (!visitId) await quote.refetch();
    } finally {
      setStart('');
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: visitsKey }),
        queryClient.invalidateQueries({ queryKey: ['online-booking-slots', token] }),
        queryClient.invalidateQueries({ queryKey: ['owner-agenda'] }),
      ]);
      setPending(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!pending && canCheckAvailability && !quote.isFetching && availableStart) void update();
  }

  function moveWeek(offset: number) {
    const nextWeek = addDays(weekStart, offset);
    setWeekStart(nextWeek < today ? today : nextWeek);
    setDate('');
    setStart('');
  }

  const navigation = (
    <nav className="online-booking-navigation" aria-label="Reservas">
      <Button asChild variant={showingVisits ? 'default' : 'outline'}>
        <Link
          to={{ search: visitsParams.toString() }}
          aria-current={showingVisits ? 'page' : undefined}
        >
          Mis citas
        </Link>
      </Button>
      <Button asChild variant={showingVisits ? 'outline' : 'default'}>
        <Link
          to={{ search: requestParams.toString() }}
          aria-current={showingVisits ? undefined : 'page'}
        >
          Solicitar cita
        </Link>
      </Button>
    </nav>
  );

  if (showingVisits) {
    const allVisits = visits.data ?? [];
    const upcoming = allVisits
      .filter((visit) => isUpcomingVisit(visit, now))
      .sort((a, b) => a.startsAt.localeCompare(b.startsAt));
    const history = allVisits
      .filter((visit) => !isUpcomingVisit(visit, now))
      .sort((a, b) => b.startsAt.localeCompare(a.startsAt));
    const renderVisit = (visit: Visit) => (
      <VisitCard
        key={visit.id}
        visit={visit}
        businessName={business.data?.landingCopy?.businessName ?? initialLandingCopy.businessName}
        pending={pending}
        confirming={cancelId === visit.id}
        inPersonValidated={inPersonValidated}
        onCancel={() => setCancelId(visit.id)}
        onKeep={() => setCancelId('')}
        onConfirm={() => void update(visit.id)}
      />
    );
    return (
      <div className="client-visits">
        <header className="client-visits-heading">
          <div className="client-visits-title">
            <span className="client-visits-icon">
              <CalendarDays size={26} aria-hidden="true" />
            </span>
            <h1>Mis citas</h1>
          </div>
          {navigation}
        </header>
        {error && <Notice error>{error}</Notice>}
        {message && <Notice>{message}</Notice>}
        {visits.isPending && <p role="status">Cargando citas…</p>}
        {visits.isError && (
          <div className="form-stack">
            <Notice error>No se pudieron consultar tus citas.</Notice>
            <Button type="button" variant="outline" onClick={() => void visits.refetch()}>
              Reintentar
            </Button>
          </div>
        )}
        {visits.data && (
          <section className="client-visit-list" aria-labelledby="upcoming-visits-heading">
            <h2 id="upcoming-visits-heading">Próximas citas</h2>
            {upcoming.length ? (
              upcoming.map(renderVisit)
            ) : (
              <div className="panel client-visits-empty">
                <CalendarDays size={25} aria-hidden="true" />
                <p>{allVisits.length ? 'No tienes próximas citas.' : 'Aún no tienes citas.'}</p>
              </div>
            )}
          </section>
        )}
        {history.length > 0 && (
          <section
            className="client-visit-list client-visit-history"
            aria-labelledby="visit-history-heading"
          >
            <h2 id="visit-history-heading">Historial</h2>
            {history.map(renderVisit)}
          </section>
        )}
      </div>
    );
  }

  return (
    <div className="panel settings-panel">
      {navigation}
      <h1>Solicitar cita</h1>
      {error && <Notice error>{error}</Notice>}
      {message && <Notice>{message}</Notice>}
      {emailVerified && (
        <>
          {!inPersonValidated && (
            <Notice>
              Por seguridad, solo puedes tener una cita futura confirmada a la vez hasta que Nazaret
              valide tu cuenta en persona.
            </Notice>
          )}
          {bookingBlocked ? (
            <p>
              {inPersonValidated
                ? 'Ya tienes cinco citas futuras activas. Puedes consultarlas en la sección Mis citas.'
                : 'Ya tienes una cita futura. Puedes consultarla en la sección Mis citas.'}
            </p>
          ) : (
            <>
              {pets.isPending && <p role="status">Cargando tus mascotas…</p>}
              {(pets.isError || business.isError) && (
                <Notice error>No se pudieron cargar las mascotas o los servicios.</Notice>
              )}
              {pets.isError && <Button onClick={() => void pets.refetch()}>Reintentar</Button>}
              {pets.data?.length === 0 && (
                <section className="online-booking-step" aria-labelledby="first-pet-heading">
                  <p className="online-booking-step-label">
                    <PawPrint size={16} /> Paso 1 de 2
                  </p>
                  <h2 id="first-pet-heading">Añade tu primera mascota</h2>
                  <p>
                    Necesitamos su ficha para mostrarte los servicios y horarios que puedes
                    reservar.
                  </p>
                  <ClientPets
                    token={token}
                    onFirstPetSaved={(id) => {
                      setPet(id);
                      setFirstPetSaved(true);
                    }}
                  />
                </section>
              )}
              {pets.data && pets.data.length > 0 && (
                <form className="form-stack" onSubmit={submit}>
                  {firstPetSaved && (
                    <div className="online-booking-step">
                      <p className="online-booking-step-label">
                        <CalendarDays size={16} /> Paso 2 de 2
                      </p>
                      <h2>Elige el servicio y el horario</h2>
                      <p role="status">Hemos guardado la ficha de {pet?.name}.</p>
                    </div>
                  )}
                  <Field label="Mascota" htmlFor="online-pet">
                    <select
                      id="online-pet"
                      required
                      value={petId}
                      onChange={(event) => {
                        const next = pets.data?.find((entry) => entry.id === event.target.value);
                        setPet(event.target.value);
                        if (
                          next &&
                          selected &&
                          (!selected.species.includes(next.species) ||
                            bookingModeFor(selected, next.species) === 'CONTACT')
                        )
                          setService('');
                        setExtras([]);
                        setHasKnots(false);
                        setStart('');
                      }}
                    >
                      <option value="">Selecciona tu mascota</option>
                      {pets.data?.map((entry) => (
                        <option key={entry.id} value={entry.id}>
                          {entry.name}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Servicio" htmlFor="online-service">
                    <select
                      id="online-service"
                      required
                      value={selected?.id ?? ''}
                      onChange={(event) => {
                        setService(event.target.value);
                        setExtras([]);
                        setHasKnots(false);
                        setStart('');
                      }}
                    >
                      <option value="">Selecciona un servicio</option>
                      {services?.map((service) => (
                        <option key={service.id} value={service.id}>
                          {service.name}
                        </option>
                      ))}
                    </select>
                  </Field>
                  {contactRequired && (
                    <Notice>
                      Para servicios que requieren contacto previo,{' '}
                      <Link to="/#contacto">contacta con Nazaret</Link>.
                    </Notice>
                  )}
                  {canQuote ? (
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
                  ) : (
                    selected && (
                      <p>
                        {selected.duration} min · {euros(selected.price)}
                      </p>
                    )
                  )}
                  <section className="online-calendar" aria-labelledby="online-calendar-heading">
                    <h2 id="online-calendar-heading">Fecha y hora</h2>
                    <p>
                      Mostramos los huecos libres de la agenda para este servicio. Hora de Madrid.
                    </p>
                    <Field label="Fecha" htmlFor="online-date">
                      <input
                        id="online-date"
                        type="date"
                        min={today}
                        disabled={!canCheckAvailability}
                        value={date}
                        onChange={(event) => {
                          const next = event.target.value;
                          setDate(next);
                          if (next >= today && !days.includes(next)) setWeekStart(next);
                          setStart('');
                        }}
                      />
                    </Field>
                    {!canQuote && (
                      <p>Elige una mascota y un servicio para consultar los horarios.</p>
                    )}
                    {canCheckAvailability && (
                      <>
                        <div className="online-calendar-heading">
                          <Button
                            type="button"
                            variant="outline"
                            size="small"
                            aria-label="Semana anterior"
                            disabled={weekStart <= today}
                            onClick={() => moveWeek(-7)}
                          >
                            <ChevronLeft size={18} />
                          </Button>
                          <strong>{monthAndYear.format(localDate(weekStart, '12:00'))}</strong>
                          <Button
                            type="button"
                            variant="outline"
                            size="small"
                            aria-label="Semana siguiente"
                            onClick={() => moveWeek(7)}
                          >
                            <ChevronRight size={18} />
                          </Button>
                        </div>
                        <div
                          className="online-calendar-days"
                          role="group"
                          aria-label="Días de reserva"
                        >
                          {days.map((day, index) => {
                            const daySlots = availability[index];
                            const available =
                              daySlots.isSuccess && daySlots.data.length > 0 && day >= today;
                            const dayLabel = fullDay.format(localDate(day, '12:00'));
                            return (
                              <button
                                key={day}
                                type="button"
                                disabled={!available}
                                aria-pressed={day === date}
                                aria-label={`${dayLabel}${daySlots.isSuccess && !available ? ', sin huecos' : ''}`}
                                onClick={() => {
                                  setDate(day);
                                  setStart('');
                                }}
                              >
                                <span>{shortDay.format(localDate(day, '12:00'))}</span>
                                <strong>{Number(day.slice(-2))}</strong>
                              </button>
                            );
                          })}
                        </div>
                        {availability.some((day) => day.isFetching) && (
                          <p role="status">Buscando huecos…</p>
                        )}
                        {availabilityError && <Notice error>{availabilityError.message}</Notice>}
                        {date && slots?.isSuccess && !slots.data.length && (
                          <p>No quedan huecos para esta fecha.</p>
                        )}
                        {!date &&
                          availability.every((day) => day.isSuccess && !day.data.length) && (
                            <p>No quedan huecos en estos días. Prueba con la semana siguiente.</p>
                          )}
                        {!!slots?.data?.length && !slots.isError && (
                          <fieldset
                            className="online-calendar-times"
                            disabled={slots.isFetching || pending}
                          >
                            <legend>Horas disponibles</legend>
                            <div>
                              {slots.data.map((slot) => (
                                <label key={slot}>
                                  <input
                                    type="radio"
                                    name="online-time"
                                    checked={start === slot}
                                    onChange={() => setStart(slot)}
                                  />
                                  <span>{slot.slice(11, 16)}</span>
                                </label>
                              ))}
                            </div>
                          </fieldset>
                        )}
                      </>
                    )}
                  </section>
                  <Button
                    type="submit"
                    disabled={
                      !canCheckAvailability || !availableStart || pending || quote.isFetching
                    }
                  >
                    {(quote.data?.requiresApproval ??
                    (pet && selected && bookingModeFor(selected, pet.species) === 'APPROVAL'))
                      ? 'Solicitar cita'
                      : 'Confirmar cita'}
                  </Button>
                </form>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
}
