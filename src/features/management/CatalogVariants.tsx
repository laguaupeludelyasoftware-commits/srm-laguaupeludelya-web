import { BreedField } from '../customer/BreedField';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef, useState, type FormEvent } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { Button, Field, Modal, Notice } from '../../components/ui';
import { SelectField } from '../../components/SelectField';
import type { Service } from '../../domain/models';
import { CatalogWorkspace } from './CatalogWorkspace';
import { ManagementSearchField, normalizeManagementSearch } from './ManagementSearchField';
import { euros } from '../../domain/rules';
import { defaults, usePetOptions } from '../customer/petOptions';
import { WeightInput } from '../customer/WeightInput';
import { ownerRequest } from './ManualBooking';

type BreedChoice = {
  breed: string;
  breedId?: string | null;
  varietyId?: string | null;
  varietyName?: string | null;
};
type Rule = {
  breeds?: BreedChoice[];
  coats?: string[];
  name: string;
  species: string | null;
  breed?: string | null;
  breedId?: string | null;
  varietyId?: string | null;
  coat?: string | null;
  minWeight: number | null;
  maxWeight: number | null;
  priority: number;
  price: number;
  priceMax: number | null;
  duration: number;
  active: boolean;
};
type Simulated = {
  price: number;
  priceMax?: number;
  duration: number;
  variantName?: string;
  requiresApproval: boolean;
  maintenanceUntil?: string;
  knotMinutes: number;
};
type Simulation = {
  published: Simulated | null;
  proposed: Simulated | null;
  matches: string[];
  extras: { id: string; name: string; price: number; duration: number }[];
  restriction?: string;
  authorized: boolean;
  maintenanceExceptionRequired: boolean;
};
function describe(q: Simulated | null) {
  return q
    ? (q.variantName ?? 'Tarifa base') +
        ' · ' +
        euros(q.price) +
        (q.priceMax != null ? ' – ' + euros(q.priceMax) : '') +
        ' · ' +
        q.duration +
        ' min'
    : 'Sin tarifa compatible';
}
type Variant = { id: string; rule: Rule; varietyName?: string };

function compareQuotes({ published, proposed }: Simulation, minutes: number | null) {
  if (!proposed)
    return published
      ? 'El borrador deja este caso sin cobertura.'
      : 'Sin cobertura en ambos casos.';
  if (!published) return 'El borrador cubre un caso que antes no tenía tarifa.';
  const changes: string[] = [];
  const amount = (delta: number) => (delta > 0 ? '+' : '−') + euros(Math.abs(delta));
  const lower = Math.round((proposed.price - published.price) * 100) / 100;
  const upper =
    Math.round(
      ((proposed.priceMax ?? proposed.price) - (published.priceMax ?? published.price)) * 100,
    ) / 100;
  if (lower !== upper)
    changes.push(
      `mínimo ${lower ? amount(lower) : 'sin cambios'}, máximo ${upper ? amount(upper) : 'sin cambios'}`,
    );
  else if (lower) changes.push(amount(lower));
  const duration = proposed.duration - published.duration;
  if (duration) changes.push(`${duration > 0 ? '+' : ''}${duration} min`);
  if (minutes && published.duration <= minutes !== proposed.duration <= minutes) {
    changes.push(
      proposed.duration <= minutes ? 'ahora cabe en el hueco' : 'deja de caber en el hueco',
    );
  }
  return changes.length ? 'Cambio: ' + changes.join(' · ') : 'Mismo importe y duración.';
}

function weightLabel({ minWeight, maxWeight }: Rule) {
  const format = (weight: number) => weight.toLocaleString('es-ES');
  if (minWeight == null) return maxWeight == null ? null : `Menos de ${format(maxWeight)} kg`;
  if (maxWeight == null) return `Desde ${format(minWeight)} kg`;
  return `De ${format(minWeight)} a menos de ${format(maxWeight)} kg`;
}

function breedChoices(rule: Rule, varietyName?: string): BreedChoice[] {
  return (
    rule.breeds ??
    (rule.breed
      ? [{ breed: rule.breed, breedId: rule.breedId, varietyId: rule.varietyId, varietyName }]
      : [])
  );
}

