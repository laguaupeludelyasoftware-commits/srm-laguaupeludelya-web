import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Clock3, Pencil, Plus, Sparkles, Trash2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Button, EmptyState, Field, Modal, Notice } from '../../components/ui';
import { CatalogWorkspace } from './CatalogWorkspace';
import { ManagementSearchField, normalizeManagementSearch } from './ManagementSearchField';
import { euros } from '../../domain/rules';
import type { Extra } from '../booking/BookingExtras';
import { ownerRequest } from './OwnerAccess';

const path = '/api/management/extras';
const extrasKey = ['owner-catalog-extras'];
type ManagedExtra = Extra & { availableOnline?: boolean; availableManual?: boolean };
type AffectedAppointment = { id: string; startsAt: string; petName: string; hasEmail: boolean };
const impactDate = new Intl.DateTimeFormat('es-ES', { dateStyle: 'medium', timeStyle: 'short' });

export function useCatalogExtras(enabled = true) {
  return useQuery({
    queryKey: extrasKey,
    enabled,
    queryFn: async ({ signal }): Promise<ManagedExtra[]> =>
      (await ownerRequest(path, { signal })).json(),
  });
}

export function CatalogExtras({ onClose }: { onClose: () => void }) {
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState<ManagedExtra | 'new'>();
  const [removing, setRemoving] = useState<ManagedExtra>();
  const [search, setSearch] = useState('');
  const current = typeof editing === 'object' ? editing : undefined;
  const extras = useCatalogExtras();
  const searchTerm = normalizeManagementSearch(search.trim());
  const visibleExtras = extras.data?.filter((extra) =>
    normalizeManagementSearch(extra.name).includes(searchTerm),
  );
  const archivePath = removing ? `${path}/${encodeURIComponent(removing.id)}` : '';
  const impact = useQuery({
    queryKey: ['owner-extra-archive-impact', removing?.id],
    enabled: !!removing,
    gcTime: 0,
    retry: false,
    queryFn: async ({ signal }): Promise<AffectedAppointment[]> =>
      (await ownerRequest(`${archivePath}/archive-impact`, { signal })).json(),
  });
  const archive = useMutation({
    mutationFn: async (affected: AffectedAppointment[]) => {
      await ownerRequest(`${archivePath}/archive`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ confirmedAppointmentIds: affected.map(({ id }) => id) }),
      });
    },
    onError: async (error: Error & { status?: number }) => {
      if (error.status === 409) await impact.refetch();
    },
    onSuccess: async () => {
      setRemoving(undefined);
      await Promise.all(
        [
          extrasKey,
          ['owner-catalog'],
          ['owner-agenda'],
          ['booking-quote'],
          ['owner-availability'],
          ['online-booking-slots'],
          ['online-booking-visits'],
        ].map((queryKey) => queryClient.invalidateQueries({ queryKey })),
      );
    },
  });
  const save = useMutation({
    mutationFn: async (data: FormData) => {
      await ownerRequest(current ? `${path}/${encodeURIComponent(current.id)}` : path, {
        method: current ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: String(data.get('name')).trim(),
          price: Number(data.get('price')),
          duration: Number(data.get('duration')),
          active: data.has('active'),
          availableOnline: data.has('availableOnline'),
          availableManual: data.has('availableManual'),
        }),
      });
    },
    onSuccess: async () => {
      await Promise.all(
        [extrasKey, ['booking-quote'], ['owner-availability'], ['online-booking-slots']].map(
          (queryKey) => queryClient.invalidateQueries({ queryKey }),
        ),
      );
      setEditing(undefined);
    },
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    save.mutate(new FormData(event.currentTarget));
  }

  return (
    <CatalogWorkspace
      title={editing === 'new' ? 'Nuevo extra' : current ? 'Editar extra' : 'Catálogo de extras'}
      backLabel={editing ? 'Volver a extras' : undefined}
      onBack={editing ? () => setEditing(undefined) : onClose}
      busy={save.isPending || archive.isPending}
    >
      {!editing && (
        <div className="catalog-extras-list">
          <div className="catalog-extra-actions">
            <ManagementSearchField
              label="Buscar extras"
              placeholder="Buscar por nombre"
              value={search}
              onChange={setSearch}
            />
            <Button
              type="button"
              onClick={() => {
                save.reset();
                setEditing('new');
              }}
            >
              <Plus size={17} aria-hidden="true" /> Nuevo extra
            </Button>
          </div>
          {extras.isPending && <p role="status">Cargando extras…</p>}
          {extras.isError && <Notice error>No se pudieron consultar los extras.</Notice>}
          {save.isSuccess && <Notice>Extra guardado.</Notice>}
          {archive.isSuccess && <Notice>Extra eliminado del catálogo.</Notice>}
          {extras.data?.length === 0 && (
            <EmptyState title="Aún no hay extras">
              Crea un extra para añadirlo a uno o más servicios.
            </EmptyState>
          )}
          {!!extras.data?.length && visibleExtras?.length === 0 && (
            <p role="status">No hay extras que coincidan con la búsqueda.</p>
          )}
          {!!visibleExtras?.length && (
            <ul className="catalog-extras-grid" aria-label="Extras del catálogo">
              {visibleExtras.map((extra) => {
                const manual = extra.availableManual ?? true;
                const online = extra.availableOnline ?? false;
                return (
                  <li className="catalog-extra-card" key={extra.id}>
                    <div className="catalog-extra-card-top">
                      <span className="catalog-extra-icon">
                        <Sparkles size={20} aria-hidden="true" />
                      </span>
                      <span
                        className={`badge ${extra.active ? 'badge-attended' : 'badge-cancelled'}`}
                      >
                        {extra.active ? 'Publicado' : 'Sin publicar'}
                      </span>
                    </div>
                    <h2>{extra.name}</h2>
                    <div className="catalog-extra-values">
                      <strong>{euros(extra.price)}</strong>
                      <span>
                        <Clock3 size={15} aria-hidden="true" /> +{extra.duration} min
                      </span>
                    </div>
                    <div className="catalog-extra-channels">
                      {manual && <span>Reservas manuales</span>}
                      {online && <span>Reservas online</span>}
                      {!manual && !online && <span>Sin canales configurados</span>}
                    </div>
                    <div className="catalog-extra-card-actions">
                      <Button
                        type="button"
                        variant="outline"
                        aria-label={`Editar ${extra.name}`}
                        onClick={() => {
                          save.reset();
                          setEditing(extra);
                        }}
                      >
                        <Pencil size={15} aria-hidden="true" /> Editar
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        aria-label={`Eliminar ${extra.name}`}
                        onClick={() => {
                          archive.reset();
                          save.reset();
                          setRemoving(extra);
                        }}
                      >
                        <Trash2 size={15} aria-hidden="true" /> Eliminar
                      </Button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
      {editing && (
        <form className="catalog-extra-editor" onSubmit={submit} key={current?.id ?? 'new'}>
          <div className="catalog-extra-editor-fields">
            <fieldset
              className="catalog-extra-details"
              disabled={save.isPending}
              aria-label="Datos del extra"
            >
              <Field label="Nombre del extra" htmlFor="extra-name">
                <input
                  id="extra-name"
                  name="name"
                  maxLength={120}
                  required
                  defaultValue={current?.name}
                />
              </Field>
              <div className="catalog-extra-input-pair">
                <Field label="Precio adicional (€)" htmlFor="extra-price">
                  <input
                    id="extra-price"
                    name="price"
                    type="number"
                    min="0"
                    max="99999999.99"
                    step="0.01"
                    required
                    defaultValue={current?.price ?? 0}
                  />
                </Field>
                <Field label="Minutos adicionales" htmlFor="extra-duration">
                  <input
                    id="extra-duration"
                    name="duration"
                    type="number"
                    min="0"
                    max="720"
                    step="1"
                    required
                    defaultValue={current?.duration ?? 0}
                  />
                </Field>
              </div>
            </fieldset>
            <fieldset className="catalog-extra-availability" disabled={save.isPending}>
              <legend>Disponibilidad</legend>
              <label className="checkbox-line">
                <input type="checkbox" name="active" defaultChecked={current?.active ?? false} />{' '}
                Publicar extra
              </label>
              <label className="checkbox-line">
                <input
                  type="checkbox"
                  name="availableManual"
                  defaultChecked={current?.availableManual ?? true}
                />
                Ofrecer en reservas manuales
              </label>
              <label className="checkbox-line">
                <input
                  type="checkbox"
                  name="availableOnline"
                  defaultChecked={current?.availableOnline ?? false}
                />
                Ofrecer en reservas online
              </label>
            </fieldset>
          </div>
          {save.isError && <Notice error>No se pudo guardar el extra.</Notice>}
          <div className="catalog-extra-editor-actions">
            <Button type="submit" disabled={save.isPending}>
              Guardar extra
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={save.isPending}
              onClick={() => setEditing(undefined)}
            >
              Cancelar
            </Button>
          </div>
        </form>
      )}
      {removing && (
        <Modal
          title={`Eliminar «${removing.name}»`}
          description="El extra dejará de estar disponible en los servicios del catálogo."
          open
          onOpenChange={(open) => {
            if (!open && !archive.isPending) setRemoving(undefined);
          }}
        >
          <div className="form-stack">
            {impact.isFetching && <p role="status">Comprobando citas pendientes…</p>}
            {impact.isError && (
              <>
                <Notice error>No se pudieron comprobar las citas afectadas.</Notice>
                <Button type="button" variant="outline" onClick={() => void impact.refetch()}>
                  Reintentar
                </Button>
              </>
            )}
            {archive.isError && (
              <Notice error>
                {archive.error.status === 409
                  ? 'Las citas afectadas han cambiado. Revisa la lista actualizada antes de confirmar.'
                  : 'No se pudo eliminar el extra.'}
              </Notice>
            )}
            {!!impact.data?.length && (
              <>
                <Notice>
                  Se cancelarán las solicitudes siguientes y se retirarán de la agenda. Se enviará
                  por correo el motivo de la cancelación a cada cliente con dirección registrada.
                </Notice>
                <ul className="catalog-extra-impact">
                  {impact.data.map((appointment) => (
                    <li key={appointment.id}>
                      {appointment.petName} · {impactDate.format(new Date(appointment.startsAt))}
                      {!appointment.hasEmail && ' · Sin correo registrado'}
                    </li>
                  ))}
                </ul>
              </>
            )}
            <div className="catalog-extra-card-actions">
              <Button
                type="button"
                variant="outline"
                disabled={archive.isPending}
                onClick={() => setRemoving(undefined)}
              >
                Conservar extra
              </Button>
              <Button
                type="button"
                variant="danger"
                disabled={!impact.isSuccess || impact.isFetching || archive.isPending}
                onClick={() => archive.mutate(impact.data ?? [])}
              >
                {impact.data?.length ? 'Eliminar extra y cancelar citas' : 'Confirmar eliminación'}
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </CatalogWorkspace>
  );
}
