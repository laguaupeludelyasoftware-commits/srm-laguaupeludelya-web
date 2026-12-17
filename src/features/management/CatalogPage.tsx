import { useState } from 'react';
import type { FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CalendarDays,
  Clock3,
  Globe,
  Pencil,
  Plus,
  Scissors,
  SlidersHorizontal,
  Sparkles,
  X,
} from 'lucide-react';
import { PageHeading } from '../../components/layout';
import { SelectField } from '../../components/SelectField';
import { Button, EmptyState, Field, Notice } from '../../components/ui';
import { PetCatalogSettings } from './PetCatalogSettings';
import type { Service, Species } from '../../domain/models';
import { euros } from '../../domain/rules';
import type { BookingMode } from '../../data/public-business';
import { ownerToken } from './OwnerAccess';
import { CatalogExtras, useCatalogExtras } from './CatalogExtras';
import { CatalogVariants } from './CatalogVariants';
import { CatalogBreeds } from './CatalogBreeds';
import { CatalogWorkspace } from './CatalogWorkspace';
import {
  ManagementPagination,
  useManagementSearch,
  type ManagementPage,
} from './ManagementPagination';
import { ManagementSearchField } from './ManagementSearchField';

const catalogUrl = '/api/management/services';
const catalogKey = ['owner-catalog'];
type ManagedService = Service & {
  extraIds?: string[];
  knotMinutes?: number;
  bookingMode?: BookingMode;
  catBookingMode?: BookingMode;
  allowDirectAuthorization?: boolean;
  maintenanceBaseId?: string | null;
  maintenanceDays?: number;
  displayOrder?: number;
  featured?: boolean;
  requiresMatchingTariff?: boolean;
};

