import { readAvailability } from '../booking/availability';
import { useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef, useState, type FormEvent } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight, Clock3, PawPrint, Scissors } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import { Button, Field, Notice } from '../../components/ui';
import { bookingModeFor, usePublicBusiness } from '../../data/public-business';
import { initialLandingCopy } from '../../data/landing-copy';
import { addDays, bookingPrice, localDate } from '../../domain/rules';
import { CallSalon, BookingExtras, bookingParams, useBookingQuote } from '../booking/BookingExtras';
import { ManagementPagination } from '../management/ManagementPagination';
import { useClientPets } from './ClientPets';

const bookingSteps = ['Mascota', 'Servicio', 'Tarifa y extras', 'Fecha y hora', 'Resumen'] as const;
const pricingStep = 2;
const timeStep = 3;
const summaryStep = 4;
const servicesPerPage = 4;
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
  publicNote?: string;
  petId?: string;
  serviceId?: string;
  recommendation?: string;
  finalPrice?: number | null;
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
          <strong>
            {visit.finalPrice != null ? 'Presupuesto: ' : ''}
            {bookingPrice(visit.price, visit.priceMax)}
          </strong>
        </div>
        {!!visit.extraNames?.length && <p>Extras: {visit.extraNames.join(', ')}</p>}
        {visit.variantName && <p>Variante: {visit.variantName}</p>}
        {visit.finalPrice != null && <p>Precio final: {bookingPrice(visit.finalPrice, null)}</p>}
        {visit.recommendation && <p>Recomendaciones: {visit.recommendation}</p>}
        {visit.publicNote && <p>{visit.publicNote}</p>}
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
  const [historyPet, setHistoryPet] = useState('');
  const [historyStatus, setHistoryStatus] = useState('');
  const [petId, setPet] = useState(params.get('mascota') ?? '');
  const [serviceId, setService] = useState(params.get('servicio') ?? '');
  const [extraIds, setExtras] = useState<string[]>([]);
  const [hasKnots, setHasKnots] = useState(false);
  const [date, setDate] = useState('');
  const today = madridDate.format(new Date());
  const [weekStart, setWeekStart] = useState(today);
  const [step, setStep] = useState(0);
  const [servicePage, setServicePage] = useState<number>();
  const stepHeading = useRef<HTMLHeadingElement>(null);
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
  const selected = pet ? services?.find((entry) => entry.id === serviceId) : undefined;
  const serviceCount = services?.length ?? 0;
  const totalServicePages = Math.ceil(serviceCount / servicesPerPage);
  const selectedServiceIndex = services?.findIndex((service) => service.id === selected?.id) ?? -1;
  const currentServicePage = Math.min(
    servicePage ?? Math.floor(Math.max(0, selectedServiceIndex) / servicesPerPage),
    Math.max(0, totalServicePages - 1),
  );
  const pageServices = services?.slice(
    currentServicePage * servicesPerPage,
    (currentServicePage + 1) * servicesPerPage,
  );
  const phoneServices = pet
    ? business.data?.services.filter(
        (service) =>
          service.species.includes(pet.species) &&
          bookingModeFor(service, pet.species) === 'CONTACT',
      )
    : [];
  const canQuote = !showingVisits && emailVerified && !!(pet && selected);
  const quote = useBookingQuote(
    url,
    token,
    bookingParams({ petId, serviceId, ...(date ? { date } : {}) }, extraIds, hasKnots),
    canQuote,
  );
  const days = Array.from({ length: 7 }, (_, index) => addDays(weekStart, index));
  const canCheckAvailability =
    !showingVisits && !bookingBlocked && canQuote && quote.isSuccess && !quote.isPlaceholderData;
  const currentQuote = canCheckAvailability && !quote.isFetching ? quote.data : undefined;
  const skipPricing = !!(
    quote.data &&
    !quote.data.appliedTariff &&
    !quote.data.variantName &&
    !quote.data.availableExtras.length &&
    !quote.data.knotMinutes
  );
  const visibleSteps = bookingSteps
    .map((label, index) => ({ label, index }))
    .filter(({ index }) => index !== pricingStep || !skipPricing);
  const requiresApproval =
    quote.data?.requiresApproval ??
    (pet && selected && bookingModeFor(selected, pet.species) === 'APPROVAL');
  const availability = useQueries({
    queries: days.map((day) => ({
      queryKey: ['online-booking-slots', token, petId, serviceId, day, extraIds, hasKnots],
      enabled: step >= timeStep && canCheckAvailability && day >= today,
      gcTime: 0,
      retry: false,
      queryFn: async ({ signal }) => {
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
        return readAvailability(result);
      },
    })),
  });
  const slots = availability[days.indexOf(date)];
  const availableStart = !!(
    slots?.data?.starts?.includes(start) &&
    !slots.isFetching &&
    !slots.isError &&
    date >= today
  );
  const availabilityError =
    slots?.error ??
    (!availability.some((day) => day.isSuccess || day.isFetching)
      ? availability.find((day) => day.isError)?.error
      : null);
  const canConfirm = !!(currentQuote && availableStart && !pending);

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
      if (result.status === 422)
        throw new Error('Consulta con Nazaret para confirmar la tarifa de esta mascota.');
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
      if (!visitId) {
        setStep(0);
        setParams(visitsParams, { replace: true });
      }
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
    if (step === summaryStep && canConfirm) void update();
  }

  function goToStep(next: number) {
    setStep(next);
    requestAnimationFrame(() => stepHeading.current?.focus());
  }

  function clearOptions() {
    setExtras([]);
    setHasKnots(false);
    setStart('');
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
    const filteredHistory = history.filter(
      (v) =>
        (!historyPet || (v.petId ?? v.petName) === historyPet) &&
        (!historyStatus || v.status === historyStatus),
    );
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
        {visits.isSuccess && (
          <section
            className="client-visit-list client-visit-history"
            aria-labelledby="visit-history-heading"
          >
            <h2 id="visit-history-heading">Historial</h2>
            {!history.length ? (
              <p>Aún no hay citas en tu historial.</p>
            ) : (
              <>
                <div className="form-grid">
                  <label>
                    Mascota
                    <select value={historyPet} onChange={(e) => setHistoryPet(e.target.value)}>
                      <option value="">Todas las mascotas</option>
                      {Array.from(
                        new Map(history.map((v) => [v.petId ?? v.petName, v.petName])),
                      ).map(([id, name]) => (
                        <option key={id} value={id}>
                          {name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Estado
                    <select
                      value={historyStatus}
                      onChange={(e) => setHistoryStatus(e.target.value)}
                    >
                      <option value="">Todos los estados</option>
                      {Array.from(new Set(history.map((v) => v.status))).map((status) => (
                        <option key={status} value={status}>
                          {status === 'REJECTED' ? 'Cancelada por el local' : visitLabels[status]}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                {filteredHistory.length === 0 && <p>No hay citas con estos filtros.</p>}
                {filteredHistory.map((visit) => (
                  <div key={visit.id}>
                    {renderVisit(visit)}
                    {visit.petId && visit.serviceId && (
                      <Button
                        variant="outline"
                        type="button"
                        onClick={() => {
                          setServicePage(undefined);
                          setWeekStart(today);
                          setCancelId('');
                          setMessage('');
                          setError('');
                          setPet(visit.petId!);
                          setService(visit.serviceId!);
                          setExtras([]);
                          setHasKnots(false);
                          setDate('');
                          setStart('');
                          setStep(0);
                          setParams({ mascota: visit.petId!, servicio: visit.serviceId! });
                        }}
                      >
                        Volver a reservar
                      </Button>
                    )}
                  </div>
                ))}
              </>
            )}
          </section>
        )}
      </div>
    );
  }

  return (
    <div className="panel settings-panel booking-wizard">
      <header className="booking-wizard-heading">
        <h1>Solicitar cita</h1>
        {navigation}
      </header>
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
              {pets.isError && (
                <Button onClick={() => void pets.refetch()}>Reintentar mascotas</Button>
              )}
              {business.isError && (
                <Button onClick={() => void business.refetch()}>Reintentar servicios</Button>
              )}
              {pets.data?.length === 0 && (
                <Notice>
                  Para reservar necesitas una mascota en tu cuenta.{' '}
                  <Link to="/mi-espacio">Ir a Mi perfil</Link>
                </Notice>
              )}
              {pets.data && pets.data.length > 0 && (
                <form className="booking-wizard-form" onSubmit={submit}>
                  <ol className="booking-wizard-progress" aria-label="Pasos de la reserva">
                    {visibleSteps.map(({ label, index }, position) => (
                      <li key={label} aria-current={index === step ? 'step' : undefined}>
                        <span aria-hidden="true">{position + 1}</span> {label}
                      </li>
                    ))}
                  </ol>
                  <section
                    className={
                      step === summaryStep ? 'booking-wizard-summary' : 'booking-wizard-step'
                    }
                    aria-labelledby="booking-step-heading"
                  >
                    <h2 id="booking-step-heading" ref={stepHeading} tabIndex={-1}>
                      {bookingSteps[step]}
                    </h2>
                    {step === 0 && (
                      <fieldset className="booking-options">
                        <legend>¿Para quién es la cita?</legend>
                        {pets.data.map((entry) => (
                          <label key={entry.id} className="booking-option">
                            <input
                              type="radio"
                              name="online-pet"
                              checked={petId === entry.id}
                              onChange={() => {
                                setPet(entry.id);
                                setServicePage(undefined);
                                clearOptions();
                              }}
                            />
                            <PawPrint size={21} aria-hidden="true" />
                            <span>
                              <strong>{entry.name}</strong>
                              <small>
                                {[entry.species, entry.breed, entry.weight && `${entry.weight} kg`]
                                  .filter(Boolean)
                                  .join(' · ')}
                              </small>
                            </span>
                          </label>
                        ))}
                      </fieldset>
                    )}
                    {step === 1 && (
                      <>
                        {business.isPending && <p role="status">Cargando servicios…</p>}
                        {!!services?.length && (
                          <fieldset className="booking-options booking-service-options">
                            <legend>¿Qué servicio necesitas?</legend>
                            {pageServices?.map((service) => (
                              <label key={service.id} className="booking-option">
                                <input
                                  type="radio"
                                  name="online-service"
                                  checked={serviceId === service.id}
                                  onChange={() => {
                                    setService(service.id);
                                    clearOptions();
                                  }}
                                />
                                <Scissors size={21} aria-hidden="true" />
                                <span>
                                  <strong>{service.name}</strong>
                                  {service.iguala && (
                                    <small>
                                      Iguala · Precio frecuente hasta {service.maintenanceDays} días
                                      después de la última sesión realizada. El importe se actualiza
                                      al elegir fecha.
                                    </small>
                                  )}
                                  {service.description && <small>{service.description}</small>}
                                </span>
                              </label>
                            ))}
                          </fieldset>
                        )}
                        {totalServicePages > 1 && (
                          <ManagementPagination
                            page={currentServicePage}
                            hasNext={currentServicePage + 1 < totalServicePages}
                            onChange={setServicePage}
                            totals={{ totalItems: serviceCount, totalPages: totalServicePages }}
                            label="Páginas de servicios"
                            itemNames={['servicio', 'servicios']}
                          />
                        )}
                        {services?.length === 0 && (
                          <p>No hay servicios disponibles para reservar online para {pet?.name}.</p>
                        )}
                        {!selected && !!phoneServices?.length && (
                          <Notice>
                            Reserva por teléfono para{' '}
                            {phoneServices.map((service) => service.name).join(', ')}. <CallSalon />
                          </Notice>
                        )}
                      </>
                    )}
                    {step === pricingStep && pet && selected && (
                      <p className="muted">
                        {selected.name} · {pet.name}
                      </p>
                    )}
                    {(step === pricingStep || (step === 1 && (!quote.data || quote.isError))) &&
                      canQuote &&
                      pet && (
                        <BookingExtras
                          quote={quote}
                          customerPet={pet.name}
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
                    {step === timeStep && (
                      <div className="online-calendar">
                        {(skipPricing || selected?.iguala) && currentQuote && (
                          <p>
                            <strong>
                              {selected?.iguala ? 'Precio de la iguala' : 'Precio base'}
                            </strong>{' '}
                            · {bookingPrice(currentQuote.price, currentQuote.priceMax)}
                            {' · '}
                            {currentQuote.duration} min{' '}
                            {selected?.iguala && (
                              <span>
                                {' '}
                                · {currentQuote.variantName}. Solo cuentan las sesiones realizadas.
                                Si mantienes la continuidad, actualizaremos el precio de las
                                reservas anticipadas.
                              </span>
                            )}
                          </p>
                        )}
                        <p>
                          Mostramos los huecos libres de la agenda para este servicio. Hora de
                          Madrid.
                        </p>
                        <Field label="Fecha" htmlFor="online-date">
                          <input
                            id="online-date"
                            type="date"
                            min={today}
                            disabled={!canCheckAvailability || pending}
                            value={date}
                            onChange={(event) => {
                              const next = event.target.value;
                              setDate(next);
                              if (next >= today && !days.includes(next)) setWeekStart(next);
                              setStart('');
                            }}
                          />
                        </Field>
                        {!currentQuote && quote.isError && (
                          <Notice error>{quote.error.message}</Notice>
                        )}
                        {canCheckAvailability && (
                          <>
                            <div className="online-calendar-heading">
                              <Button
                                type="button"
                                variant="outline"
                                size="small"
                                aria-label="Semana anterior"
                                disabled={weekStart <= today || pending}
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
                                disabled={pending}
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
                                  daySlots.isSuccess &&
                                  daySlots.data?.starts.length > 0 &&
                                  day >= today;
                                const dayLabel = fullDay.format(localDate(day, '12:00'));
                                return (
                                  <button
                                    key={day}
                                    type="button"
                                    disabled={!available || pending}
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
                            {availabilityError && (
                              <Notice error>{availabilityError.message}</Notice>
                            )}
                            {date && slots?.isSuccess && !slots.data?.starts.length && (
                              <p>No quedan huecos para esta fecha.</p>
                            )}
                            {!date &&
                              availability.every(
                                (day) => day.isSuccess && !day.data.starts.length,
                              ) && (
                                <p>
                                  No quedan huecos en estos días. Prueba con la semana siguiente.
                                </p>
                              )}
                            {!!slots?.data?.starts?.length && !slots.isError && (
                              <fieldset
                                className="online-calendar-times"
                                disabled={slots.isFetching || pending}
                              >
                                <legend>Horas disponibles</legend>
                                <div>
                                  {slots.data.starts.map((slot) => (
                                    <label key={slot}>
                                      <input
                                        type="radio"
                                        name="online-time"
                                        checked={start === slot}
                                        onChange={() => setStart(slot)}
                                      />
                                      <span>
                                        {slot.slice(11, 16)}
                                        {slots.data?.recommended.includes(slot.slice(11, 16)) && (
                                          <small style={{ display: 'block' }}>Recomendada</small>
                                        )}
                                      </span>
                                    </label>
                                  ))}
                                </div>
                              </fieldset>
                            )}
                          </>
                        )}
                      </div>
                    )}
                    {step === summaryStep && pet && selected && currentQuote && availableStart && (
                      <dl>
                        <div>
                          <dt>Mascota</dt>
                          <dd>{pet.name}</dd>
                          <dd>
                            <button type="button" disabled={pending} onClick={() => goToStep(0)}>
                              Cambiar mascota
                            </button>
                          </dd>
                        </div>
                        <div>
                          <dt>Servicio</dt>
                          <dd>{selected.name}</dd>
                          <dd>
                            <button type="button" disabled={pending} onClick={() => goToStep(1)}>
                              Cambiar servicio
                            </button>
                          </dd>
                        </div>
                        <div>
                          <dt>Tarifa y extras</dt>
                          <dd>
                            {currentQuote.appliedTariff?.name ??
                              currentQuote.variantName ??
                              'Precio base del servicio'}
                          </dd>
                          {currentQuote.availableExtras
                            .filter((extra) => extraIds.includes(extra.id))
                            .map((extra) => (
                              <dd key={extra.id}>{extra.name}</dd>
                            ))}
                          {hasKnots && <dd>Con aviso de nudos</dd>}
                          {!extraIds.length && !hasKnots && <dd>Sin extras</dd>}
                          {!skipPricing && (
                            <dd>
                              <button
                                type="button"
                                disabled={pending}
                                onClick={() => goToStep(pricingStep)}
                              >
                                Revisar tarifa y extras
                              </button>
                            </dd>
                          )}
                        </div>
                        <div>
                          <dt>Fecha y hora</dt>
                          <dd>
                            {fullDay.format(localDate(date, '12:00'))} · {start.slice(11, 16)}
                          </dd>
                        </div>
                        <div className="booking-wizard-summary-total">
                          <dt>Total orientativo</dt>
                          <dd>
                            <strong>
                              {bookingPrice(currentQuote.price, currentQuote.priceMax)}
                            </strong>{' '}
                            · {currentQuote.duration} min
                          </dd>
                        </div>
                      </dl>
                    )}
                    {step === summaryStep &&
                      !canConfirm &&
                      !pending &&
                      (quote.isFetching || slots?.isFetching ? (
                        <p role="status">Comprobando el precio y la disponibilidad…</p>
                      ) : (
                        <Notice error>
                          {quote.error?.message ??
                            availabilityError?.message ??
                            'El hueco ya no está disponible. Vuelve a elegir una hora.'}
                        </Notice>
                      ))}
                  </section>
                  <div className="booking-wizard-actions">
                    {step > 0 && (
                      <Button
                        type="button"
                        variant="outline"
                        disabled={pending}
                        onClick={() => goToStep(step === timeStep && skipPricing ? 1 : step - 1)}
                      >
                        Atrás
                      </Button>
                    )}
                    {step < summaryStep ? (
                      <Button
                        key="continue"
                        type="button"
                        disabled={
                          step === timeStep ? !canConfirm : step === 0 ? !pet : !currentQuote
                        }
                        onClick={() => goToStep(step === 1 && skipPricing ? timeStep : step + 1)}
                      >
                        Continuar
                      </Button>
                    ) : (
                      <Button key="confirm" type="submit" disabled={!canConfirm}>
                        {requiresApproval ? 'Solicitar cita' : 'Confirmar cita'}
                      </Button>
                    )}
                  </div>
                </form>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
}
