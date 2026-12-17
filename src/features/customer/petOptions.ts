import { useQuery } from '@tanstack/react-query';

export type PetOptions = { minWeight: number; maxWeight: number; step: number; coats: string[] };
export const defaults: PetOptions = {
  minWeight: 0.1,
  maxWeight: 150,
  step: 0.1,
  coats: ['Corto', 'Medio', 'Largo', 'Doble capa', 'Rizado', 'Duro', 'No lo sé'],
};

export function usePetOptions(species: string) {
  return useQuery({
    queryKey: ['pet-options', species],
    staleTime: 30000,
    retry: false,
    enabled: species === 'Perro' || species === 'Gato',
    queryFn: async ({ signal }): Promise<PetOptions> => {
      const response = await fetch('/api/public/pet-options/' + encodeURIComponent(species), {
        signal,
      });
      if (!response.ok) throw Error();
      const options = await response.json();
      if (!options.coats?.length || !options.step) throw Error();
      return options;
    },
  });
}

export function weightProps(options: PetOptions, current?: number | null) {
  const { minWeight: min, maxWeight: max, step } = options;
  const legacy =
    current != null &&
    (current < min ||
      current > max ||
      Math.round((current - min) * 10) % Math.round(step * 10) !== 0);
  return legacy ? { min: 0.1, max: 150, step: 0.1 } : { min, max, step };
}
