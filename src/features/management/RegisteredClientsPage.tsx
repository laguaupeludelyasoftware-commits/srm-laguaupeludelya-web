import { DniField } from '../customer/DniField';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  Cat,
  Dog,
  Mail,
  Phone,
  Plus,
  ShieldCheck,
  Trash2,
  UserRound,
} from 'lucide-react';
import { useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { PageHeading } from '../../components/layout';
import { Button, EmptyState, Field, Modal, Notice } from '../../components/ui';
import { ClientPets } from '../customer/ClientPets';
import { InlineBookingProfile } from './InlineBookingProfile';
import { ownerRequest, ownerToken } from './OwnerAccess';
import {
  ManagementPagination,
  useManagementSearch,
  type ManagementPage,
} from './ManagementPagination';
import { ManagementClientProfile, ManagementPetProfile } from './ManagementProfile';
import { clientLabel } from './clientLabel';

interface RegisteredClient {
  id: string;
  name: string;
  alias?: string | null;
  email: string | null;
  emailVerified: boolean;
  phone?: string;
  hasAccount?: boolean;
  inPersonValidated: boolean;
  pets?: { id: string; name: string; species: 'Perro' | 'Gato' }[];
}

/** Directorio de clientes con cuenta web o ficha presencial. */
export function RegisteredClientsPage() {
  const token = ownerToken();
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(0);
  const [confirming, setConfirming] = useState(false);
  const removeButton = useRef<HTMLButtonElement>(null);
  const [creating, setCreating] = useState(false);
  const [savingClient, setSavingClient] = useState(false);
  const term = useManagementSearch(search);
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const selectedId = params.get('cliente');
  const petId = params.get('mascota');
  const queryClient = useQueryClient();
  const identity = useMutation({
    mutationFn: async (data: FormData) => {
      await ownerRequest('/api/management/clients/' + selectedId + '/identity', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(Object.fromEntries(data)),
      });
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['registered-clients'] }),
  });
  const clientsKey = ['registered-clients', token];
  const clients = useQuery({
    queryKey: [...clientsKey, page, term],
    enabled: !selectedId,
    gcTime: 0,
    retry: false,
    queryFn: async ({ signal }): Promise<ManagementPage<RegisteredClient>> =>
      (
        await ownerRequest(
          `/api/management/clients/page?${new URLSearchParams({ page: String(page), q: term })}`,
          { signal },
        )
      ).json(),
  });
  const summary = useQuery({
    queryKey: [...clientsKey, 'summary', selectedId],
    enabled: !!selectedId,
    retry: false,
    queryFn: async ({ signal }): Promise<RegisteredClient> =>
      (
        await ownerRequest(
          `/api/management/clients/${encodeURIComponent(selectedId ?? '')}/summary`,
          { signal },
        )
      ).json(),
  });
  const validation = useMutation({
    mutationFn: async (clientId: string) => {
      const response = await fetch(
        `/api/management/clients/${encodeURIComponent(clientId)}/in-person-validation`,
        { method: 'PUT', headers: { Authorization: `Bearer ${token}` } },
      );
      if (!response.ok) throw new Error();
    },
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: clientsKey }),
        queryClient.invalidateQueries({ queryKey: ['owner-notifications'] }),
      ]),
  });
  const removal = useMutation({
    mutationFn: async (id: string) => {
      const response = await fetch(`/api/management/clients/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (response.status === 409)
        throw new Error(
          'Hay citas o solicitudes activas. Resuélvelas en la agenda antes de eliminar la ficha.',
        );
      if (!response.ok) throw new Error('No se pudo eliminar el cliente.');
    },
    onSuccess: async (_, deletedId) => {
      setConfirming(false);
      setPage(0);
      navigate('/gestion/clientes', { replace: true });
      queryClient.removeQueries({ queryKey: [...clientsKey, 'summary', deletedId], exact: true });
      queryClient.removeQueries({
        queryKey: [
          'management-profile',
          `/api/management/clients/${encodeURIComponent(deletedId)}`,
        ],
        exact: true,
      });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: clientsKey }),
        queryClient.invalidateQueries({ queryKey: ['booking-clients'] }),
        queryClient.invalidateQueries({ queryKey: ['owner-agenda'] }),
      ]);
    },
  });
  const deletedSelection = removal.isSuccess && removal.variables === selectedId;
  const selected = selectedId && !deletedSelection ? summary.data : undefined;
  const selectedLabel = selected
    ? clientLabel(selected.name, selected.alias)
    : 'Clientes y mascotas';
  const listing = selectedId ? summary : clients;
  const validationPanel = selected && selected.hasAccount !== false && (
    <section
      className={`panel settings-panel client-validation${selected.inPersonValidated ? '' : ' client-validation-pending'}`}
      aria-labelledby="booking-validation"
    >
      <div>
        <h2 className="client-card-heading" id="booking-validation">
          <ShieldCheck aria-hidden="true" /> Validación presencial
        </h2>
        <p role="status">
          {selected.inPersonValidated
            ? 'Cuenta validada. Puede reservar más de una cita futura.'
            : 'Pendiente de validar. El límite inicial es de una cita futura.'}
        </p>
        {validation.isError && validation.variables === selected.id && (
          <Notice error>No se pudo validar la cuenta. Vuelve a intentarlo.</Notice>
        )}
      </div>
      {!selected.inPersonValidated && (
        <Button
          type="button"
          disabled={validation.isPending}
          onClick={() => validation.mutate(selected.id)}
        >
          {validation.isPending ? 'Validando…' : 'Validar cliente'}
        </Button>
      )}
    </section>
  );

  return (
    <>
      <PageHeading
        title={petId ? 'Ficha de la mascota' : selectedLabel}
        detail={
          selected
            ? petId
              ? selectedLabel
              : (selected.email ?? 'Ficha presencial sin cuenta web.')
            : undefined
        }
        action={
          !selectedId && (
            <Button type="button" onClick={() => setCreating(true)}>
              <Plus size={17} aria-hidden="true" /> Nuevo cliente
            </Button>
          )
        }
      />
      <Modal
        title="Nuevo cliente"
        description="Da de alta al cliente y a su primera mascota."
        open={creating}
        onOpenChange={(open) => {
          if (!savingClient) setCreating(open);
        }}
      >
        <InlineBookingProfile
          saving={savingClient}
          setSaving={setSavingClient}
          onBack={() => setCreating(false)}
          backLabel="Cancelar"
          onSaved={(_, client) => {
            if (!client) return;
            setCreating(false);
            void queryClient.invalidateQueries({ queryKey: clientsKey });
            void queryClient.invalidateQueries({ queryKey: ['booking-clients'] });
            navigate(`/gestion/clientes?cliente=${encodeURIComponent(client.id)}`);
          }}
        />
      </Modal>
      <div className="management-stack">
        {listing.isPending && <p role="status">Cargando clientes…</p>}
        {listing.isError && (
          <>
            <Notice error>No se pudieron consultar los clientes.</Notice>
            <Button type="button" onClick={() => void listing.refetch()}>
              Reintentar
            </Button>
          </>
        )}
        {selected && token && (
          <>
            {!petId && selected.hasAccount === false && (
              <form
                className="panel form-stack"
                onSubmit={(e) => {
                  e.preventDefault();
                  identity.mutate(new FormData(e.currentTarget));
                }}
              >
                <h2>Completar los datos de acceso</h2>
                <p>El cliente podrá activar esta misma cuenta y conservará sus mascotas y citas.</p>
                <label>
                  Correo electrónico
                  <input name="email" type="email" maxLength={254} required />
                </label>
                <label>
                  Teléfono
                  <input name="phone" type="tel" defaultValue={selected.phone} required />
                </label>
                <DniField id="legacy-dni" />
                {identity.isError && (
                  <Notice error>
                    Comprueba el teléfono y que el correo y el documento estén disponibles.
                  </Notice>
                )}
                <Button disabled={identity.isPending} type="submit">
                  Guardar datos de acceso
                </Button>
              </form>
            )}
            {!petId && !selected.inPersonValidated && validationPanel}
            <nav className="choice-row client-profile-nav" aria-label="Navegación de fichas">
              <Button asChild variant="outline">
                <Link to="/gestion/clientes">
                  <ArrowLeft size={16} aria-hidden="true" /> Volver a clientes
                </Link>
              </Button>
              {petId && (
                <Button asChild>
                  <Link to={`?cliente=${encodeURIComponent(selected.id)}`}>
                    <UserRound size={16} aria-hidden="true" /> Volver a la ficha de {selectedLabel}
                  </Link>
                </Button>
              )}
            </nav>
            {petId ? (
              <>
                <ClientPets
                  key={petId}
                  token={token}
                  clientId={selected.id}
                  selectedPetId={petId}
                />
                <ManagementPetProfile
                  key={petId}
                  petId={petId}
                  path={`/api/management/clients/${encodeURIComponent(selected.id)}/pets/${encodeURIComponent(petId)}`}
                />
              </>
            ) : (
              <div className="client-profile-layout">
                <ManagementClientProfile
                  key={selected.id}
                  path={`/api/management/clients/${encodeURIComponent(selected.id)}`}
                  onSaved={() => {
                    void queryClient.invalidateQueries({ queryKey: clientsKey });
                    void queryClient.invalidateQueries({ queryKey: ['booking-clients'] });
                    void queryClient.invalidateQueries({ queryKey: ['owner-agenda'] });
                  }}
                  secondaryAction={(saving) => (
                    <Button
                      type="button"
                      variant="outline"
                      className="client-remove-button"
                      disabled={saving}
                      onClick={(event) => {
                        removeButton.current = event.currentTarget;
                        setConfirming(true);
                      }}
                    >
                      <Trash2 size={16} aria-hidden="true" />
                      Eliminar cliente
                    </Button>
                  )}
                />
                <div className="client-profile-sidebar">
                  <ClientPets
                    key={selected.id}
                    token={token}
                    clientId={selected.id}
                    inPersonValidated={selected.inPersonValidated}
                  />
                  {selected.inPersonValidated && validationPanel}
                </div>
                <Modal
                  title={`¿Eliminar la ficha de ${selectedLabel}?`}
                  description="Se borrarán definitivamente sus datos, sus mascotas y el historial de sus citas. Primero debes resolver las citas y solicitudes activas. De las citas atendidas solo se guardarán la fecha, el servicio y el precio presupuestado, sin vincularlos al cliente."
                  open={confirming}
                  onCloseAutoFocus={(event) => {
                    if (removeButton.current) {
                      event.preventDefault();
                      removeButton.current.focus();
                    }
                  }}
                  onOpenChange={(open) => {
                    if (!open && !removal.isPending) {
                      removal.reset();
                      setConfirming(false);
                    }
                  }}
                >
                  {removal.isError && <Notice error>{removal.error.message}</Notice>}
                  <div className="choice-row">
                    <Button
                      type="button"
                      variant="danger"
                      disabled={removal.isPending}
                      onClick={() => removal.mutate(selected.id)}
                    >
                      Confirmar eliminación
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      disabled={removal.isPending}
                      onClick={() => {
                        removal.reset();
                        setConfirming(false);
                      }}
                    >
                      Cancelar
                    </Button>
                  </div>
                </Modal>
              </div>
            )}
          </>
        )}
        {!selectedId && (
          <>
            <Field
              label="Buscar por nombre, alias, teléfono, correo o mascota"
              htmlFor="registered-client-search"
            >
              <input
                id="registered-client-search"
                type="search"
                value={search}
                maxLength={150}
                onChange={(event) => {
                  setSearch(event.target.value);
                  setPage(0);
                }}
              />
            </Field>
            {clients.data && (
              <ManagementPagination
                label="Paginación de clientes superior"
                itemNames={['cliente', 'clientes']}
                page={page}
                hasNext={clients.data.hasNext}
                totals={clients.data}
                onChange={setPage}
              />
            )}
            {clients.data?.items.length === 0 && (
              <EmptyState title={term ? 'No hay coincidencias' : 'No hay fichas en esta página'}>
                {term
                  ? 'Prueba con otro nombre, alias, teléfono o correo.'
                  : 'Las fichas aparecerán aquí cuando el cliente se registre o lo añadas desde Nueva cita.'}
              </EmptyState>
            )}
            <div className="catalog-grid">
              {clients.data?.items.map((client) => {
                const alias = client.alias?.trim();
                const hasAlias = Boolean(alias && alias !== client.name);
                const displayName = hasAlias ? alias : client.name;
                return (
                  <article className="panel catalog-card client-directory-card" key={client.id}>
                    <header className="client-directory-card-header">
                      <h2>{displayName}</h2>
                      {hasAlias && <span className="badge client-alias-badge">Alias</span>}
                    </header>
                    <div className="client-card-contact">
                      {hasAlias && (
                        <p>
                          <UserRound aria-hidden="true" />
                          <span>Nombre: {client.name}</span>
                        </p>
                      )}
                      {client.email && (
                        <p>
                          <Mail aria-hidden="true" />{' '}
                          <span>
                            {client.email}{' '}
                            <small>
                              {client.emailVerified
                                ? 'Correo verificado'
                                : 'Correo pendiente de verificar'}
                            </small>
                          </span>
                        </p>
                      )}
                      {client.phone && (
                        <p>
                          <Phone aria-hidden="true" /> {client.phone}
                        </p>
                      )}
                    </div>
                    {!!client.pets?.length && (
                      <ul className="client-pet-tags" aria-label="Mascotas">
                        {client.pets.map((pet) => {
                          const Icon = pet.species === 'Gato' ? Cat : Dog;
                          return (
                            <li key={pet.id} data-species={pet.species}>
                              <Icon size={15} aria-hidden="true" />
                              <span>
                                <span className="sr-only">{pet.species}: </span>
                                {pet.name}
                              </span>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                    <div className="client-card-status">
                      <span className={`badge ${client.inPersonValidated ? 'badge-attended' : ''}`}>
                        {client.hasAccount === false
                          ? 'Sin cuenta web'
                          : client.inPersonValidated
                            ? 'Cuenta validada'
                            : 'Pendiente de validación presencial'}
                      </span>
                    </div>
                    <Button asChild variant="outline">
                      <Link to={`?cliente=${encodeURIComponent(client.id)}`}>
                        Ver ficha de {displayName}
                      </Link>
                    </Button>
                  </article>
                );
              })}
            </div>
            {clients.data && (
              <ManagementPagination
                label="Paginación de clientes inferior"
                itemNames={['cliente', 'clientes']}
                page={page}
                hasNext={clients.data.hasNext}
                totals={clients.data}
                onChange={setPage}
              />
            )}
          </>
        )}
      </div>
    </>
  );
}
