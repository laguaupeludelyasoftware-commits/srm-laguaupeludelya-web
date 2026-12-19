import { useQuery } from '@tanstack/react-query';
import { Check, Clock3, PawPrint, Plus } from 'lucide-react';
import type { ReactNode } from 'react';
import { usePublicBusiness } from '../../data/public-business';
export function CallSalon() {
  const phone = usePublicBusiness().data?.contact?.phone;
  return phone ? (
    <a className="inline-link" href={'tel:' + phone.replace(/[^+0-9]/g, '')}>
      Llamar a la peluquería
    </a>
  ) : (
    <a href="/#contacto">Consultar con Nazaret</a>
  );
}
import { Button, Notice } from '../../components/ui';
import { bookingPrice, euros } from '../../domain/rules';

export type Extra = { id: string; name: string; price: number; duration: number; active: boolean };
type Quote = {
  price: number;
  priceMax?: number | null;
  variantName?: string | null;
  appliedTariff?: { name: string; price: number; priceMax: number | null; duration: number } | null;
  duration: number;
  knotMinutes?: number;
  requiresApproval?: boolean;
  maintenanceUntil?: string | null;
  availableExtras: Extra[];
};

class BookingNeedsReview extends Error {}

export function bookingParams(values: Record<string, string>, extras: string[], hasKnots = false) {
  const params = new URLSearchParams(values);
  extras.forEach((id) => params.append('extraIds', id));
  if (hasKnots) params.set('hasKnots', 'true');
  return params;
}

export function useBookingQuote(
  path: string,
  token: string | null,
  params: URLSearchParams,
  enabled: boolean,
) {
  const selection = new URLSearchParams(params);
  selection.delete('extraIds');
  selection.delete('hasKnots');
  const serviceKey = selection.toString();
  return useQuery<Quote>({
    queryKey: ['booking-quote', path, token, serviceKey, params.toString()],
    enabled,
    gcTime: 0,
    retry: false,
    placeholderData: (previous, query) =>
      query?.queryKey[3] === serviceKey ? previous : undefined,
    queryFn: async ({ signal }): Promise<Quote> => {
      const response = await fetch(`${path}/quote?${params}`, {
        signal,
        headers: { Authorization: `Bearer ${token}` },
      });
      if (response.status === 422) {
        const detail = await response.json().catch(() => null);
        throw new BookingNeedsReview(
          detail?.message ?? 'No hay una tarifa disponible para esta mascota.',
        );
      }
      if (!response.ok) throw new Error('No se pudo calcular el precio y la duración.');
      return response.json();
    },
  });
}