/** Catálogo de gestión que publica los servicios disponibles en la web. */
export function CatalogPage() {
  const queryClient = useQueryClient();
  const [page, setPage] = useState(0);
  const [search, setSearch] = useState('');
  const term = useManagementSearch(search);
  const [editing, setEditing] = useState<ManagedService | 'new' | null>(null);
  const catalog = useQuery({
    queryKey: [...catalogKey, page, term],
    queryFn: async ({ signal }): Promise<ManagementPage<ManagedService>> => {
      const params = new URLSearchParams({ page: String(page), q: term });
      const response = await fetch(`${catalogUrl}/page?${params}`, {
        headers: { Authorization: `Bearer ${ownerToken()}` },
        signal,
      });
      if (!response.ok) throw new Error('No se pudo consultar el catálogo.');
      return response.json();
    },
  });
  const references = useQuery({
    queryKey: [...catalogKey, 'references'],
    enabled: !!editing,
    queryFn: async ({ signal }): Promise<ManagedService[]> => {
      const response = await fetch(catalogUrl, {
        headers: { Authorization: `Bearer ${ownerToken()}` },
        signal,
      });
      if (!response.ok) throw new Error('No se pudieron consultar los servicios de referencia.');
      return response.json();
    },
  });
  const [extraIds, setExtraIds] = useState<string[]>([]);
  const [showExtras, setShowExtras] = useState(false);
  const [showBreeds, setShowBreeds] = useState(false);
  const [showOptions, setShowOptions] = useState(false);
  const [variantService, setVariantService] = useState<ManagedService | null>(null);
  const [requiresMatchingTariff, setRequiresMatchingTariff] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [confirmingRemoval, setConfirmingRemoval] = useState(false);
  const [removalError, setRemovalError] = useState('');
  const [preview, setPreview] = useState<{
    name: string;
    price: string;
    duration: string;
    species: string[];
    active: boolean;
  }>();
  const current = editing && editing !== 'new' ? editing : null;
  const extras = useCatalogExtras(!!editing);
  const catalogExtras = extras.data ?? [];
  const extraOptions = catalogExtras
    .filter((extra) => !extraIds.includes(extra.id))
    .map((extra) => ({
      value: extra.id,
      label: `${extra.name} · ${euros(extra.price)} · +${extra.duration} min${extra.active ? '' : ' · Sin publicar'}`,
    }));
  const selectedExtras = catalogExtras.filter((extra) => extraIds.includes(extra.id));

  function openService(service: ManagedService | 'new') {
    setError('');
    setRemovalError('');
    setConfirmingRemoval(false);
    setPreview(undefined);
    setRequiresMatchingTariff(service !== 'new' && !!service.requiresMatchingTariff);
    setExtraIds(service === 'new' ? [] : (service.extraIds ?? []));
    setEditing(service);
  }

  function refreshCatalog() {
    return Promise.all(
      [
        catalogKey,
        ['public-business'],
        ['booking-quote'],
        ['owner-availability'],
        ['online-booking-slots'],
      ].map((queryKey) => queryClient.invalidateQueries({ queryKey })),
    );
  }

  async function removeService(service: ManagedService) {
    setSaving(true);
    setRemovalError('');
    try {
      const response = await fetch(`${catalogUrl}/${encodeURIComponent(service.id)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${ownerToken()}` },
      });
      if (response.status === 409) {
        setRemovalError(
          'Resuelve las citas activas o cambia las igualas que usan este servicio antes de eliminarlo.',
        );
        return;
      }
      if (!response.ok) throw new Error();
      await refreshCatalog();
      setPage(0);
      setEditing(null);
      setMessage('Servicio eliminado del catálogo.');
    } catch {
      setRemovalError('No se pudo eliminar el servicio. Vuelve a intentarlo.');
    } finally {
      setSaving(false);
    }
  }

  /** Guarda el servicio y actualiza las consultas del panel y de la web. */
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!extras.isSuccess || !references.isSuccess) return;
    const data = new FormData(event.currentTarget);
    const name = String(data.get('name')).trim();
    const price = requiresMatchingTariff ? (current?.price ?? 0) : Number(data.get('price'));
    const duration = requiresMatchingTariff
      ? (current?.duration ?? 1)
      : Number(data.get('duration'));
    const species = data.getAll('species') as Species[];
    if (!name || !species.length || !Number.isInteger(duration) || duration < 1) {
      setError('Añade un nombre, al menos una especie y una duración válida.');
      return;
    }
    const service = {
      name,
      description: String(data.get('description')).trim(),
      price,
      duration,
      requiresMatchingTariff,
      knotMinutes: Number(data.get('knotMinutes')),
      bookingMode: data.get('bookingMode'),
      catBookingMode: data.get('catBookingMode'),
      allowDirectAuthorization: data.get('allowDirectAuthorization') === 'on',
      maintenanceBaseId: data.get('maintenanceBaseId'),
      maintenanceDays: Number(data.get('maintenanceDays')),
      displayOrder: Number(data.get('displayOrder')),
      featured: data.get('featured') === 'on',
      species,
      active: data.get('active') === 'on',
      extraIds,
    };
    setSaving(true);
    setError('');
    setMessage('');
    try {
      const response = await fetch(
        current ? `${catalogUrl}/${encodeURIComponent(current.id)}` : catalogUrl,
        {
          method: current ? 'PUT' : 'POST',
          headers: { Authorization: `Bearer ${ownerToken()}`, 'Content-Type': 'application/json' },
          body: JSON.stringify(service),
        },
      );
      if (response.status === 401 || response.status === 403) {
        setError('Vuelve a iniciar sesión para guardar el servicio.');
        return;
      }
      if (response.status === 400) {
        setError('Revisa el nombre, el precio, la duración y las especies.');
        return;
      }
      if (!response.ok) throw new Error();
      await refreshCatalog();
      setEditing(null);
      setMessage('Servicio guardado.');
    } catch {
      setError('No se pudo guardar el servicio. Vuelve a intentarlo.');
    } finally {
      setSaving(false);
    }
  }
  if (showExtras) {
    return <CatalogExtras onClose={() => setShowExtras(false)} />;
  }
  if (showOptions) return <PetCatalogSettings onClose={() => setShowOptions(false)} />;
  if (showBreeds) {
    return <CatalogBreeds onClose={() => setShowBreeds(false)} />;
  }
  if (variantService) {
    return <CatalogVariants service={variantService} onClose={() => setVariantService(null)} />;
  }
  if (editing) {
    const previewName = preview?.name ?? current?.name;
    const previewPrice = preview?.price ?? String(current?.price ?? '');
    const previewDuration = preview?.duration ?? String(current?.duration ?? '');
    const previewSpecies = preview?.species ?? current?.species ?? ['Perro'];
    const previewActive = preview?.active ?? current?.active;
    return (
      <CatalogWorkspace
        title={current ? 'Editar servicio' : 'Nuevo servicio'}
        onBack={() => setEditing(null)}
        busy={saving}
      >
        <form
          className="service-editor"
          onSubmit={save}
          key={current?.id ?? 'new'}
          onChange={(event) => {
            const values = new FormData(event.currentTarget);
            setPreview({
              name: String(values.get('name')).trim(),
              price: String(values.get('price') ?? ''),
              duration: String(values.get('duration') ?? ''),
              species: values.getAll('species').map(String),
              active: values.has('active'),
            });
          }}
        >
          <div className="service-editor-intro">
            <fieldset className="service-editor-section">
              <legend>
                <Scissors size={19} aria-hidden="true" /> Datos del servicio
              </legend>
              <Field label="Nombre del servicio" htmlFor="service-name">
                <input
                  id="service-name"
                  name="name"
                  required
                  defaultValue={current?.name}
                  maxLength={120}
                />
              </Field>
              <Field label="Descripción" htmlFor="service-description">
                <textarea
                  id="service-description"
                  name="description"
                  defaultValue={current?.description}
                  maxLength={1000}
                />
              </Field>
              <label className="checkbox-line">
                <input
                  type="checkbox"
                  checked={requiresMatchingTariff}
                  onChange={(event) => setRequiresMatchingTariff(event.target.checked)}
                />
                Usar solo tarifas por peso, manto o raza
              </label>
              {requiresMatchingTariff ? (
                <p className="muted">
                  Configura las tarifas desde la tarjeta del servicio. Si ninguna tarifa publicada
                  coincide con la mascota, la reserva pedirá consultar con Nazaret.
                </p>
              ) : (
                <div className="service-editor-pair">
                  <Field label="Precio base (€)" htmlFor="service-price">
                    <input
                      id="service-price"
                      name="price"
                      type="number"
                      min="0"
                      max="99999999.99"
                      step="0.01"
                      required
                      defaultValue={current?.requiresMatchingTariff ? undefined : current?.price}
                    />
                  </Field>
                  <Field label="Duración (minutos)" htmlFor="service-duration">
                    <input
                      id="service-duration"
                      name="duration"
                      type="number"
                      min="1"
                      max="2147483647"
                      step="1"
                      required
                      defaultValue={current?.requiresMatchingTariff ? undefined : current?.duration}
                    />
                  </Field>
                </div>
              )}
              <fieldset>
                <legend>Especies atendidas</legend>
                <div className="choice-row">
                  {(['Perro', 'Gato'] as const).map((sp) => (
                    <label className="checkbox-line" key={sp}>
                      <input
                        type="checkbox"
                        name="species"
                        value={sp}
                        defaultChecked={current ? current.species.includes(sp) : sp === 'Perro'}
                      />
                      {sp}
                    </label>
                  ))}
                </div>
              </fieldset>
            </fieldset>
            <aside className="service-editor-preview" aria-label="Vista previa del servicio">
              <div className="service-editor-preview-top">
                <span className="service-icon">
                  <Scissors size={22} aria-hidden="true" />
                </span>
                <span className={`badge ${previewActive ? 'badge-attended' : 'badge-cancelled'}`}>
                  {previewActive ? 'Visible al guardar' : 'Sin publicar'}
                </span>
              </div>
              <p className="muted">Vista previa</p>
              <h2>{previewName || 'Servicio sin nombre'}</h2>
              {!requiresMatchingTariff && (previewPrice !== '' || previewDuration !== '') && (
                <div className="service-editor-preview-values">
                  {previewPrice !== '' && <strong>{euros(Number(previewPrice))}</strong>}
                  {previewDuration !== '' && (
                    <span>
                      <Clock3 size={15} aria-hidden="true" /> {previewDuration} min
                    </span>
                  )}
                </div>
              )}
              {previewSpecies.length > 0 && (
                <div className="species-tags">
                  {previewSpecies.map((sp) => (
                    <span className="soft-tag" key={sp}>
                      {sp}
                    </span>
                  ))}
                </div>
              )}
            </aside>
          </div>
          <div className="service-editor-options">
            <fieldset className="service-editor-section">
              <legend>
                <CalendarDays size={19} aria-hidden="true" /> Reservas
              </legend>
              <Field label="Cómo se reserva para perros" htmlFor="service-booking-mode">
                <select
                  id="service-booking-mode"
                  name="bookingMode"
                  defaultValue={current?.bookingMode ?? 'DIRECT'}
                >
                  <option value="DIRECT">Reserva directa</option>
                  <option value="APPROVAL">Solicitud que debo aprobar</option>
                  <option value="CONTACT">Contacto previo</option>
                </select>
              </Field>
              <Field label="Cómo se reserva para gatos" htmlFor="service-cat-booking-mode">
                <select
                  id="service-cat-booking-mode"
                  name="catBookingMode"
                  defaultValue={current?.catBookingMode ?? 'CONTACT'}
                >
                  <option value="DIRECT">Reserva directa</option>
                  <option value="APPROVAL">Solicitud que debo aprobar</option>
                  <option value="CONTACT">Contacto previo</option>
                </select>
              </Field>
              <label className="checkbox-line">
                <input
                  type="checkbox"
                  name="allowDirectAuthorization"
                  defaultChecked={current?.allowDirectAuthorization}
                />
                Permitir autorizaciones por perro en servicios con aprobación (por ejemplo,
                stripping)
              </label>
            </fieldset>
            <fieldset className="service-editor-section">
              <legend>
                <Globe size={19} aria-hidden="true" /> Publicación
              </legend>
              <label className="checkbox-line">
                <input type="checkbox" name="active" defaultChecked={current?.active ?? false} />{' '}
                Publicar para nuevas reservas
              </label>
              <Field label="Orden en el catálogo" htmlFor="service-display-order">
                <input
                  id="service-display-order"
                  name="displayOrder"
                  type="number"
                  min={1}
                  max={9999}
                  defaultValue={current?.displayOrder ?? 9999}
                  required
                />
                <small>
                  Los números más bajos aparecen primero. En caso de empate, se ordenan por nombre.
                </small>
              </Field>
              <label className="checkbox-line">
                <input
                  type="checkbox"
                  name="featured"
                  defaultChecked={current?.featured ?? false}
                />
                Destacar en portada al publicar
              </label>
            </fieldset>
            <fieldset className="service-editor-section">
              <legend>
                <Sparkles size={19} aria-hidden="true" /> Extras del servicio
              </legend>
              {extras.isPending && <p role="status">Cargando extras…</p>}
              {extras.isError && (
                <Notice error>
                  No se pudieron consultar los extras.{' '}
                  <Button type="button" variant="outline" onClick={() => void extras.refetch()}>
                    Reintentar
                  </Button>
                </Notice>
              )}
              {extras.data?.length === 0 && <p>Puedes crear extras desde «Gestionar extras».</p>}
              {catalogExtras.length > 0 && (
                <Field label="Añadir extra" htmlFor="service-extra">
                  <SelectField
                    id="service-extra"
                    value=""
                    placeholder={
                      extraOptions.length ? 'Elige un extra' : 'Todos los extras añadidos'
                    }
                    options={extraOptions}
                    disabled={saving}
                    onValueChange={(id) => setExtraIds((ids) => [...ids, id])}
                  />
                </Field>
              )}
              {selectedExtras.length > 0 && (
                <ul className="catalog-selected-extras" aria-label="Extras añadidos">
                  {selectedExtras.map((extra) => (
                    <li className="catalog-option-row" key={extra.id}>
                      <div>
                        <strong>{extra.name}</strong>
                        <p>
                          {euros(extra.price)} · +{extra.duration} min
                          {!extra.active && ' · Sin publicar'}
                        </p>
                      </div>
                      <Button
                        type="button"
                        variant="outline"
                        aria-label={`Quitar ${extra.name}`}
                        disabled={saving}
                        onClick={() => setExtraIds((ids) => ids.filter((id) => id !== extra.id))}
                      >
                        <X size={16} aria-hidden="true" />
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </fieldset>
            <fieldset className="service-editor-section">
              <legend>
                <SlidersHorizontal size={19} aria-hidden="true" /> Nudos e igualas
              </legend>
              <Field
                label="Minutos adicionales por nudos (0 para desactivar)"
                htmlFor="service-knot-minutes"
              >
                <input
                  id="service-knot-minutes"
                  name="knotMinutes"
                  type="number"
                  min="0"
                  max="2147483647"
                  step="1"
                  required
                  defaultValue={current?.knotMinutes ?? 0}
                />
              </Field>
              <Field
                label="Servicio habitual de referencia para la iguala"
                htmlFor="service-maintenance-base"
              >
                <select
                  id="service-maintenance-base"
                  key={String(references.isSuccess)}
                  name="maintenanceBaseId"
                  defaultValue={current?.maintenanceBaseId ?? ''}
                >
                  <option value="">Sin tarifa de mantenimiento</option>
                  {references.data
                    ?.filter((service) => service.id !== current?.id && !service.maintenanceBaseId)
                    .map((service) => (
                      <option key={service.id} value={service.id}>
                        {service.name}
                      </option>
                    ))}
                </select>
              </Field>
              <Field
                label="Plazo de la iguala (días desde la última visita)"
                htmlFor="service-maintenance-days"
              >
                <input
                  id="service-maintenance-days"
                  name="maintenanceDays"
                  type="number"
                  min="1"
                  step="1"
                  required
                  defaultValue={current?.maintenanceDays ?? 35}
                />
              </Field>
            </fieldset>
          </div>
          <div className="service-editor-actions">
            {error && <Notice error>{error}</Notice>}
            {references.isError && (
              <Notice error>No se pudieron cargar los servicios de referencia.</Notice>
            )}
            <Button type="submit" disabled={saving || !extras.isSuccess || !references.isSuccess}>
              {saving ? 'Guardando…' : 'Guardar servicio'}
            </Button>
          </div>
        </form>
        {current && (
          <section className="form-stack">
            {confirmingRemoval ? (
              <>
                <p>¿Eliminar «{current.name}» del catálogo? Se conservará el historial de citas.</p>
                {removalError && <Notice error>{removalError}</Notice>}
                <div className="choice-row">
                  <Button
                    type="button"
                    disabled={saving}
                    onClick={() => void removeService(current)}
                  >
                    Confirmar eliminación
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={saving}
                    onClick={() => setConfirmingRemoval(false)}
                  >
                    Cancelar eliminación
                  </Button>
                </div>
              </>
            ) : (
              <Button
                type="button"
                variant="outline"
                disabled={saving}
                onClick={() => {
                  setRemovalError('');
                  setConfirmingRemoval(true);
                }}
              >
                Eliminar servicio
              </Button>
            )}
          </section>
        )}
      </CatalogWorkspace>
    );
  }

  return (
    <>
      <PageHeading
        title="Servicios y tarifas"
        action={
          <Button onClick={() => openService('new')}>
            <Plus size={17} /> Nuevo servicio
          </Button>
        }
      />
      <div className="catalog-extras-help">
        <p className="muted">
          Crea primero los extras. Después podrás añadirlos al crear o editar un servicio.
        </p>
        <div className="catalog-extra-card-actions">
          <Button variant="outline" onClick={() => setShowExtras(true)}>
            Gestionar extras
          </Button>
          <Button variant="outline" onClick={() => setShowBreeds(true)}>
            Gestionar razas
          </Button>
          <Button variant="outline" onClick={() => setShowOptions(true)}>
            Mantos y pesos
          </Button>
        </div>
      </div>
      <div className="list-toolbar">
        <ManagementSearchField
          label="Buscar servicios"
          placeholder="Buscar por nombre o descripción"
          value={search}
          onChange={(value) => {
            setSearch(value);
            setPage(0);
          }}
        />
      </div>
      {message && <Notice>{message}</Notice>}
      {catalog.isPending && <p role="status">Cargando servicios…</p>}
      {catalog.isError && <Notice error>No se pudo consultar el catálogo.</Notice>}
      {catalog.data && (page > 0 || catalog.data.items.length > 0) && (
        <ManagementPagination
          label="Paginación de servicios superior"
          itemNames={['servicio', 'servicios']}
          page={page}
          hasNext={catalog.data.hasNext}
          totals={catalog.data}
          onChange={setPage}
        />
      )}
      {catalog.isSuccess &&
        catalog.data.items.length === 0 &&
        (term ? (
          <EmptyState title="No hay coincidencias">
            No hay servicios que coincidan con la búsqueda.
          </EmptyState>
        ) : page === 0 ? (
          <EmptyState
            title="Todavía no hay servicios"
            action={
              <Button onClick={() => openService('new')}>
                <Plus size={17} /> Crear el primer servicio
              </Button>
            }
          >
            Añade un servicio para configurar su precio, duración y opciones de reserva.
          </EmptyState>
        ) : (
          <EmptyState title="No hay servicios en esta página">
            Vuelve a la página anterior para ver los servicios.
          </EmptyState>
        ))}
      <div className="catalog-grid service-catalog-grid">
        {catalog.data?.items.map((s) => (
          <article className="panel catalog-card" key={s.id}>
            <div className="section-bar">
              <span className="service-icon">
                <Scissors size={20} strokeWidth={1.3} aria-hidden="true" />
              </span>
              <span className={`badge ${s.active ? 'badge-attended' : 'badge-cancelled'}`}>
                {s.active ? 'Publicado' : 'Desactivado'}
              </span>
            </div>
            <h2 title={s.name}>{s.name}</h2>
            <p className="muted" title={s.description}>
              {s.description}
            </p>
            <div className="species-tags">
              {s.species.map((sp) => (
                <span className="soft-tag" key={sp}>
                  {sp}
                </span>
              ))}
            </div>
            {s.requiresMatchingTariff ? (
              <div className="catalog-price">Precio y duración según la tarifa de la mascota</div>
            ) : (
              <div className="catalog-price">
                <strong>
                  {euros(s.price)}
                  <small> orientativos</small>
                </strong>
                <span>
                  <Clock3 size={14} /> {s.duration} min
                </span>
              </div>
            )}
            <div className="catalog-card-actions">
              <Button variant="outline" onClick={() => openService(s)}>
                <Pencil size={15} /> Editar servicio
              </Button>
              <Button variant="outline" onClick={() => setVariantService(s)}>
                Tarifas por mascota
              </Button>
            </div>
          </article>
        ))}
      </div>
      {catalog.data && catalog.data.items.length > 0 && (
        <ManagementPagination
          label="Paginación de servicios inferior"
          itemNames={['servicio', 'servicios']}
          page={page}
          hasNext={catalog.data.hasNext}
          totals={catalog.data}
          onChange={setPage}
        />
      )}
    </>
  );
}
