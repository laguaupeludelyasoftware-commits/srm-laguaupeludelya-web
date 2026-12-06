import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ClipboardList, HeartPulse, Save, UserRound, type LucideIcon } from 'lucide-react';
import { useState, type FormEvent, type ReactNode } from 'react';
import { Button, Field, Notice } from '../../components/ui';
import { bookingPrice, statusLabels } from '../../domain/rules';
import { ownerRequest } from './ManualBooking';
import { WhatsAppContact } from './WhatsAppActions';
import { TreatmentSummary, type Treatment } from './TreatmentForm';
import { PetBookingAuthorization } from './PetBookingAuthorization';

function ProfileForm<T>({
  path,
  title,
  icon: Icon,
  fields,
  read,
  onSaved,
  secondaryAction,
}: {
  path: string;
  title: string;
  icon: LucideIcon;
  fields: (value: T) => ReactNode;
  read: (data: FormData) => T;
  onSaved?: () => void;
  secondaryAction?: (saving: boolean) => ReactNode;
}) {
  const profile = useQuery({
    queryKey: ['management-profile', path],
    gcTime: 0,
    queryFn: async ({ signal }): Promise<T> => (await ownerRequest(path, { signal })).json(),
  });
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState<'saved' | 'error'>();
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setResult(undefined);
    try {
      await ownerRequest(path, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(read(new FormData(event.currentTarget))),
      });
      await profile.refetch();
      onSaved?.();
      setResult('saved');
    } catch {
      setResult('error');
    } finally {
      setSaving(false);
    }
  }
  return (
    <section
      className={`panel settings-panel management-profile${secondaryAction ? ' management-client-profile' : ''}`}
    >
      <h2 className="client-card-heading">
        <Icon aria-hidden="true" />
        {title}
      </h2>
      {profile.isPending && <p role="status">Cargando ficha…</p>}
      {profile.isError && <Notice error>No se pudo cargar la ficha.</Notice>}
      {profile.data && (
        <form className="form-stack management-profile-form" onSubmit={save}>
          {fields(profile.data)}
          <div className="management-profile-actions">
            <Button type="submit" disabled={saving}>
              <Save size={16} aria-hidden="true" />
              {saving ? 'Guardando…' : 'Guardar ficha'}
            </Button>
            {secondaryAction?.(saving)}
          </div>
        </form>
      )}
      {result === 'saved' && <Notice>Ficha guardada.</Notice>}
      {result === 'error' && <Notice error>No se pudo guardar la ficha.</Notice>}
    </section>
  );
}

export function ManagementClientProfile({
  path,
  onSaved,
  secondaryAction,
}: {
  path: string;
  onSaved: () => void;
  secondaryAction: (saving: boolean) => ReactNode;
}) {
  return (
    <ProfileForm<{ name: string; phone: string; notes: string; alias?: string | null }>
      path={path}
      title="Ficha del cliente"
      icon={UserRound}
      onSaved={onSaved}
      secondaryAction={secondaryAction}
      read={(data) => ({
        name: String(data.get('name')),
        alias: String(data.get('alias')),
        phone: String(data.get('phone')),
        notes: String(data.get('notes')),
      })}
      fields={(value) => (
        <>
          <Field label="Nombre" htmlFor="profile-client-name">
            <input
              id="profile-client-name"
              name="name"
              defaultValue={value.name}
              maxLength={100}
              required
            />
          </Field>
          <Field
            label="Alias interno"
            htmlFor="profile-client-alias"
            hint="Opcional. Solo se muestra en el panel de gestión."
          >
            <input
              id="profile-client-alias"
              name="alias"
              defaultValue={value.alias ?? ''}
              maxLength={100}
            />
          </Field>
          <Field label="Teléfono de contacto" htmlFor="profile-client-phone">
            <input
              id="profile-client-phone"
              name="phone"
              type="tel"
              defaultValue={value.phone}
              maxLength={32}
            />
          </Field>
          <WhatsAppContact phone={value.phone} />
          <Field label="Notas internas" htmlFor="profile-client-notes">
            <textarea
              id="profile-client-notes"
              name="notes"
              defaultValue={value.notes}
              maxLength={1000}
            />
          </Field>
        </>
      )}
    />
  );
}