export function BookingExtras({
  quote,
  selected,
  onChange,
  hasKnots,
  onKnotsChange,
  customerPet,
}: {
  quote: ReturnType<typeof useBookingQuote>;
  selected: string[];
  onChange: (ids: string[]) => void;
  hasKnots: boolean;
  onKnotsChange: (checked: boolean) => void;
  customerPet?: string;
}) {
  if (quote.error instanceof BookingNeedsReview) {
    return (
      <Notice>
        {quote.error.message} {customerPet !== undefined && <CallSalon />}
      </Notice>
    );
  }
  if (quote.isError)
    return (
      <>
        <Notice error>{quote.error.message}</Notice>
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            if (hasKnots) onKnotsChange(false);
            else if (selected.length) onChange([]);
            else void quote.refetch();
          }}
        >
          {hasKnots
            ? 'Quitar aviso de nudos y recalcular'
            : selected.length
              ? 'Quitar extras y recalcular'
              : 'Reintentar cálculo'}
        </Button>
      </>
    );
  if (!quote.data) return <p role="status">Calculando precio y duración…</p>;
  const tariff = quote.data.appliedTariff;
  const toggleExtra = (id: string, checked: boolean) =>
    onChange(checked ? [...selected, id] : selected.filter((item) => item !== id));

  if (customerPet !== undefined) {
    const { data } = quote;
    return (
      <div className="customer-booking-pricing">
        <div className="customer-booking-tariff">
          <PawPrint size={21} aria-hidden="true" />
          <div>
            <span>{tariff || data.variantName ? 'Tarifa aplicada' : 'Tarifa del servicio'}</span>
            <strong>{tariff?.name ?? data.variantName ?? 'Precio base del servicio'}</strong>
          </div>
          {tariff && (
            <div className="customer-booking-tariff-values">
              <strong>{bookingPrice(tariff.price, tariff.priceMax)}</strong>
              <span>{tariff.duration} min</span>
            </div>
          )}
        </div>
        {(data.availableExtras.length > 0 || !!data.knotMinutes) && (
          <div className="customer-booking-options">
            {data.availableExtras.length > 0 && (
              <fieldset className="customer-booking-extras">
                <legend>Extras opcionales</legend>
                {data.availableExtras.map((extra) => (
                  <CustomerBookingOption
                    key={extra.id}
                    name={extra.name}
                    checked={selected.includes(extra.id)}
                    onChange={(checked) => toggleExtra(extra.id, checked)}
                  >
                    <span>+{euros(extra.price)}</span>
                    {extra.duration > 0 && <span>+{extra.duration} min</span>}
                  </CustomerBookingOption>
                ))}
              </fieldset>
            )}
            {!!data.knotMinutes && (
              <div className="customer-booking-knots">
                <CustomerBookingOption
                  name={`Avisar de que ${customerPet} tiene nudos`}
                  checked={hasKnots}
                  onChange={onKnotsChange}
                  isNotice
                >
                  <span>+{data.knotMinutes} min</span>
                </CustomerBookingOption>
                {hasKnots && (
                  <p className="muted">
                    Nazaret valorará en el local si corresponde un suplemento.
                  </p>
                )}
              </div>
            )}
          </div>
        )}
        <div className="customer-booking-total" role="status">
          {quote.isPlaceholderData ? (
            <p>Recalculando precio y duración…</p>
          ) : (
            <>
              <div>
                <span>Total orientativo</span>
                <strong>{bookingPrice(data.price, data.priceMax)}</strong>
              </div>
              <div>
                <span>Duración estimada</span>
                <strong>
                  <Clock3 size={17} aria-hidden="true" /> {data.duration} min
                </strong>
              </div>
            </>
          )}
        </div>
      </div>
    );
  }
  return (
    <>
      {tariff ? (
        <div className="booking-applied-tariff">
          <strong>Tarifa aplicada</strong>
          <span>{tariff.name}</span>
          <span>
            {bookingPrice(tariff.price, tariff.priceMax)} · {tariff.duration} min
          </span>
        </div>
      ) : (
        quote.data.variantName && <p>Variante aplicada: {quote.data.variantName}</p>
      )}
      {!!quote.data.knotMinutes && (
        <div>
          <label className="checkbox-line">
            <input
              type="checkbox"
              checked={hasKnots}
              onChange={(event) => onKnotsChange(event.target.checked)}
            />
            ¿Tu perro tiene nudos? · +{quote.data.knotMinutes} min
          </label>
          {hasKnots && <p>Nazaret valorará en el local si corresponde un suplemento.</p>}
        </div>
      )}
      {quote.data.availableExtras.length > 0 && (
        <fieldset>
          <legend>Extras opcionales</legend>
          {quote.data.availableExtras.map((extra) => (
            <label key={extra.id} className="checkbox-line">
              <input
                type="checkbox"
                checked={selected.includes(extra.id)}
                onChange={(event) => toggleExtra(extra.id, event.target.checked)}
              />
              {extra.name} · {euros(extra.price)}
              {extra.duration > 0 && ` · +${extra.duration} min`}
            </label>
          ))}
        </fieldset>
      )}
      <p aria-live="polite">
        {quote.isPlaceholderData
          ? 'Recalculando precio y duración…'
          : `Total orientativo: ${bookingPrice(quote.data.price, quote.data.priceMax)} · ${quote.data.duration} min`}
      </p>
    </>
  );
}

function CustomerBookingOption({
  name,
  checked,
  onChange,
  children,
  isNotice = false,
}: {
  name: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  children: ReactNode;
  isNotice?: boolean;
}) {
  const ActionIcon = checked ? Check : Plus;
  const action = isNotice ? (checked ? 'Avisado' : 'Avisar') : checked ? 'Añadido' : 'Añadir';
  return (
    <label className="customer-booking-option">
      <input
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
      />
      <span className="customer-booking-option-copy">
        <strong>{name}</strong>
        <span className="customer-booking-option-values">{children}</span>
      </span>
      <span className="customer-booking-option-action" aria-hidden="true">
        <ActionIcon size={16} /> {action}
      </span>
    </label>
  );
}
