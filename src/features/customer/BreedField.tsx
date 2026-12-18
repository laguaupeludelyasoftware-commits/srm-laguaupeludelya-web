import { useState, useId } from 'react';
import { useQueries } from '@tanstack/react-query';
import { Field } from '../../components/ui';

type Option = {
  id: string;
  name: string;
  aliases: string;
  varieties: string[];
  varietyIds: string[];
};
function normalize(text: string) {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}
export function BreedField({
  species,
  initial = '',
  varietyId,
  breedId,
  tariff = false,
  sample = false,
  onSelect,
}: {
  species: string[];
  initial?: string;
  varietyId?: string;
  breedId?: string;
  tariff?: boolean;
  sample?: boolean;
  onSelect?: () => void;
}) {
  const id = useId();
  const [value, setValue] = useState(initial);
  const [show, setShow] = useState(false);
  const [cursor, setCursor] = useState(-1);
  const results = useQueries({
    queries: species.map((name) => ({
      queryKey: ['public-breeds', name, 'details'],
      retry: false,
      staleTime: 60000,
      queryFn: async ({ signal }): Promise<Option[]> => {
        const response = await fetch(
          '/api/public/breeds/' + encodeURIComponent(name) + '?details=true',
          { signal },
        );
        if (!response.ok) throw Error();
        return response.json();
      },
    })),
  });
  const all = results
    .flatMap((r) => r.data ?? [])
    .sort((a, b) => a.name.localeCompare(b.name, 'es'));
  const selected = all.find((o) => o.name === value);
  const text = normalize(value);
  const special = ['Mestizo', 'Otra raza', 'Desconocida'];
  const invalid =
    !!value && !selected && !special.includes(value) && !(breedId && value === initial);
  const choices = Array.from(
    new Set([
      ...special.filter((n) => normalize(n).includes(text)),
      ...all
        .filter((o) => normalize([o.name, o.aliases, ...o.varieties].join(' ')).includes(text))
        .map((o) => o.name),
    ]),
  ).slice(0, 40);
  function choose(name: string) {
    onSelect?.();
    setValue(name);
    setShow(false);
    setCursor(-1);
  }
  return (
    <div style={{ position: 'relative' }}>
      <Field
        label={sample ? 'Raza de prueba' : 'Raza'}
        htmlFor={id}
        hint={
          tariff
            ? 'Elige una raza y, si procede, su variedad. La última selección también se guarda.'
            : 'Busca por nombre o alias y elige una raza de la lista.'
        }
      >
        <input
          ref={(input) => {
            input?.setCustomValidity(invalid ? 'Selecciona una raza de la lista.' : '');
          }}
          aria-invalid={invalid && !show}
          id={id}
          name={sample ? 'sampleBreed' : 'breed'}
          role="combobox"
          aria-expanded={show}
          aria-controls={id + '-options'}
          aria-autocomplete="list"
          aria-activedescendant={show && cursor >= 0 ? id + '-' + cursor : undefined}
          autoComplete="off"
          maxLength={80}
          required={!tariff && !sample}
          value={value}
          onFocus={() => setShow(true)}
          onBlur={() => setShow(false)}
          onChange={(e) => {
            setValue(e.target.value);
            setShow(!special.includes(e.target.value));
            setCursor(-1);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape' && show) {
              e.stopPropagation();
              setShow(false);
            }
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault();
              setShow(true);
              const next = Math.max(
                0,
                Math.min(choices.length - 1, cursor + (e.key === 'ArrowDown' ? 1 : -1)),
              );
              setCursor(next);
              document.getElementById(id + '-' + next)?.scrollIntoView({ block: 'nearest' });
            }
            if (e.key === 'Enter' && show && choices[cursor]) {
              e.preventDefault();
              choose(choices[cursor]);
            }
          }}
        />
        <div id={id + '-options'} role="listbox" hidden={!show} className="breed-results">
          {show &&
            choices.map((name, i) => (
              <div
                id={id + '-' + i}
                key={name}
                role="option"
                aria-selected={cursor === i}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => choose(name)}
              >
                {name}
              </div>
            ))}
        </div>
        {show && results.some((r) => r.isPending) && <small role="status">Cargando razas…</small>}
        {show && !choices.length && results.every((r) => r.isSuccess) && (
          <small role="status">Sin coincidencias. Prueba con otro nombre.</small>
        )}
        {!show && invalid && <small role="alert">Selecciona una raza de la lista.</small>}
        {results.some((r) => r.isError) && (
          <small>
            No se pudo cargar el catálogo.{' '}
            <button type="button" onClick={() => results.forEach((r) => void r.refetch())}>
              Reintentar
            </button>
          </small>
        )}
      </Field>
      {
        <>
          <input
            type="hidden"
            name={sample ? 'sampleBreedId' : 'breedId'}
            value={selected?.id ?? (value === initial ? breedId : '') ?? ''}
          />
          {selected?.varieties.length ? (
            <label>
              {sample ? 'Variedad de prueba' : 'Variedad'}
              <select
                key={selected.id}
                name={sample ? 'sampleVarietyId' : 'varietyId'}
                defaultValue={initial === value ? varietyId : ''}
              >
                <option value="">Sin especificar</option>
                {initial === value && varietyId && !selected.varietyIds.includes(varietyId) && (
                  <option value={varietyId}>Conservar la variedad retirada</option>
                )}
                {selected.varieties.map((v, i) => (
                  <option key={v} value={selected.varietyIds[i]}>
                    {v}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <input
              type="hidden"
              name={sample ? 'sampleVarietyId' : 'varietyId'}
              value={value === initial ? (varietyId ?? '') : ''}
            />
          )}
        </>
      }
    </div>
  );
}
