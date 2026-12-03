import { useEffect, useState } from 'react';
import { Button } from '../../components/ui';

export type ManagementPage<T> = { items: T[]; hasNext: boolean };

/** Evita solicitar una página por cada pulsación mientras se escribe. */
export function useManagementSearch(value: string) {
  const [search, setSearch] = useState(value.trim());
  useEffect(() => {
    const timer = window.setTimeout(() => setSearch(value.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [value]);
  return search;
}

export function ManagementPagination({
  page,
  hasNext,
  onChange,
  totals,
  label = 'Paginación',
}: {
  page: number;
  hasNext: boolean;
  onChange: (page: number) => void;
  totals?: { totalItems: number; totalPages: number };
  label?: string;
}) {
  if (!totals && page === 0 && !hasNext) return null;
  return (
    <nav
      className={totals ? 'management-pagination' : 'choice-row items-center'}
      aria-label={label}
    >
      <Button
        type="button"
        variant="outline"
        disabled={page === 0}
        onClick={() => onChange(page - 1)}
      >
        Anterior
      </Button>
      <span aria-live="polite">
        {totals && typeof totals.totalPages === 'number'
          ? `Página ${totals.totalPages === 0 ? 0 : page + 1} de ${totals.totalPages} · ${totals.totalItems} ${totals.totalItems === 1 ? 'cliente' : 'clientes'}`
          : `Página ${page + 1}`}
      </span>
      <Button
        type="button"
        variant="outline"
        disabled={!hasNext}
        onClick={() => onChange(page + 1)}
      >
        Siguiente
      </Button>
    </nav>
  );
}
