import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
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
  showContact = false,
}: {
  quote: ReturnType<typeof useBookingQuote>;
  selected: string[];
  onChange: (ids: string[]) => void;
  hasKnots: boolean;
  onKnotsChange: (checked: boolean) => void;
  showContact?: boolean;
}) {
  if (quote.error instanceof BookingNeedsReview) {
    return (
      <Notice>
        {quote.error.message}{' '}
        {showContact && (
          <Link className="inline-link" to="/#contacto">
            Consultar con Nazaret
          </Link>
        )}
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
                onChange={(event) => {
                  onChange(
                    event.target.checked
                      ? [...selected, extra.id]
                      : selected.filter((id) => id !== extra.id),
                  );
                }}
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
