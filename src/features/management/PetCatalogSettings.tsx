import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Button, Notice } from '../../components/ui';
import { usePetOptions, type PetOptions } from '../customer/petOptions';
import { CatalogWorkspace } from './CatalogWorkspace';
import { ownerRequest } from './OwnerAccess';

export function PetCatalogSettings({ onClose }: { onClose: () => void }) {
  const [species, setSpecies] = useState('Perro');
  const options = usePetOptions(species);
  const cache = useQueryClient();
  const save = useMutation({
    mutationFn: async (values: PetOptions): Promise<PetOptions> =>
      (
        await ownerRequest('/api/management/pet-options/' + species, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(values),
        })
      ).json(),
    onSuccess: (data) => {
      cache.setQueryData(['pet-options', species], data);
    },
  });
  return (
    <CatalogWorkspace
      title="Mantos y pesos"
      onBack={onClose}
      busy={save.isPending}
      description="Define las opciones de cada especie. Las fichas y tarifas guardadas conservan sus valores."
    >
      <label className="pet-species">
        Especie del catálogo
        <select
          value={species}
          disabled={save.isPending}
          onChange={(event) => {
            save.reset();
            setSpecies(event.target.value);
          }}
        >
          <option>Perro</option>
          <option>Gato</option>
        </select>
      </label>
      {options.isError ? (
        <Button onClick={() => void options.refetch()}>Reintentar carga del catálogo</Button>
      ) : options.data ? (
        <form
          key={species}
          className="pet-settings"
          onChange={() => {
            if (!save.isPending) save.reset();
          }}
          onSubmit={(event) => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            const coats = String(form.get('coats'))
              .split(/\r?\n/)
              .map((x) => x.trim())
              .filter(Boolean);
            const removed = options.data?.coats.filter((name) => !coats.includes(name)) ?? [];
            if (
              removed.length &&
              !window.confirm(
                'Se retirarán de las nuevas selecciones: ' +
                  removed.join(', ') +
                  '. ¿Guardar los cambios?',
              )
            )
              return;
            save.mutate({
              minWeight: Number(form.get('minWeight')),
              maxWeight: Number(form.get('maxWeight')),
              step: Number(form.get('step')),
              coats,
            });
          }}
        >
          <fieldset disabled={save.isPending} className="pet-settings-grid">
            <section>
              <h3>Peso admitido en kilos</h3>
              <div className="form-grid">
                <label>
                  Peso mínimo
                  <input
                    type="number"
                    step="0.1"
                    min="0.1"
                    max="150"
                    required
                    name="minWeight"
                    defaultValue={options.data.minWeight}
                  />
                </label>
                <label>
                  Peso máximo
                  <input
                    type="number"
                    step="0.1"
                    min="0.1"
                    max="150"
                    required
                    name="maxWeight"
                    defaultValue={options.data.maxWeight}
                  />
                </label>
                <label>
                  Incremento
                  <input
                    type="number"
                    step="0.1"
                    min="0.1"
                    max="150"
                    required
                    name="step"
                    defaultValue={options.data.step}
                  />
                </label>
              </div>
              <small>
                El incremento se suma al mínimo hasta llegar al máximo. Por ejemplo, de 1 a 10 kg en
                pasos de 0,5 kg.
              </small>
            </section>
            <section>
              <h3>
                <label htmlFor="pet-coats">Mantos disponibles</label>
              </h3>
              <textarea
                id="pet-coats"
                name="coats"
                required
                rows={5}
                defaultValue={options.data.coats.join('\n')}
              />
              <small>
                Un manto por línea, hasta 20 caracteres por nombre. Cambiar un nombre retira la
                opción anterior y crea una nueva. Revisa las tarifas antes de hacerlo.
              </small>
            </section>
          </fieldset>
          <Button disabled={save.isPending} type="submit">
            Guardar mantos y pesos
          </Button>
          {save.isError && (
            <Notice error>
              Comprueba el intervalo de peso y que haya entre 1 y 60 mantos sin repetir.
            </Notice>
          )}
          {save.isSuccess && <Notice>Opciones guardadas para {species}.</Notice>}
        </form>
      ) : (
        <p>Cargando opciones…</p>
      )}
    </CatalogWorkspace>
  );
}
