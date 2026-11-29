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
}: {
  page: number;
  hasNext: boolean;
  onChange: (page: number) => void;
}) {
  if (page === 0 && !hasNext) return null;
  return (
    <nav className="choice-row" aria-label="Paginación">
      <Button
        type="button"
        variant="outline"
        disabled={page === 0}
        onClick={() => onChange(page - 1)}
      >
        Anterior
      </Button>
      <span aria-live="polite">Página {page + 1}</span>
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