type Visit = {
  treatment?: Treatment | null;
  variantName?: string | null;
  priceMax?: number | null;
  id: string;
  startsAt: string;
  serviceName: string;
  status: string;
  duration: number;
  price: number;
};
const historyLabels: Record<string, string> = {
  CONFIRMED: statusLabels.confirmed,
  ATTENDED: statusLabels.attended,
  ABSENT: statusLabels.absent,
  REJECTED: statusLabels.rejected,
  CANCELLED_ON_TIME: 'Cancelada en plazo',
  CANCELLED_LATE: 'Cancelada fuera de plazo',
};

export function ManagementPetProfile({ path, petId }: { path: string; petId: string }) {
  const queryClient = useQueryClient();
  const history = useQuery({
    queryKey: ['management-pet-history', path],
    gcTime: 0,
    queryFn: async ({ signal }): Promise<Visit[]> =>
      (await ownerRequest(`${path}/history`, { signal })).json(),
  });
  return (
    <div className="management-pet-layout">
      <div className="management-pet-care">
        <ProfileForm<{ ageMonths: number | null; healthNotes: string }>
          path={`${path}/details`}
          title="Edad y salud"
          icon={HeartPulse}
          onSaved={() => {
            void queryClient.invalidateQueries({ queryKey: ['client-pets'] });
          }}
          read={(data) => ({
            ageMonths: data.get('age') === '' ? null : Number(data.get('age')),
            healthNotes: String(data.get('health')),
          })}
          fields={(value) => (
            <>
              <Field label="Edad aproximada (meses)" htmlFor="profile-pet-age">
                <input
                  id="profile-pet-age"
                  name="age"
                  type="number"
                  min={0}
                  step={1}
                  defaultValue={value.ageMonths ?? ''}
                />
              </Field>
              <Field label="Enfermedades y observaciones internas" htmlFor="profile-pet-health">
                <textarea
                  id="profile-pet-health"
                  name="health"
                  defaultValue={value.healthNotes}
                  maxLength={1000}
                />
              </Field>
            </>
          )}
        />
        <PetBookingAuthorization petId={petId} />
      </div>
      <section className="panel settings-panel management-pet-history">
        <h2 className="client-card-heading">
          <ClipboardList aria-hidden="true" /> Historial de citas
        </h2>
        {history.isPending && <p role="status">Cargando historial…</p>}
        {history.isError && <Notice error>No se pudo cargar el historial.</Notice>}
        {history.data?.length === 0 && <p>Esta mascota aún no tiene citas anteriores.</p>}
        {history.data?.length ? (
          <ul className="pet-visit-list">
            {history.data.map((visit) => (
              <li key={visit.id}>
                <div className="pet-visit-heading">
                  <strong>{visit.serviceName}</strong>
                  <span className={`badge ${visit.status === 'ATTENDED' ? 'badge-attended' : ''}`}>
                    {historyLabels[visit.status] ?? visit.status}
                  </span>
                </div>
                <p>
                  {visit.startsAt.slice(0, 10).split('-').reverse().join('/')} ·{' '}
                  {visit.startsAt.slice(11, 16)} · {visit.duration} min ·{' '}
                  {bookingPrice(visit.price, visit.priceMax)}
                </p>
                {visit.variantName && <p>Variante: {visit.variantName}</p>}
                {visit.status === 'ATTENDED' &&
                  (visit.treatment ? (
                    <TreatmentSummary treatment={visit.treatment} />
                  ) : (
                    <p>Sin tratamiento registrado.</p>
                  ))}
              </li>
            ))}
          </ul>
        ) : null}
      </section>
    </div>
  );
}
