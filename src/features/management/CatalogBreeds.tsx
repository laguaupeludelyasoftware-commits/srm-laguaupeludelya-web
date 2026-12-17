import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { SelectField } from '../../components/SelectField';
import { Button, Field, Notice } from '../../components/ui';
import { CatalogWorkspace } from './CatalogWorkspace';
import { CatalogBreedVarieties } from './CatalogBreedVarieties';
import { ManagementPagination, useManagementSearch } from './ManagementPagination';
import { ManagementSearchField } from './ManagementSearchField';
import { ownerRequest } from './OwnerAccess';

type Breed = {
  pets?: number;
  tariffs?: number;
  id: string;
  name: string;
  aliases: string;
  documentedAliases?: string[];
  active: boolean;
  sourceStatus: string | null;
};

const pageSize = 20;
const catalogKey = ['owner-breeds'];
const speciesOptions = ['Perro', 'Gato'].map((value) => ({ value, label: value }));

export function CatalogBreeds({ onClose }: { onClose: () => void }) {
  const queryClient = useQueryClient();
  const [species, setSpecies] = useState('Perro');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(0);
  const [editing, setEditing] = useState<Breed | 'new'>();
  const [showVarieties, setShowVarieties] = useState<Breed>();
  const current = typeof editing === 'object' ? editing : undefined;
  const term = useManagementSearch(search);
  const path = `/api/management/breeds/${encodeURIComponent(species)}`;
  const breeds = useQuery({
    queryKey: [...catalogKey, species, term],
    queryFn: async ({ signal }): Promise<Breed[]> =>
      (await ownerRequest(`${path}?${new URLSearchParams({ q: term })}`, { signal })).json(),
  });
  const save = useMutation({
    mutationFn: async (data: FormData) => {
      await ownerRequest(current ? `${path}/${encodeURIComponent(current.id)}` : path, {
        method: current ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: data.get('name'), aliases: data.get('aliases') }),
      });
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: catalogKey });
      await queryClient.invalidateQueries({ queryKey: ['public-breeds'] });
      setEditing(undefined);
    },
  });
  const changeStatus = useMutation({
    mutationFn: async (breed: Breed) => {
      await ownerRequest(`${path}/${encodeURIComponent(breed.id)}/active?active=${!breed.active}`, {
        method: 'PUT',
      });
    },
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: catalogKey }),
        queryClient.invalidateQueries({ queryKey: ['public-breeds'] }),
      ]),
  });

  const sorted = [...(breeds.data ?? [])].sort((left, right) =>
    left.name.localeCompare(right.name, 'es'),
  );
  const totalItems = sorted?.length ?? 0;
  const totalPages = Math.ceil(totalItems / pageSize);
  const visiblePage = Math.min(page, Math.max(0, totalPages - 1));
  const visible = sorted?.slice(visiblePage * pageSize, (visiblePage + 1) * pageSize);
  const busy = save.isPending || changeStatus.isPending;

  function startEdit(breed: Breed | 'new') {
    save.reset();
    setEditing(breed);
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    save.mutate(new FormData(event.currentTarget));
  }

  if (showVarieties) {
    return (
      <CatalogBreedVarieties
        path={`${path}/${encodeURIComponent(showVarieties.id)}/varieties`}
        breedName={showVarieties.name}
        onClose={() => setShowVarieties(undefined)}
      />
    );
  }

  return (
    <CatalogWorkspace
      title={current ? 'Editar raza' : editing ? 'Nueva raza' : 'Catálogo de razas'}
      backLabel={editing ? 'Volver a razas' : undefined}
      onBack={editing ? () => setEditing(undefined) : onClose}
      busy={busy}
    >
      {editing ? (
        <form className="form-stack" onSubmit={submit}>
          <p className="muted">{species}</p>
          <Field label="Nombre de la raza" htmlFor="breed-name">
            <input
              id="breed-name"
              name="name"
              defaultValue={current?.name}
              maxLength={150}
              required
            />
          </Field>
          <Field
            label="Alias"
            htmlFor="breed-aliases"
            hint="Añade nombres de uso habitual en la peluquería."
          >
            <textarea
              id="breed-aliases"
              name="aliases"
              defaultValue={current?.aliases}
              maxLength={1000}
              rows={3}
            />
          </Field>
          {!!current?.documentedAliases?.length && (
            <p className="muted">Nombres documentados: {current.documentedAliases.join(', ')}</p>
          )}
          {save.isError && <Notice error>{save.error.message}</Notice>}
          <Button type="submit" disabled={busy}>
            Guardar raza
          </Button>
        </form>
      ) : (
        <div className="catalog-extras-list">
          <div className="catalog-extra-actions">
            <ManagementSearchField
              label="Buscar razas"
              placeholder="Buscar por nombre o alias"
              value={search}
              onChange={(value) => {
                setSearch(value);
                setPage(0);
              }}
            />
            <Button type="button" disabled={busy} onClick={() => startEdit('new')}>
              <Plus size={17} aria-hidden="true" /> Nueva raza
            </Button>
          </div>
          <Field label="Especie" htmlFor="breed-species">
            <SelectField
              id="breed-species"
              options={speciesOptions}
              value={species}
              disabled={busy}
              onValueChange={(value) => {
                setSpecies(value);
                setPage(0);
                changeStatus.reset();
              }}
            />
          </Field>
          {breeds.isPending && <p role="status">Cargando razas…</p>}
          {breeds.isError && <Notice error>No se pudo consultar el catálogo de razas.</Notice>}
          {changeStatus.isError && <Notice error>{changeStatus.error.message}</Notice>}
          {breeds.data && !totalItems && (
            <p role="status">No hay razas que coincidan con la búsqueda.</p>
          )}
          {!!visible?.length && (
            <ul className="catalog-tariffs-list" aria-label="Razas del catálogo">
              {visible.map((breed) => (
                <li className="catalog-option-row catalog-tariff" key={breed.id}>
                  <div>
                    <strong>{breed.name}</strong>
                    {breed.aliases && <p className="muted">{breed.aliases}</p>}
                    {!!breed.documentedAliases?.length && (
                      <p className="muted">{breed.documentedAliases.join(', ')}</p>
                    )}
                  </div>
                  <div className="catalog-extra-card-actions">
                    <span className="badge">{breed.active ? 'Activa' : 'Retirada'}</span>
                    {breed.pets != null && (
                      <small>
                        {breed.pets} fichas · {breed.tariffs} tarifas
                      </small>
                    )}
                    {breed.sourceStatus !== 'category' && (
                      <>
                        <Button
                          type="button"
                          size="small"
                          variant="outline"
                          aria-label={`Variedades de ${breed.name}`}
                          disabled={busy}
                          onClick={() => setShowVarieties(breed)}
                        >
                          Variedades
                        </Button>
                        <Button
                          type="button"
                          size="small"
                          variant="outline"
                          aria-label={`Editar ${breed.name}`}
                          disabled={busy}
                          onClick={() => startEdit(breed)}
                        >
                          Editar
                        </Button>
                        <Button
                          type="button"
                          size="small"
                          variant="outline"
                          disabled={busy}
                          aria-label={`${breed.active ? 'Retirar' : 'Recuperar'} ${breed.name}`}
                          onClick={() => {
                            if (
                              !breed.active ||
                              (!breed.pets && !breed.tariffs) ||
                              window.confirm(
                                'Se retirará de las nuevas selecciones. Se conservan las fichas y tarifas existentes. ¿Continuar?',
                              )
                            )
                              changeStatus.mutate(breed);
                          }}
                        >
                          {breed.active ? 'Retirar' : 'Recuperar'}
                        </Button>
                      </>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
          {totalPages > 1 && (
            <ManagementPagination
              label="Páginas de razas"
              itemNames={['raza', 'razas']}
              page={visiblePage}
              hasNext={visiblePage + 1 < totalPages}
              totals={{ totalItems, totalPages }}
              onChange={setPage}
            />
          )}
        </div>
      )}
    </CatalogWorkspace>
  );
}
