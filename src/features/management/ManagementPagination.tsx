import { useEffect, useState } from 'react';
import { Button } from '../../components/ui';

export type ManagementPage<T> = {
  items: T[];
  hasNext: boolean;
  totalItems: number;
  totalPages: number;
};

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
  label,
  itemNames,
}: {
  page: number;
  hasNext: boolean;
  onChange: (page: number) => void;
  totals: Pick<ManagementPage<unknown>, 'totalItems' | 'totalPages'>;
  label: string;
  itemNames: readonly [singular: string, plural: string];
}) {
  return (
    <nav className="management-pagination" aria-label={label}>
      <Button
        type="button"
        variant="outline"
        disabled={page === 0}
        onClick={() => onChange(page - 1)}
      >
        Anterior
      </Button>
      <span aria-live="polite">
        {typeof totals.totalPages === 'number'
          ? `Página ${totals.totalPages === 0 ? 0 : page + 1} de ${totals.totalPages} · ${totals.totalItems} ${itemNames[totals.totalItems === 1 ? 0 : 1]}`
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
