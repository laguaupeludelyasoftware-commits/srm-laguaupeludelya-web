import { useState, type FormEvent } from 'react';
import { Button, Field, Notice } from '../../components/ui';
import { whatsappNumber } from '../../lib/whatsapp';
import { DniField } from '../customer/DniField';
import { PetFields, readPetFields, type PetDetails } from '../customer/PetForm';
import { ownerRequest } from './OwnerAccess';

export type BookingClient = {
  id: string;
  name: string;
  alias?: string | null;
  email: string | null;
  phone?: string;
  hasAccount?: boolean;
};
export type BookingPet = PetDetails & { id: string };

export function InlineBookingProfile({
  clientId,
  saving,
  setSaving,
  onBack,
  backLabel = 'Volver a la cita',
  onSaved,
}: {
  clientId?: string;
  saving: boolean;
  setSaving: (saving: boolean) => void;
  onBack: () => void;
  backLabel?: string;
  onSaved: (pet: BookingPet, client?: BookingClient) => void;
}) {
  const [error, setError] = useState('');

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    const form = event.currentTarget;
    const pet = readPetFields(form);
    const data = new FormData(form);
    const phone = String(data.get('clientPhone') ?? '').trim();
    if (!clientId && !whatsappNumber(phone)) {
      setError('Introduce un teléfono válido. Si es extranjero, incluye el prefijo internacional.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const response = await ownerRequest(
        clientId
          ? `/api/management/clients/${encodeURIComponent(clientId)}/pets`
          : '/api/management/clients',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(
            clientId
              ? pet
              : {
                  name: String(data.get('clientName')).trim(),
                  email: String(data.get('clientEmail')).trim(),
                  phone,
                  dni: String(data.get('dni')).trim(),
                  pet,
                },
          ),
        },
      );
      if (clientId) {
        onSaved((await response.json()) as BookingPet);
      } else {
        const created: { client: BookingClient; pet: BookingPet } = await response.json();
        onSaved(created.pet, created.client);
      }
    } catch (failure) {
      setError(
        failure instanceof Error && 'status' in failure && failure.status === 409
          ? clientId
            ? 'Se ha alcanzado el límite de mascotas de esta cuenta.'
            : 'Ya hay una ficha con ese correo o DNI/NIE. Selecciona la ficha existente.'
          : 'No se pudo guardar la ficha. Revisa los datos del cliente y la mascota.',
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className="form-stack" onSubmit={save}>
      <fieldset className="form-stack" disabled={saving}>
        {!clientId && (
          <>
            <legend>Nueva ficha de cliente</legend>
            <Field label="Nombre del cliente" htmlFor="inline-client-name">
              <input id="inline-client-name" name="clientName" maxLength={100} required />
            </Field>
            <Field label="Correo electrónico del cliente" htmlFor="inline-client-email">
              <input
                id="inline-client-email"
                name="clientEmail"
                type="email"
                maxLength={254}
                required
              />
            </Field>
            <Field label="Teléfono de contacto" htmlFor="inline-client-phone">
              <input
                id="inline-client-phone"
                name="clientPhone"
                type="tel"
                autoComplete="tel"
                maxLength={32}
                required
              />
            </Field>
            <DniField id="inline-client-dni" />
          </>
        )}
        <fieldset className="form-stack">
          <legend>Nueva mascota</legend>
          <PetFields species={['Perro', 'Gato']} styledSelect />
        </fieldset>
        {error && <Notice error>{error}</Notice>}
        <div className="dialog-actions">
          <Button type="submit">
            {saving ? 'Guardando…' : clientId ? 'Guardar mascota' : 'Guardar ficha y mascota'}
          </Button>
          <Button type="button" variant="outline" onClick={onBack}>
            {backLabel}
          </Button>
        </div>
      </fieldset>
    </form>
  );
}