function coatChoices(rule: Rule) {
  return rule.coats ?? (rule.coat ? [rule.coat] : []);
}

function breedLabel(b: BreedChoice) {
  return [b.breed, b.varietyName].filter(Boolean).join(' · ');
}

function pendingBreed(form: HTMLFormElement): BreedChoice | undefined {
  const data = new FormData(form);
  const breed = String(data.get('breed') ?? '').trim();
  if (!breed) return;
  const varietyId = String(data.get('varietyId') ?? '') || null;
  const select = form.querySelector<HTMLSelectElement>('select[name="varietyId"]');
  return {
    breed,
    breedId: String(data.get('breedId') ?? '') || null,
    varietyId,
    varietyName: varietyId ? select?.selectedOptions[0]?.text : null,
  };
}

export function CatalogVariants({
  service,
  onClose,
}: {
  service: Service & {
    requiresMatchingTariff?: boolean;
    maintenanceBaseId?: string | null;
    knotMinutes?: number;
    allowDirectAuthorization?: boolean;
  };
  onClose: () => void;
}) {
  const path = `/api/management/services/${encodeURIComponent(service.id)}/variants`;
  const cache = useQueryClient();
  const [selectedBreeds, setBreeds] = useState<BreedChoice[]>([]);
  const [coats, setCoats] = useState<string[]>([]);
  const [breedKey, setBreedKey] = useState(0);
  const [breedError, setBreedError] = useState('');
  function resetConditions(variant?: Variant) {
    setBreeds(variant ? breedChoices(variant.rule, variant.varietyName) : []);
    setCoats(variant ? coatChoices(variant.rule) : []);
    setBreedError('');
    setBreedKey((key) => key + 1);
    simulate.reset();
  }
  function checkBreed(b: BreedChoice) {
    const duplicate = selectedBreeds.some(
      (old) =>
        (old.breedId && b.breedId ? old.breedId === b.breedId : old.breed === b.breed) &&
        (!old.varietyId || !b.varietyId || old.varietyId === b.varietyId),
    );
    setBreedError(
      duplicate
        ? 'Esta raza o variedad ya está incluida. Quita la selección anterior para cambiarla.'
        : '',
    );
    return !duplicate;
  }
  const [online, setOnline] = useState(false);
  const [sampleSpecies, setSampleSpecies] = useState(service.species[0]);
  const [sampleExtras, setSampleExtras] = useState<Simulation['extras']>([]);
  const [withKnots, setWithKnots] = useState(false);
  const [minutes, setMinutes] = useState<number | null>(null);
  const simulate = useMutation({
    mutationFn: async (body: unknown): Promise<Simulation> =>
      (
        await ownerRequest(path + '/simulate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        })
      ).json(),
  });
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
  const [species, setSpecies] = useState('any');
  const dog = usePetOptions(service.species.includes('Perro') ? 'Perro' : '').data ?? defaults;
  const cat = usePetOptions(service.species.includes('Gato') ? 'Gato' : '').data ?? defaults;
  const sampleOptions = sampleSpecies === 'Gato' ? cat : dog;
  const actual = species === 'any' && service.species.length === 1 ? service.species[0] : species;
  const limits = actual === 'Gato' ? cat : actual === 'Perro' ? dog : defaults;
  const availableCoats =
    actual === 'any' ? dog.coats.filter((c) => cat.coats.includes(c)) : limits.coats;
  const coatOptions = Array.from(
    new Set([
      ...availableCoats,
      ...(initial && species === (initial.species ?? 'any') ? coatChoices(initial) : []),
    ]),
  );
  const terms = normalizeManagementSearch(search.trim()).split(/\s+/).filter(Boolean);
  const visible = variants.data?.filter(({ rule, varietyName }) => {
    const text = normalizeManagementSearch(
      [
        rule.name,
        rule.species,
        ...breedChoices(rule, varietyName).map(breedLabel),
        ...coatChoices(rule),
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
      await cache.invalidateQueries({
        predicate: (q) => /booking-quote|availability|booking-slots/.test(String(q.queryKey[0])),
      });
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
      await cache.invalidateQueries({
        predicate: (q) => /booking-quote|availability|booking-slots/.test(String(q.queryKey[0])),
      });
      setEditing(undefined);
    },
  });

  function resetSample() {
    simulate.reset();
    setSampleExtras([]);
    setSampleSpecies(service.species[0]);
    setOnline(false);
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const optionalText = (name: string) => String(data.get(name) ?? '').trim() || null;
    const optionalNumber = (name: string) =>
      optionalText(name) === null ? null : Number(data.get(name));
    const pending = pendingBreed(event.currentTarget);
    if (pending && !checkBreed(pending)) return;
    const breeds = pending ? [...selectedBreeds, pending] : selectedBreeds;
    const rule: Rule = {
      name: String(data.get('name')).trim(),
      species: data.get('species') === 'any' ? null : optionalText('species'),
      breeds,
      coats,
      minWeight: optionalNumber('minWeight'),
      maxWeight: optionalNumber('maxWeight'),
      priority: Number(data.get('priority')),
      price: Number(data.get('price')),
      priceMax: optionalNumber('priceMax'),
      duration: service.maintenanceBaseId ? (initial?.duration ?? 1) : Number(data.get('duration')),
      active: data.has('active'),
    };
    if ((event.nativeEvent as SubmitEvent).submitter?.getAttribute('value') === 'simulate') {
      const sampleBreed = optionalText('sampleBreed');

      setWithKnots(data.has('sampleKnots'));
      setMinutes(optionalNumber('sampleMinutes'));
      simulate.mutate(
        {
          editingId: current?.id,
          draft: { ...rule, active: true },
          online,
          lastVisit: optionalText('lastVisit'),
          visitDate: optionalText('visitDate'),
          species: optionalText('sampleSpecies'),
          breed: sampleBreed ?? breeds[0]?.breed ?? '',
          breedId: sampleBreed ? optionalText('sampleBreedId') : breeds[0]?.breedId,
          varietyId: sampleBreed ? optionalText('sampleVarietyId') : breeds[0]?.varietyId,
          weight: optionalNumber('sampleWeight') ?? 10,
          coat: optionalText('sampleCoat'),
          hasKnots: data.has('sampleKnots'),
          extraIds: data.getAll('sampleExtra'),
          authorizedDuration: optionalNumber('sampleDuration'),
        },
        { onSuccess: (result) => setSampleExtras(result.extras) },
      );
      return;
    }
    save.mutate(rule);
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
            <ManagementSearchField
              label="Buscar tarifas"
              placeholder="Buscar por nombre, raza, manto o peso"
              value={search}
              onChange={setSearch}
              inputRef={searchInput}
            />
            <Button
              type="button"
              onClick={() => {
                save.reset();
                setDeletedName('');
                resetSample();
                setSpecies('any');
                resetConditions();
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
                      breedChoices(variant.rule, variant.varietyName).map(breedLabel).join(', '),
                      coatChoices(variant.rule).join(', '),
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
                      resetSample();
                      setSpecies(variant.rule.species ?? 'any');
                      resetConditions(variant);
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
        <form
          className="form-stack"
          onChange={(event) => {
            if (event.target instanceof HTMLInputElement && event.target.name === 'breed')
              setBreedError('');
            simulate.reset();
          }}
          onSubmit={submit}
          key={current?.id ?? String(editing)}
        >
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
            <Field
              label="Especie"
              htmlFor="variant-species"
              hint="Al cambiar de especie se vacían las selecciones de razas y mantos."
            >
              <SelectField
                id="variant-species"
                onValueChange={(value) => {
                  if (value !== species) {
                    setSpecies(value);
                    resetConditions();
                  }
                }}
                name="species"
                defaultValue={initial?.species ?? 'any'}
                options={[
                  { value: 'any', label: 'Cualquiera admitida' },
                  ...service.species.map((species) => ({ value: species, label: species })),
                ]}
              />
            </Field>
            <div className="tariff-coats">
              <strong>Tipos de manto</strong>
              <details>
                <summary
                  aria-label={
                    coats.length
                      ? 'Tipos de manto: ' + coats.join(', ')
                      : 'Tipos de manto: cualquier manto'
                  }
                >
                  {coats.length ? coats.join(', ') : 'Cualquier manto'}
                </summary>
                <div>
                  {coatOptions.map((c) => (
                    <label key={c}>
                      <input
                        type="checkbox"
                        checked={coats.includes(c)}
                        onChange={(event) =>
                          setCoats(
                            event.target.checked
                              ? [...coats, c]
                              : coats.filter((item) => item !== c),
                          )
                        }
                      />
                      {c}
                      {!availableCoats.includes(c) && ' (retirado)'}
                    </label>
                  ))}
                  {coats.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setCoats([]);
                        simulate.reset();
                      }}
                    >
                      Quitar todos los mantos
                    </button>
                  )}
                </div>
              </details>
            </div>
            <section className="tariff-breeds">
              <strong>Razas y variedades</strong>
              <p>
                La tarifa cubre cualquier combinación de las razas y los mantos elegidos. Deja una
                lista vacía para admitir todas sus opciones.
              </p>
              {selectedBreeds.length > 0 && (
                <div className="tariff-tags">
                  {selectedBreeds.map((b, i) => (
                    <button
                      type="button"
                      key={i}
                      aria-label={'Quitar ' + breedLabel(b)}
                      onClick={() => {
                        setBreeds(selectedBreeds.filter((_, index) => index !== i));
                        setBreedError('');
                        simulate.reset();
                      }}
                    >
                      {breedLabel(b)} <span aria-hidden="true">×</span>
                    </button>
                  ))}
                </div>
              )}
              {selectedBreeds.length < 50 ? (
                <div className="tariff-breed-entry">
                  <BreedField
                    key={breedKey}
                    tariff
                    species={species === 'any' ? service.species : [species]}
                    onSelect={() => {
                      simulate.reset();
                      setBreedError('');
                    }}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    onClick={(event) => {
                      const form = event.currentTarget.form!;
                      const input = form.querySelector<HTMLInputElement>('input[name="breed"]')!;
                      if (!input.reportValidity()) return;
                      const b = pendingBreed(form);
                      if (!b) {
                        input.focus();
                        return;
                      }
                      if (!checkBreed(b)) return;
                      setBreeds([...selectedBreeds, b]);
                      setBreedKey((key) => key + 1);
                      simulate.reset();
                    }}
                  >
                    Añadir raza
                  </Button>
                </div>
              ) : (
                <p>Has seleccionado el máximo de 50 razas o variedades.</p>
              )}
              {breedError && <Notice error>{breedError}</Notice>}
            </section>
            <Field
              label="Prioridad"
              htmlFor="variant-priority"
              hint="Primero se compara la variedad, luego la raza y después el manto. Una opción concreta tiene preferencia sobre un grupo. En caso de empate gana la prioridad más alta."
            >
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
              <WeightInput
                id="variant-min-weight"
                name="minWeight"
                options={limits}
                defaultValue={initial?.minWeight}
              />
            </Field>
            <Field label="Hasta (kg, excluido)" htmlFor="variant-max-weight">
              <WeightInput
                id="variant-max-weight"
                name="maxWeight"
                options={limits}
                defaultValue={initial?.maxWeight}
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
          <details>
            <summary>Simular antes de publicar</summary>
            <p>
              Compara una mascota de prueba con la tarifa vigente y el borrador activo. Se usa la
              primera raza si dejas la de prueba vacía.
            </p>
            <div className="form-grid">
              <label>
                Canal de reserva
                <select
                  value={online ? 'online' : 'manual'}
                  onChange={(event) => {
                    setOnline(event.target.value === 'online');
                    setSampleExtras([]);
                  }}
                >
                  <option value="manual">Gestión</option>
                  <option value="online">Reserva online</option>
                </select>
              </label>
              <label>
                Especie de prueba
                <select
                  name="sampleSpecies"
                  value={sampleSpecies}
                  onChange={(event) => setSampleSpecies(event.target.value as typeof sampleSpecies)}
                >
                  {service.species.map((s) => (
                    <option key={s}>{s}</option>
                  ))}
                </select>
              </label>
              <BreedField
                sample
                key={sampleSpecies}
                species={[sampleSpecies]}
                onSelect={simulate.reset}
              />
              <label>
                Peso de prueba (kg)
                <WeightInput
                  name="sampleWeight"
                  key={sampleSpecies + JSON.stringify(sampleOptions)}
                  options={sampleOptions}
                  defaultValue={
                    sampleOptions.minWeight === 0.1 &&
                    sampleOptions.step === 0.1 &&
                    sampleOptions.maxWeight >= 10
                      ? 10
                      : sampleOptions.minWeight
                  }
                />
              </label>
              <label>
                Hueco libre de prueba (minutos)
                <input
                  name="sampleMinutes"
                  type="number"
                  min={1}
                  max={1440}
                  placeholder="Opcional"
                />
                <small>
                  Indica el tiempo útil tras la preparación. Esta prueba no consulta la agenda.
                </small>
              </label>
              <label>
                Manto de prueba
                <select name="sampleCoat">
                  {sampleOptions.coats.map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
              </label>
              {sampleSpecies === 'Perro' && !!service.knotMinutes && (
                <label>
                  <input type="checkbox" name="sampleKnots" /> Con nudos
                </label>
              )}
              {sampleSpecies === 'Perro' &&
                !service.maintenanceBaseId &&
                service.allowDirectAuthorization && (
                  <label>
                    Tiempo autorizado (min)
                    <input type="number" name="sampleDuration" min={1} max={1440} />
                  </label>
                )}
            </div>
            {service.maintenanceBaseId && (
              <div className="form-grid">
                <label>
                  Última visita válida
                  <input name="lastVisit" type="date" />
                </label>
                <label>
                  Fecha de la nueva cita
                  <input name="visitDate" type="date" />
                </label>
                <small>
                  Deja la última visita en blanco para probar una primera cita. La duración procede
                  del servicio habitual.
                </small>
              </div>
            )}
            {sampleExtras.map((extra) => (
              <label key={extra.id}>
                <input type="checkbox" name="sampleExtra" value={extra.id} />
                {extra.name} · +{euros(extra.price)} · +{extra.duration} min
              </label>
            ))}
            <Button type="submit" value="simulate" variant="outline" disabled={simulate.isPending}>
              Comparar tarifas
            </Button>
            {simulate.isError && (
              <Notice error>
                Revisa fechas, condiciones, razas duplicadas y prioridades disponibles.
              </Notice>
            )}
            {simulate.data && (
              <div role="status">
                {simulate.data.restriction ? (
                  <p>{simulate.data.restriction}</p>
                ) : (
                  <>
                    <p>Vigente: {describe(simulate.data.published)}</p>
                    <p>Con el borrador: {describe(simulate.data.proposed)}</p>
                    <p>{compareQuotes(simulate.data, minutes)}</p>
                    {minutes && simulate.data.proposed && (
                      <p>
                        {simulate.data.proposed.duration <= minutes
                          ? 'La cita cabe en el hueco de prueba.'
                          : `Tiempo adicional necesario: ${simulate.data.proposed.duration - minutes} min.`}
                      </p>
                    )}
                    {simulate.data.proposed && (
                      <>
                        {online && (
                          <p>
                            {simulate.data.proposed.requiresApproval
                              ? 'Requiere aprobación de Nazaret.'
                              : 'Reserva directa.'}
                          </p>
                        )}
                        {simulate.data.authorized && <p>Se aplica el tiempo autorizado.</p>}
                        {simulate.data.maintenanceExceptionRequired && (
                          <p>
                            Fuera de plazo. Mantener el precio de iguala requiere que Nazaret
                            confirme la excepción.
                          </p>
                        )}
                        {withKnots && <p>Nudos: +{simulate.data.proposed.knotMinutes} min.</p>}
                        {simulate.data.proposed.maintenanceUntil && (
                          <p>
                            Iguala válida hasta el{' '}
                            {simulate.data.proposed.maintenanceUntil.split('-').reverse().join('/')}{' '}
                            inclusive.
                          </p>
                        )}
                      </>
                    )}
                  </>
                )}
                {simulate.data.matches.length > 1 && (
                  <p>
                    Hay varias coincidencias, por orden de aplicación:{' '}
                    {simulate.data.matches.join(', ')}.
                  </p>
                )}
                {!!simulate.data.extras.length && (
                  <small>Selecciona los extras y vuelve a comparar para incluirlos.</small>
                )}
              </div>
            )}
          </details>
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
