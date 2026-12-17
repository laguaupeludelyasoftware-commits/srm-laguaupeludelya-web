import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Button, Field, Notice } from '../../components/ui';
import { CatalogWorkspace } from './CatalogWorkspace';
import { ownerRequest } from './OwnerAccess';

type Variety = {
  id: string;
  name: string;
  aliases: string;
  active: boolean;
  pets: number;
  tariffs: number;
};

export function CatalogBreedVarieties({
  path,
  breedName,
  onClose,
}: {
  path: string;
  breedName: string;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState<Variety | 'new'>();
  const current = typeof editing === 'object' ? editing : undefined;
  const queryKey = ['owner-breed-varieties', path];
  const varieties = useQuery({
    queryKey,
    queryFn: async ({ signal }): Promise<Variety[]> =>
      (await ownerRequest(path, { signal })).json(),
  });
  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey }),
      queryClient.invalidateQueries({ queryKey: ['owner-breeds'] }),
      queryClient.invalidateQueries({ queryKey: ['public-breeds'] }),
    ]);
  const save = useMutation({
    mutationFn: async (data: FormData) => {
      await ownerRequest(current ? `${path}/${encodeURIComponent(current.id)}` : path, {
        method: current ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: data.get('name'), aliases: data.get('aliases') }),
      });
    },
    onSuccess: async () => {
      await refresh();
      setEditing(undefined);
    },
  });
  const status = useMutation({
    mutationFn: async (variety: Variety) => {
      await ownerRequest(
        `${path}/${encodeURIComponent(variety.id)}/active?active=${!variety.active}`,
        {
          method: 'PUT',
        },
      );
    },
    onSuccess: refresh,
  });
  const busy = save.isPending || status.isPending;

  function edit(item: Variety | 'new') {
    save.reset();
    setEditing(item);
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    save.mutate(new FormData(event.currentTarget));
  }

  return (
    <CatalogWorkspace
      title={
        current ? 'Editar variedad' : editing ? 'Nueva variedad' : `Variedades de ${breedName}`
      }
      backLabel={editing ? 'Volver a variedades' : 'Volver a razas'}
      onBack={editing ? () => setEditing(undefined) : onClose}
      busy={busy}
    >
      {editing ? (
        <form className="form-stack" onSubmit={submit}>
          <p className="muted">{breedName}</p>
          <Field label="Nombre de la variedad" htmlFor="variety-name">
            <input
              id="variety-name"
              name="name"
              defaultValue={current?.name}
              maxLength={150}
              required
            />
          </Field>
          <Field label="Alias" htmlFor="variety-aliases">
            <textarea
              id="variety-aliases"
              name="aliases"
              defaultValue={current?.aliases}
              maxLength={1000}
              rows={3}
            />
          </Field>
          {save.isError && <Notice error>{save.error.message}</Notice>}
          <Button type="submit" disabled={busy}>
            Guardar variedad
          </Button>
        </form>
      ) : (
        <div className="catalog-extras-list">
          <div className="catalog-extra-actions">
            <Button type="button" disabled={busy} onClick={() => edit('new')}>
              Nueva variedad
            </Button>
          </div>
          {varieties.isPending && <p role="status">Cargando variedades…</p>}
          {varieties.isError && <Notice error>No se pudieron consultar las variedades.</Notice>}
          {status.isError && <Notice error>{status.error.message}</Notice>}
          {varieties.data?.length === 0 && <p>No hay variedades configuradas para esta raza.</p>}
          {!!varieties.data?.length && (
            <ul className="catalog-tariffs-list" aria-label="Variedades de la raza">
              {varieties.data.map((variety) => (
                <li className="catalog-option-row catalog-tariff" key={variety.id}>
                  <div>
                    <strong>{variety.name}</strong>
                    <small>Fichas vinculadas: {variety.pets}</small>
                    <small>Tarifas vinculadas: {variety.tariffs ?? 0}</small>
                    {variety.aliases && <p className="muted">{variety.aliases}</p>}
                  </div>
                  <div className="catalog-extra-card-actions">
                    <span className="badge">{variety.active ? 'Activa' : 'Retirada'}</span>
                    <Button
                      type="button"
                      size="small"
                      variant="outline"
                      aria-label={`Editar ${variety.name}`}
                      disabled={busy}
                      onClick={() => edit(variety)}
                    >
                      Editar
                    </Button>
                    <Button
                      type="button"
                      size="small"
                      variant="outline"
                      aria-label={`${variety.active ? 'Retirar' : 'Recuperar'} ${variety.name}`}
                      disabled={busy}
                      onClick={() => {
                        if (
                          variety.active &&
                          (variety.pets > 0 || variety.tariffs > 0) &&
                          !window.confirm(
                            `Fichas vinculadas: ${variety.pets}. Tarifas: ${variety.tariffs ?? 0}. Conservarán esta variedad, pero dejará de ofrecerse en nuevas selecciones. ¿Retirar ${variety.name}?`,
                          )
                        )
                          return;
                        status.mutate(variety);
                      }}
                    >
                      {variety.active ? 'Retirar' : 'Recuperar'}
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </CatalogWorkspace>
  );
}
