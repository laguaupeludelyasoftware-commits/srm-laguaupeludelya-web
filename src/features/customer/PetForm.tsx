import type { FormEvent } from 'react';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Button, Field, Notice } from '../../components/ui';
import { SelectField } from '../../components/SelectField';
import { useDemo } from '../../data/demo-store';
import type { Pet, Species } from '../../domain/models';

export type PetDetails = Omit<Pet, 'id' | 'clientId'> & { ageMonths?: number | null };
export const coatOptions = ['Corto', 'Medio', 'Largo', 'Doble capa', 'Rizado', 'Duro', 'No lo sé'];

/** Lee los campos que comparten el alta real y el formulario de demostración. */
export function readPetFields(form: HTMLFormElement): PetDetails {
  const data = new FormData(form);
  const ageMonths = data.get('ageMonths');
  return {
    name: String(data.get('name')).trim(),
    species: String(data.get('species')) as Species,
    weight: Number(data.get('weight')),
    breed: String(data.get('breed')).trim(),
    coat: String(data.get('coat')),
    notes: String(data.get('notes')).trim(),
    ...(ageMonths ? { ageMonths: Number(ageMonths) } : {}),
  };
}

/** Alta de mascota ficticia; los campos definitivos se acordarán antes de la API. */
export function PetForm({ clientId, onSaved }: { clientId: string; onSaved: () => void }) {
  const { state, update } = useDemo();
  const [error, setError] = useState('');
  /** Normaliza el formulario y rechaza especies deshabilitadas y pesos no válidos. */
  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const pet = readPetFields(event.currentTarget);
    const { name, species, weight, breed } = pet;
    if (
      !name ||
      !breed ||
      !state.settings.species.includes(species) ||
      weight <= 0 ||
      weight > 150
    ) {
      setError('Revisa el nombre, la especie, el peso y la raza.');
      return;
    }
    update((draft) =>
      draft.pets.push({
        id: crypto.randomUUID(),
        clientId,
        ...pet,
      }),
    );
    onSaved();
  }
  return (
    <form className="form-stack" onSubmit={save}>
      {error && <Notice error>{error}</Notice>}
      <PetFields species={state.settings.species} styledSelect />
      <Button type="submit">Guardar mascota de ejemplo</Button>
    </form>
  );
}

/** Campos editables de la ficha de una mascota. */
export function PetFields({
  species,
  pet,
  styledSelect = false,
  requireAge = false,
  useBreedCatalog = false,
}: {
  species: Species[];
  pet?: PetDetails;
  styledSelect?: boolean;
  requireAge?: boolean;
  useBreedCatalog?: boolean;
}) {
  const [selectedSpecies, setSelectedSpecies] = useState(pet?.species ?? species[0]);
  const breeds = useQuery({
    queryKey: ['public-breeds', selectedSpecies],
    enabled: useBreedCatalog && Boolean(selectedSpecies),
    queryFn: async ({ signal }): Promise<string[]> => {
      const response = await fetch(`/api/public/breeds/${encodeURIComponent(selectedSpecies)}`, {
        signal,
      });
      if (!response.ok) throw new Error('No se pudo cargar el catálogo de razas.');
      return response.json();
    },
  });
  const breedOptions = useBreedCatalog
    ? Array.from(new Set([...(breeds.data ?? []), 'Mestizo']))
    : [];

  function petSelect(name: 'species' | 'coat', choices: readonly string[], defaultValue?: string) {
    const id = `pet-${name}`;
    return styledSelect ? (
      <SelectField
        id={id}
        name={name}
        defaultValue={defaultValue ?? choices[0]}
        onValueChange={
          name === 'species' ? (value) => setSelectedSpecies(value as Species) : undefined
        }
        options={choices.map((choice) => ({ value: choice, label: choice }))}
      />
    ) : (
      <select
        id={id}
        name={name}
        defaultValue={defaultValue}
        onChange={
          name === 'species'
            ? (event) => setSelectedSpecies(event.target.value as Species)
            : undefined
        }
      >
        {choices.map((choice) => (
          <option key={choice}>{choice}</option>
        ))}
      </select>
    );
  }
  return (
    <>
      <Field label="¿Cómo se llama?" htmlFor="pet-name">
        <input id="pet-name" name="name" required maxLength={60} defaultValue={pet?.name} />
      </Field>
      <div className="form-grid">
        <Field label="Especie" htmlFor="pet-species">
          {petSelect('species', species, pet?.species)}
        </Field>
        <Field label="Peso aproximado (kg)" htmlFor="pet-weight">
          <input
            id="pet-weight"
            name="weight"
            type="number"
            min="0.1"
            max="150"
            step="0.1"
            required
            defaultValue={pet?.weight}
            placeholder="6"
          />
        </Field>
      </div>
      {requireAge && (
        <Field label="Edad aproximada (meses)" htmlFor="pet-age">
          <input
            id="pet-age"
            name="ageMonths"
            type="number"
            min={0}
            max={2147483647}
            step={1}
            required
            defaultValue={pet?.ageMonths ?? ''}
          />
        </Field>
      )}
      <div className="form-grid">
        <Field label="Raza" htmlFor="pet-breed" hint="Si es mestizo, indica Mestizo.">
          <input
            id="pet-breed"
            key={useBreedCatalog ? selectedSpecies : undefined}
            name="breed"
            list={useBreedCatalog ? 'pet-breed-options' : undefined}
            required
            pattern={String.raw`.*\S.*`}
            maxLength={80}
            defaultValue={
              !useBreedCatalog || pet?.species === selectedSpecies ? pet?.breed : undefined
            }
          />
          {useBreedCatalog && (
            <datalist id="pet-breed-options">
              {breedOptions.map((breed) => (
                <option key={breed} value={breed} />
              ))}
            </datalist>
          )}
        </Field>
        <Field label="Pelaje" htmlFor="pet-coat">
          {petSelect('coat', coatOptions, pet?.coat ?? 'No lo sé')}
        </Field>
      </div>
      <Field label="Algo que debamos saber (opcional)" htmlFor="pet-notes">
        <textarea
          id="pet-notes"
          name="notes"
          maxLength={500}
          defaultValue={pet?.notes}
          placeholder="Comportamiento, alergias o qué le ayuda a estar tranquilo…"
        />
      </Field>
    </>
  );
}
