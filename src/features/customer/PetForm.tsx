import type { FormEvent } from 'react';
import { useState } from 'react';
import { defaults, usePetOptions } from './petOptions';
import { WeightInput } from './WeightInput';
import { BreedField } from './BreedField';
import { Button, Field, Notice } from '../../components/ui';
import { SelectField } from '../../components/SelectField';
import { useDemo } from '../../data/demo-store';
import type { Pet, Species } from '../../domain/models';

export type PetDetails = Omit<Pet, 'id' | 'clientId'> & {
  ageMonths?: number | null;
  birthDate?: string;
  approximateBirth?: boolean;
  breedId?: string;
  varietyId?: string;
};
export const coatOptions = defaults.coats;

/** Lee los campos que comparten el alta real y el formulario de demostración. */
export function readPetFields(form: HTMLFormElement): PetDetails {
  const data = new FormData(form);
  return {
    name: String(data.get('name')).trim(),
    species: String(data.get('species')) as Species,
    weight: Number(data.get('weight')),
    breed: String(data.get('breed')).trim(),
    breedId: String(data.get('breedId') ?? '') || undefined,
    varietyId: String(data.get('varietyId') ?? '') || undefined,
    coat: String(data.get('coat')),
    notes: String(data.get('notes')).trim(),
    birthDate: String(data.get('birthDate') ?? ''),
    approximateBirth: data.has('approximateBirth'),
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

export function BirthFields({ pet }: { pet?: Pick<PetDetails, 'birthDate' | 'approximateBirth'> }) {
  const parts = new Intl.DateTimeFormat('en', {
    timeZone: 'Europe/Madrid',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const today = ['year', 'month', 'day']
    .map((type) => parts.find((p) => p.type === type)?.value)
    .join('-');
  return (
    <div className="form-stack">
      <Field
        label="Fecha de nacimiento"
        htmlFor="pet-birth-date"
        hint="Si no sabes el día exacto, elige una fecha orientativa."
      >
        <input
          id="pet-birth-date"
          name="birthDate"
          type="date"
          min="0001-01-01"
          max={today}
          onInput={(event) => {
            const input = event.currentTarget;
            input.setCustomValidity(
              input.value && (input.value.length > 10 || input.value > today)
                ? 'La fecha de nacimiento no puede ser futura.'
                : '',
            );
          }}
          required
          defaultValue={pet?.birthDate ?? ''}
        />
      </Field>
      <label>
        <input name="approximateBirth" type="checkbox" defaultChecked={pet?.approximateBirth} />{' '}
        Fecha aproximada
      </label>
    </div>
  );
}

/** Campos editables de la ficha de una mascota. */
export function PetFields({
  species,
  pet,
  styledSelect = false,
}: {
  species: Species[];
  pet?: PetDetails;
  styledSelect?: boolean;
}) {
  const [selectedSpecies, setSelectedSpecies] = useState(pet?.species ?? species[0]);
  const catalog = usePetOptions(selectedSpecies);
  const options = catalog.data ?? defaults;
  const previous = selectedSpecies === pet?.species ? pet : undefined;
  const coats =
    previous?.coat && !options.coats.includes(previous.coat)
      ? [previous.coat, ...options.coats]
      : options.coats;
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
          <WeightInput
            id="pet-weight"
            name="weight"
            options={options}
            key={selectedSpecies}
            required
            defaultValue={previous?.weight}
            placeholder="6"
          />
          <small>
            {options.minWeight}–{options.maxWeight} kg · incrementos de {options.step} kg
          </small>
        </Field>
      </div>
      <BirthFields pet={pet} />
      <div className="form-grid">
        <BreedField
          key={selectedSpecies}
          species={[selectedSpecies]}
          initial={pet?.species === selectedSpecies ? pet.breed : ''}
          breedId={pet?.species === selectedSpecies ? pet.breedId : undefined}
          varietyId={pet?.species === selectedSpecies ? pet.varietyId : undefined}
        />
        <Field label="Pelaje" htmlFor="pet-coat">
          <div key={selectedSpecies + coats.join('|')}>
            {petSelect(
              'coat',
              coats,
              previous?.coat ?? (coats.includes('No lo sé') ? 'No lo sé' : coats[0]),
            )}
          </div>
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
