import { SettingsSection } from './SettingsSection';
import { useQueryClient } from '@tanstack/react-query';
import { useRef, useState, type FormEvent } from 'react';
import { Globe, Instagram, MapPin, MessageCircle, Pencil, Phone } from 'lucide-react';
import { Button, Field, Modal, Notice } from '../../components/ui';
import { usePublicBusiness } from '../../data/public-business';
import { ownerToken } from './OwnerAccess';

/** Guarda el contacto comercial en la API y actualiza la consulta pública de la landing. */
export function BusinessContactForm() {
  const business = usePublicBusiness();
  const queryClient = useQueryClient();
  const [pending, setPending] = useState(false);
  const [editing, setEditing] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const contact = business.data?.contact;

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setError('');
    setMessage('');
    setPending(true);
    try {
      const response = await fetch('/api/management/contact', {
        method: 'PUT',
        headers: { Authorization: `Bearer ${ownerToken()}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phone: String(data.get('phone')).trim(),
          address: String(data.get('address')).trim(),
          whatsappPhone: String(data.get('whatsappPhone')).trim(),
          instagram: String(data.get('instagram')).trim(),
          mapLocation: String(data.get('mapLocation')).trim(),
        }),
      });
      if (response.status === 401 || response.status === 403) {
        setError('La sesión ya no tiene acceso. Vuelve a iniciar sesión.');
        return;
      }
      if (response.status === 400) {
        setError('Revisa los teléfonos, la dirección y la ubicación del mapa.');
        return;
      }
      if (!response.ok) throw new Error();
      await queryClient.invalidateQueries({ queryKey: ['public-business'] });
      setEditing(false);
      setMessage('Contacto publicado en la web.');
    } catch {
      setError('No se pudo guardar el contacto. Vuelve a intentarlo.');
    } finally {
      setPending(false);
    }
  }

  return (
    <SettingsSection title="Contacto de la web" icon={<Globe size={20} aria-hidden="true" />}>
      {business.isPending && <p role="status">Cargando datos de contacto…</p>}
      {business.isError && <Notice error>No se pudo consultar el contacto.</Notice>}
      {business.isSuccess && (
        <>
          {contact ? (
            <dl className="contact-preview">
              <div>
                <dt>
                  <Phone aria-hidden="true" size={20} /> Llamar al local
                </dt>
                <dd>{contact.phone}</dd>
              </div>
              <div>
                <dt>
                  <MessageCircle aria-hidden="true" size={20} /> Preguntar por WhatsApp
                </dt>
                <dd>{contact.whatsappPhone ?? contact.phone}</dd>
              </div>
              <div>
                <dt>
                  <Instagram aria-hidden="true" size={20} /> Instagram
                </dt>
                <dd>{contact.instagram ? '@' + contact.instagram : 'Oculto'}</dd>
              </div>
              <div>
                <dt>
                  <MapPin aria-hidden="true" size={20} /> Cómo llegar
                </dt>
                <dd>{contact.address}</dd>
                {contact.mapLocation && contact.mapLocation !== contact.address && (
                  <dd className="muted">Destino del mapa: {contact.mapLocation}</dd>
                )}
              </div>
            </dl>
          ) : (
            <p className="muted">Todavía no hay datos de contacto publicados.</p>
          )}
          <div>
            <Button
              type="button"
              onClick={(event) => {
                trigger.current = event.currentTarget;
                setError('');
                setMessage('');
                setEditing(true);
              }}
            >
              <Pencil size={16} aria-hidden="true" /> Editar contacto
            </Button>
          </div>
        </>
      )}
      {message && <Notice>{message}</Notice>}
      <Modal
        open={editing}
        onOpenChange={(open) => {
          if (!open && !pending) setEditing(false);
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          trigger.current?.focus({ preventScroll: true });
        }}
        placement="responsive-editor"
        title="Editar contacto"
        description="Estos datos se verán en la web al publicar."
      >
        {editing && business.isSuccess && (
          <form className="form-stack" onSubmit={save} key={JSON.stringify(contact)}>
            <Field label="Teléfono" htmlFor="business-phone">
              <input
                id="business-phone"
                name="phone"
                type="tel"
                defaultValue={contact?.phone}
                maxLength={16}
                required
              />
            </Field>
            <Field label="Número de WhatsApp" htmlFor="business-whatsapp">
              <input
                id="business-whatsapp"
                name="whatsappPhone"
                type="tel"
                defaultValue={contact?.whatsappPhone ?? contact?.phone}
                maxLength={16}
                required
              />
            </Field>
            <Field label="Usuario de Instagram (opcional)" htmlFor="business-instagram">
              <input
                id="business-instagram"
                name="instagram"
                defaultValue={contact?.instagram ?? ''}
                placeholder="@usuario"
                maxLength={31}
                pattern="@?(?![.])(?!.*[.][.])[a-zA-Z0-9._]{1,30}(?&lt;![.])"
                title="Escribe el usuario con o sin @, sin pegar el enlace."
                aria-describedby="instagram-help"
              />
              <small id="instagram-help">Deja el campo en blanco para ocultar el botón.</small>
            </Field>
            <Field label="Dirección" htmlFor="business-address">
              <input
                id="business-address"
                name="address"
                defaultValue={contact?.address}
                maxLength={255}
                required
              />
            </Field>
            <Field label="Ubicación en el mapa" htmlFor="business-map-location">
              <input
                id="business-map-location"
                name="mapLocation"
                defaultValue={contact?.mapLocation ?? contact?.address}
                maxLength={300}
                required
              />
            </Field>
            {error && <Notice error>{error}</Notice>}
            <Button type="submit" disabled={pending}>
              {pending ? 'Guardando…' : 'Publicar contacto'}
            </Button>
          </form>
        )}
      </Modal>
    </SettingsSection>
  );
}
