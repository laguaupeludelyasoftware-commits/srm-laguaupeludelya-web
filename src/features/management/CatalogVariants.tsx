import { useMutation, useQuery } from '@tanstack/react-query';
import { useRef, useState, type FormEvent } from 'react';
import { Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { Button, Field, Modal, Notice } from '../../components/ui';
import { SelectField } from '../../components/SelectField';
import type { Service } from '../../domain/models';
import { CatalogWorkspace } from './CatalogWorkspace';
import { euros } from '../../domain/rules';
import { coatOptions } from '../customer/PetForm';
import { ownerRequest } from './ManualBooking';

type Rule = {
  name: string;
  species: string | null;
  breed: string | null;
  coat: string | null;
  minWeight: number | null;
  maxWeight: number | null;
  priority: number;
  price: number;
  priceMax: number | null;
  duration: number;
  active: boolean;
};
type Variant = { id: string; rule: Rule };

function searchText(value: string) {
  return value.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('es');
}

function weightLabel({ minWeight, maxWeight }: Rule) {
  const format = (weight: number) => weight.toLocaleString('es-ES');
  if (minWeight == null) return maxWeight == null ? null : `Menos de ${format(maxWeight)} kg`;
  if (maxWeight == null) return `Desde ${format(minWeight)} kg`;
  return `De ${format(minWeight)} a menos de ${format(maxWeight)} kg`;
}

export function CatalogVariants({
  service,
  onClose,
}: {
  service: Service & { requiresMatchingTariff?: boolean; maintenanceBaseId?: string | null };
  onClose: () => void;
}) {
  const path = `/api/management/services/${encodeURIComponent(service.id)}/variants`;
  const [editing, setEditing] = useState<Variant | 'new'>();
  const [removing, setRemoving] = useState<Variant>();
  const [search, setSearch] = useState('');
  const [deletedName, setDeletedName] = useState('');
  const searchInput = useRef<HTMLInputElement>(null);
  const deleteTrigger = useRef<HTMLButtonElement>(null);
  const variants = useQuery({
    queryKey: ['catalog-variants', service.id],
    queryFn: async ({ signal }): Promise<Variant[]> =>
      (await ownerRequest(path, { signal })).json(),
  });
  const current = typeof editing === 'object' ? editing : undefined;
  const priority = Math.min(9999, (variants.data?.[0]?.rule.priority ?? 0) + 10);
  const initial = current?.rule;
  const terms = searchText(search.trim()).split(/\s+/).filter(Boolean);
  const visible = variants.data?.filter(({ rule }) => {
    const text = searchText(
      [
        rule.name,
        rule.species,
        rule.breed,
        rule.coat,
        weightLabel(rule),
        rule.active ? 'Publicada' : 'Desactivada',
      ].join(' '),
    );
    return terms.every((term) => text.includes(term));
  });
  const remove = useMutation({
    mutationFn: async (variant: Variant) => {
      await ownerRequest(`${path}/${encodeURIComponent(variant.id)}`, { method: 'DELETE' });
    },
    onSuccess: async (_, variant) => {
      await variants.refetch();
      setRemoving(undefined);
      setDeletedName(variant.rule.name);
    },
  });
  const save = useMutation({
    mutationFn: async (rule: Rule) => {
      await ownerRequest(current ? `${path}/${encodeURIComponent(current.id)}` : path, {
        method: current ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(rule),
      });
    },
    onSuccess: async () => {
      await variants.refetch();
      setEditing(undefined);
    },
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const optionalText = (name: string) => String(data.get(name) ?? '').trim() || null;
    const optionalNumber = (name: string) =>
      optionalText(name) === null ? null : Number(data.get(name));
    save.mutate({
      name: String(data.get('name')).trim(),
      species: data.get('species') === 'any' ? null : optionalText('species'),
      breed: optionalText('breed'),
      coat: data.get('coat') === 'any' ? null : optionalText('coat'),
      minWeight: optionalNumber('minWeight'),
      maxWeight: optionalNumber('maxWeight'),
      priority: Number(data.get('priority')),
      price: Number(data.get('price')),
      priceMax: optionalNumber('priceMax'),
      duration: service.maintenanceBaseId ? (initial?.duration ?? 1) : Number(data.get('duration')),
      active: data.has('active'),
    });
  }

  return (
    <CatalogWorkspace
      title={`Tarifas por mascota · ${service.name}`}
      description="La reserva aplica automáticamente la tarifa publicada que corresponda al peso, el manto y la raza de la mascota."
      onBack={onClose}
      busy={save.isPending || remove.isPending}
    >
      {variants.isPending && <p role="status">Cargando tarifas…</p>}
      {variants.isError && <Notice error>No se pudieron consultar las tarifas.</Notice>}
      {!editing ? (
        <div className="catalog-tariffs">
          <div className="catalog-tariffs-toolbar">
            <label className="catalog-tariffs-search" htmlFor="variant-search">
              <span>Buscar tarifas</span>
              <div>
                <Search size={18} aria-hidden="true" />
                <input
                  id="variant-search"
                  ref={searchInput}
                  type="search"
                  placeholder="Nombre, raza, manto o peso"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                />
              </div>
            </label>
            <Button
              type="button"
              onClick={() => {
                save.reset();
                setDeletedName('');
                setEditing('new');
              }}
            >
              <Plus size={17} aria-hidden="true" /> Nueva tarifa
            </Button>
          </div>
          {deletedName && <Notice>Se ha eliminado «{deletedName}».</Notice>}
          {variants.data && variants.data.length > 0 && (
            <p className="muted" role="status">
              {terms.length ? `${visible?.length} de ` : ''}
              {variants.data.length} {variants.data.length === 1 ? 'tarifa' : 'tarifas'}
            </p>
          )}
          {variants.data?.length === 0 && (
            <p>Añade una tarifa para definir el precio y la duración de una combinación.</p>
          )}
          {variants.data && variants.data.length > 0 && visible?.length === 0 && (
            <div className="catalog-tariffs-empty">
              <p>No hay tarifas que coincidan con la búsqueda.</p>
              <Button type="button" variant="outline" onClick={() => setSearch('')}>
                Limpiar búsqueda
              </Button>
            </div>
          )}
          <ul className="catalog-tariffs-list">
            {visible?.map((variant) => (
              <li className="catalog-tariff" key={variant.id}>
                <div className="catalog-tariff-details">
                  <div className="catalog-tariff-heading">
                    <h2>{variant.rule.name}</h2>
                    <span className="catalog-tariff-state" data-active={variant.rule.active}>
                      {variant.rule.active ? 'Publicada' : 'Desactivada'}
                    </span>
                  </div>
                  <p className="muted">
                    {[
                      variant.rule.species,
                      variant.rule.breed,
                      variant.rule.coat,
                      weightLabel(variant.rule),
                    ]
                      .filter(Boolean)
                      .join(' · ') || 'Para cualquier mascota admitida'}
                  </p>
                </div>
                <div className="catalog-tariff-pricing">
                  <strong>
                    {euros(variant.rule.price)}
                    {variant.rule.priceMax != null && ` – ${euros(variant.rule.priceMax)}`}
                  </strong>
                  <p className="muted">
                    {service.maintenanceBaseId
                      ? 'Duración del servicio habitual'
                      : `${variant.rule.duration} min`}{' '}
                    · Prioridad {variant.rule.priority}
                  </p>
                </div>
                <div className="catalog-tariff-actions">
                  <Button
                    type="button"
                    variant="outline"
                    aria-label={`Editar ${variant.rule.name}`}
                    onClick={() => {
                      save.reset();
                      setEditing(variant);
                    }}
                  >
                    <Pencil size={15} aria-hidden="true" /> Editar
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    aria-label={`Eliminar ${variant.rule.name}`}
                    onClick={(event) => {
                      deleteTrigger.current = event.currentTarget;
                      remove.reset();
                      setDeletedName('');
                      setRemoving(variant);
                    }}
                  >
                    <Trash2 size={15} aria-hidden="true" /> Eliminar
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <form className="form-stack" onSubmit={submit} key={current?.id ?? String(editing)}>
          <Field label="Nombre de la tarifa" htmlFor="variant-name">
            <input
              id="variant-name"
              name="name"
              maxLength={120}
              required
              defaultValue={initial?.name}
            />
          </Field>
          <div className="form-grid">
            <Field label="Especie" htmlFor="variant-species">
              <SelectField
                id="variant-species"
                name="species"
                defaultValue={initial?.species ?? 'any'}
                options={[
                  { value: 'any', label: 'Cualquiera admitida' },
                  ...service.species.map((species) => ({ value: species, label: species })),
                ]}
              />
            </Field>
            <Field label="Tipo de manto" htmlFor="variant-coat">
              <SelectField
                id="variant-coat"
                name="coat"
                defaultValue={initial?.coat ?? 'any'}
                options={[
                  { value: 'any', label: 'Cualquiera' },
                  ...coatOptions.map((coat) => ({ value: coat, label: coat })),
                ]}
              />
            </Field>
            <Field
              label="Raza"
              htmlFor="variant-breed"
              hint="En blanco se aplica a cualquier raza."
            >
              <input
                id="variant-breed"
                name="breed"
                maxLength={80}
                defaultValue={initial?.breed ?? ''}
              />
            </Field>
            <Field label="Prioridad" htmlFor="variant-priority">
              <input
                id="variant-priority"
                name="priority"
                type="number"
                min={1}
                max={9999}
                required
                defaultValue={initial?.priority ?? priority}
              />
            </Field>
            <Field label="Desde (kg, incluido)" htmlFor="variant-min-weight">
              <input
                id="variant-min-weight"
                name="minWeight"
                type="number"
                min="0.1"
                max="150"
                step="0.1"
                defaultValue={initial?.minWeight ?? ''}
              />
            </Field>
            <Field label="Hasta (kg, excluido)" htmlFor="variant-max-weight">
              <input
                id="variant-max-weight"
                name="maxWeight"
                type="number"
                min="0.1"
                max="150"
                step="0.1"
                defaultValue={initial?.maxWeight ?? ''}
              />
            </Field>
            <Field label="Precio (€)" htmlFor="variant-price">
              <input
                id="variant-price"
                name="price"
                type="number"
                min="0"
                max="99999999.99"
                step="0.01"
                required
                defaultValue={
                  initial?.price ?? (service.requiresMatchingTariff ? undefined : service.price)
                }
              />
            </Field>
            <Field
              label="Precio máximo (€)"
              htmlFor="variant-price-max"
              hint="Déjalo vacío para un precio único."
            >
              <input
                id="variant-price-max"
                name="priceMax"
                type="number"
                min="0"
                max="99999999.99"
                step="0.01"
                defaultValue={initial?.priceMax ?? ''}
              />
            </Field>
            {service.maintenanceBaseId ? (
              <p>La duración se toma de la tarifa del servicio habitual.</p>
            ) : (
              <Field label="Duración (minutos)" htmlFor="variant-duration">
                <input
                  id="variant-duration"
                  name="duration"
                  type="number"
                  min="1"
                  max="1440"
                  required
                  defaultValue={
                    initial?.duration ??
                    (service.requiresMatchingTariff ? undefined : Math.min(service.duration, 1440))
                  }
                />
              </Field>
            )}
          </div>
          <label className="checkbox-line">
            <input type="checkbox" name="active" defaultChecked={initial?.active ?? false} />{' '}
            Publicar tarifa
          </label>
          {save.isError && (
            <Notice error>
              No se pudo guardar la tarifa. Revisa los límites, el precio y que la prioridad sea
              única.
            </Notice>
          )}
          <Button type="submit" disabled={save.isPending}>
            Guardar tarifa
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={save.isPending}
            onClick={() => setEditing(undefined)}
          >
            Volver a tarifas
          </Button>
        </form>
      )}
      {removing && (
        <Modal
          title={`Eliminar «${removing.rule.name}»`}
          description="Las citas ya reservadas conservan su precio, duración y hora."
          open
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            const trigger = deleteTrigger.current;
            (trigger?.isConnected ? trigger : searchInput.current)?.focus();
          }}
          onOpenChange={(open) => {
            if (!open && !remove.isPending) setRemoving(undefined);
          }}
        >
          <div className="form-stack">
            <p>
              Las nuevas reservas usarán otra tarifa compatible si existe. Si el servicio exige una
              tarifa y ninguna coincide, esa mascota no podrá reservar el servicio.
            </p>
            {remove.isError && (
              <Notice error>No se pudo eliminar la tarifa. Inténtalo de nuevo.</Notice>
            )}
            <div className="catalog-tariff-actions">
              <Button
                type="button"
                variant="outline"
                disabled={remove.isPending}
                onClick={() => setRemoving(undefined)}
              >
                Volver
              </Button>
              <Button
                type="button"
                variant="danger"
                disabled={remove.isPending}
                onClick={() => remove.mutate(removing)}
              >
                {remove.isPending ? 'Eliminando…' : 'Confirmar eliminación'}
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </CatalogWorkspace>
  );
}
