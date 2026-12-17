import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Cat, ChevronRight, Dog, PawPrint, Pencil, Plus, Trash2 } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Button, EmptyState, Modal, Notice } from '../../components/ui';
import { PetFields, readPetFields, type PetDetails } from './PetForm';

type ClientPet = PetDetails & { id: string; activeAppointment?: boolean };
function petsPath(clientId?: string) {
  return clientId
    ? `/api/management/clients/${encodeURIComponent(clientId)}/pets`
    : '/api/auth/client/pets';
}

export function useClientPets(token: string, clientId?: string) {
  const petsUrl = petsPath(clientId);
  return useQuery({
    queryKey: ['client-pets', petsUrl, token],
    gcTime: 0,
    retry: false,
    queryFn: async ({ signal }): Promise<ClientPet[]> => {
      const response = await fetch(petsUrl, {
        headers: { Authorization: `Bearer ${token}` },
        signal,
      });
      if (!response.ok) throw new Error();
      return response.json();
    },
  });
}

/** Lista y modifica mascotas. */
export function ClientPets({
  token,
  clientId,
  selectedPetId,
  inPersonValidated = false,
}: {
  token: string;
  clientId?: string;
  selectedPetId?: string;
  inPersonValidated?: boolean;
}) {
  const queryClient = useQueryClient();
  const petsUrl = petsPath(clientId);
  const queryKey = ['client-pets', petsUrl, token];
  const pets = useClientPets(token, clientId);
  const limit = inPersonValidated ? 15 : 3;
  const atLimit = pets.data != null && pets.data.length >= limit;
  const [editing, setEditing] = useState<ClientPet | 'new' | null>(null);
  const [removing, setRemoving] = useState<ClientPet | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const current = editing && editing !== 'new' ? editing : undefined;

  function open(pet: ClientPet | 'new') {
    setMessage('');
    setError('');
    setEditing(pet);
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const details = readPetFields(event.currentTarget);
    setSaving(true);
    setError('');
    try {
      const response = await fetch(
        current ? `${petsUrl}/${encodeURIComponent(current.id)}` : petsUrl,
        {
          method: current ? 'PUT' : 'POST',
          headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
          body: JSON.stringify(details),
        },
      );
      if (response.status === 400) {
        setError('Revisa el nombre, la especie, el peso y la raza de la mascota.');
        return;
      }
      if (response.status === 409) {
        setError(
          current
            ? 'Esta mascota tiene una cita activa. Podrás editarla cuando termine.'
            : 'Se ha alcanzado el límite de mascotas de esta cuenta.',
        );
        void pets.refetch();
        return;
      }
      if (response.status === 401 || response.status === 403) {
        setError('Vuelve a iniciar sesión para guardar la mascota.');
        return;
      }
      if (!response.ok) throw new Error();
      const saved: ClientPet = await response.json();
      queryClient.setQueryData<ClientPet[]>(queryKey, (previous) =>
        [...(previous ?? []).filter((pet) => pet.id !== saved.id), saved].sort((a, b) =>
          a.name.localeCompare(b.name, 'es'),
        ),
      );
      void queryClient.invalidateQueries({ queryKey });
      void queryClient.invalidateQueries({
        predicate: ({ queryKey }) =>
          /quote|availability|booking-slots|booking-pets/.test(String(queryKey[0])),
      });
      if (clientId) {
        void queryClient.invalidateQueries({ queryKey: ['registered-clients'] });
        void queryClient.invalidateQueries({ queryKey: ['booking-clients'] });
      }
      setEditing(null);
      setMessage(current ? 'Mascota actualizada.' : 'Mascota añadida.');
    } catch {
      setError('No se pudo guardar la mascota. Vuelve a intentarlo.');
    } finally {
      setSaving(false);
    }
  }

  async function remove() {
    if (!removing) return;
    setSaving(true);
    setError('');
    try {
      const response = await fetch(`${petsUrl}/${encodeURIComponent(removing.id)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (response.status === 409) {
        setError(
          'Para eliminar esta mascota debe quedar otra en tu cuenta y la mascota no puede tener una cita activa.',
        );
        void pets.refetch();
        return;
      }
      if (!response.ok) throw new Error();
      queryClient.setQueryData<ClientPet[]>(queryKey, (previous) =>
        previous?.filter((pet) => pet.id !== removing.id),
      );
      void pets.refetch();
      setRemoving(null);
      setMessage('Mascota eliminada.');
    } catch {
      setError('No se pudo eliminar la mascota. Vuelve a intentarlo.');
    } finally {
      setSaving(false);
    }
  }

  const form = (
    <form className="form-stack" onSubmit={save} key={current?.id ?? 'new'}>
      <PetFields species={['Perro', 'Gato']} pet={current} styledSelect={!!clientId} />
      {error && <Notice error>{error}</Notice>}
      <Button type="submit" disabled={saving}>
        {saving ? 'Guardando…' : 'Guardar mascota'}
      </Button>
    </form>
  );

  const managementOverview = Boolean(clientId && !selectedPetId);
  const visiblePets = pets.data?.filter((pet) => !selectedPetId || pet.id === selectedPetId);
  return (
    <section
      className={
        managementOverview
          ? 'panel settings-panel client-pets-panel'
          : clientId
            ? 'panel settings-panel management-pet-identity'
            : 'profile-pets'
      }
    >
      {!selectedPetId && (
        <div className="section-bar">
          <h2 className={managementOverview ? 'client-card-heading' : undefined}>
            {managementOverview && <PawPrint aria-hidden="true" />}
            {clientId ? 'Mascotas' : 'Mis mascotas'}
          </h2>
          <Button type="button" onClick={() => open('new')} disabled={!pets.isSuccess || atLimit}>
            <Plus size={17} /> Añadir mascota
          </Button>
        </div>
      )}
      {!selectedPetId && atLimit && (
        <Notice>Se ha alcanzado el límite de {limit} mascotas de esta cuenta.</Notice>
      )}
      {message && <Notice>{message}</Notice>}
      {pets.isPending && (
        <p role="status">{managementOverview ? 'Cargando mascotas…' : 'Cargando tus mascotas…'}</p>
      )}
      {pets.isError && (
        <>
          <Notice error>
            {managementOverview
              ? 'No se pudieron consultar las mascotas.'
              : 'No se pudieron consultar tus mascotas.'}
          </Notice>
          <Button type="button" onClick={() => void pets.refetch()}>
            Reintentar
          </Button>
        </>
      )}
      {selectedPetId && visiblePets?.length === 0 && (
        <Notice error>No se encontró la mascota en la ficha de este cliente.</Notice>
      )}
      {!selectedPetId && visiblePets?.length === 0 && (
        <EmptyState title="Todavía no hay mascotas">
          Añade una mascota para guardar su ficha.
        </EmptyState>
      )}
      <div className={clientId ? 'management-pet-list' : 'profile-pet-grid'}>
        {visiblePets?.map((pet) => {
          const PetIcon = pet.species === 'Gato' ? Cat : Dog;
          const details = (
            <>
              <h3>{pet.name}</h3>
              <p>
                {pet.species} · {pet.weight.toLocaleString('es-ES')} kg · Pelaje: {pet.coat}
              </p>
              {pet.breed && <p>Raza: {pet.breed}</p>}
              {pet.ageMonths != null && (
                <p>
                  Edad{pet.approximateBirth ? ' aproximada' : ''}: {pet.ageMonths} meses
                </p>
              )}
              {pet.notes && <p>{pet.notes}</p>}
            </>
          );
          const editButton = (
            <Button
              type="button"
              variant="outline"
              aria-label={'Editar a ' + pet.name}
              onClick={() => open(pet)}
              disabled={!clientId && pet.activeAppointment}
            >
              <Pencil size={15} aria-hidden="true" /> {clientId ? 'Editar a ' + pet.name : 'Editar'}
            </Button>
          );
          if (clientId) {
            return (
              <article key={pet.id} className="management-pet-card">
                <span className="management-pet-icon" aria-hidden="true">
                  <PetIcon size={28} strokeWidth={1.5} />
                </span>
                <div className="management-pet-copy">
                  {selectedPetId ? <h2>{pet.name}</h2> : <h3>{pet.name}</h3>}
                  <p>
                    {pet.species} · {pet.weight.toLocaleString('es-ES')} kg
                    {pet.breed && ` · ${pet.breed}`}
                  </p>
                  <p>Pelaje: {pet.coat}</p>
                  {pet.ageMonths != null && (
                    <p>
                      Edad{pet.approximateBirth ? ' aproximada' : ''}: {pet.ageMonths} meses
                    </p>
                  )}
                  {pet.notes && <p>{pet.notes}</p>}
                </div>
                <div className="management-pet-actions">
                  {!selectedPetId && (
                    <Button asChild>
                      <Link
                        to={`?cliente=${encodeURIComponent(clientId)}&mascota=${encodeURIComponent(pet.id)}`}
                      >
                        Ver ficha de {pet.name}
                        <ChevronRight size={16} aria-hidden="true" />
                      </Link>
                    </Button>
                  )}
                  {editButton}
                </div>
              </article>
            );
          }

          return (
            <article key={pet.id} className="panel profile-pet-card">
              <div className="profile-pet-art" data-species={pet.species} aria-hidden="true">
                <PawPrint className="profile-pet-watermark" strokeWidth={1} />
                <span>
                  <PetIcon size={34} strokeWidth={1.5} />
                </span>
              </div>
              <div className="profile-pet-details">{details}</div>
              <div className="profile-pet-actions">
                {editButton}
                <Button
                  type="button"
                  variant="ghost"
                  aria-label={'Eliminar a ' + pet.name}
                  disabled={pet.activeAppointment || pets.data?.length === 1}
                  onClick={() => {
                    setError('');
                    setMessage('');
                    setRemoving(pet);
                  }}
                >
                  <Trash2 size={16} aria-hidden="true" /> Eliminar
                </Button>
              </div>
              <div className="profile-pet-limits">
                {pet.activeAppointment && (
                  <p className="muted">
                    Podrás editar o eliminar esta ficha cuando termine su cita activa.
                  </p>
                )}
                {pets.data?.length === 1 && (
                  <p className="muted">Añade otra mascota antes de eliminar esta ficha.</p>
                )}
              </div>
            </article>
          );
        })}
      </div>
      <Modal
        title={current ? `Editar a ${current.name}` : 'Añadir mascota'}
        open={editing !== null}
        description={
          clientId
            ? 'Estos datos se guardarán en la ficha de la mascota.'
            : 'Estos datos se guardarán en tu cuenta.'
        }
        onOpenChange={(visible) => {
          if (!visible && !saving) setEditing(null);
        }}
      >
        {form}
      </Modal>
      <Modal
        title={`Eliminar a ${removing?.name ?? ''}`}
        open={Boolean(removing)}
        description="La mascota dejará de aparecer en tu cuenta. Sus visitas anteriores seguirán en el historial."
        onOpenChange={(visible) => {
          if (!visible && !saving) setRemoving(null);
        }}
      >
        <div className="form-stack">
          {error && <Notice error>{error}</Notice>}
          <Button type="button" disabled={saving} onClick={() => void remove()}>
            {saving ? 'Eliminando…' : 'Eliminar mascota'}
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={saving}
            onClick={() => setRemoving(null)}
          >
            Cancelar
          </Button>
        </div>
      </Modal>
    </section>
  );
}
