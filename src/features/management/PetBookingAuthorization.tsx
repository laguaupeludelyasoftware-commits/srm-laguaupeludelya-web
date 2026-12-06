import { useMutation, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { CalendarCheck } from 'lucide-react';
import { Button, Field, Notice } from '../../components/ui';
import { ownerRequest } from './OwnerAccess';

interface ServiceOption {
  serviceId: string;
  name: string;
  duration: number | null;
}

/** Edita el permiso de reserva directa y la duración por perro y servicio. */
export function PetBookingAuthorization({ petId }: { petId: string }) {
  const path = `/api/management/services/pet-authorizations/${encodeURIComponent(petId)}`;
  const [serviceId, setServiceId] = useState('');
  const options = useQuery({
    queryKey: ['pet-booking-authorizations', petId],
    queryFn: async ({ signal }): Promise<ServiceOption[]> =>
      (await ownerRequest(path, { signal })).json(),
  });
  const save = useMutation({
    mutationFn: (duration: number) =>
      ownerRequest(`${path}/${encodeURIComponent(serviceId)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ duration }),
      }),
    onSuccess: () => options.refetch(),
  });
  const selected = options.data?.find((option) => option.serviceId === serviceId);
  if (options.isError) return <Notice error>No se pudieron cargar las autorizaciones.</Notice>;
  if (!options.data?.length) return null;

  return (
    <section className="panel settings-panel">
      <h2 className="client-card-heading">
        <CalendarCheck aria-hidden="true" /> Autorizaciones de reserva
      </h2>
      <Field label="Servicio" htmlFor="authorization-service">
        <select
          id="authorization-service"
          value={serviceId}
          disabled={save.isPending}
          onChange={(event) => {
            save.reset();
            setServiceId(event.target.value);
          }}
        >
          <option value="">Selecciona un servicio</option>
          {options.data.map((option) => (
            <option key={option.serviceId} value={option.serviceId}>
              {option.name}
            </option>
          ))}
        </select>
      </Field>
      {selected && (
        <form
          className="form-stack"
          key={`${selected.serviceId}:${selected.duration}`}
          onSubmit={(event) => {
            event.preventDefault();
            const duration = Number(new FormData(event.currentTarget).get('duration'));
            save.mutate(duration);
          }}
        >
          <Field
            label="Duración en minutos (0 para pedir aprobación)"
            htmlFor="authorization-duration"
          >
            <input
              id="authorization-duration"
              name="duration"
              type="number"
              min="0"
              max="2147483647"
              required
              defaultValue={selected.duration ?? 0}
            />
          </Field>
          <Button type="submit" disabled={save.isPending}>
            Guardar autorización
          </Button>
          {save.isSuccess && <p role="status">Autorización guardada.</p>}
          {save.isError && <Notice error>No se pudo guardar la autorización.</Notice>}
        </form>
      )}
    </section>
  );
}
