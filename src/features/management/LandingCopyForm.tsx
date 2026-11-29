import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Button, Field, Notice } from '../../components/ui';
import { Brand } from '../../components/layout';
import { initialLandingCopy, landingImageSource, type LandingCopy } from '../../data/landing-copy';
import { LandingPage } from '../landing/LandingPage';
import { ownerRequest, ownerToken } from './OwnerAccess';
import { SettingsSection } from './SettingsSection';
import { convertLandingImage } from './landing-image';

const path = '/api/management/landing-copy';
const queryKey = ['owner-landing-copy'];

type Copies = { draft: Partial<LandingCopy>; published: Partial<LandingCopy> };

const sections: { title: string; fields: [keyof LandingCopy, string, boolean?][] }[] = [
  {
    title: 'Identidad pública',
    fields: [
      ['businessName', 'Nombre público del negocio'],
      ['businessTagline', 'Subtítulo del negocio'],
      ['logoAlt', 'Descripción alternativa del logotipo'],
      ['photoAlt', 'Descripción alternativa de la foto'],
    ],
  },
  {
    title: 'Metadatos de búsqueda',
    fields: [
      ['metaTitle', 'Título de la página'],
      ['metaDescription', 'Descripción de la página', true],
    ],
  },
  {
    title: 'Presentación',
    fields: [
      ['heroEyebrow', 'Frase sobre el titular'],
      ['heroTitle', 'Titular principal'],
      ['heroEmphasis', 'Parte destacada del titular'],
      ['heroDescription', 'Texto de presentación', true],
      ['heroCaption', 'Pie de la imagen principal'],
      ['heroNote', 'Nota junto a la imagen principal'],
      ['heroNoteDetail', 'Detalle de la nota principal'],
      ['carePhraseOne', 'Primera frase de la franja'],
      ['carePhraseTwo', 'Segunda frase de la franja'],
      ['carePhraseThree', 'Tercera frase de la franja'],
      ['carePhraseFour', 'Cuarta frase de la franja'],
    ],
  },
  {
    title: 'Servicios',
    fields: [
      ['servicesEyebrow', 'Frase sobre los servicios'],
      ['servicesTitle', 'Titular de servicios'],
      ['servicesEmphasis', 'Parte destacada del titular de servicios'],
      ['servicesDescription', 'Introducción a los servicios', true],
      ['servicesNote', 'Nota al pie de los servicios', true],
    ],
  },
  {
    title: 'Filosofía',
    fields: [
      ['philosophyTitle', 'Titular de filosofía'],
      ['philosophyBody', 'Texto de filosofía', true],
      ['philosophySignature', 'Firma'],
      ['philosophyCaption', 'Frase junto a la imagen de filosofía'],
      ['philosophyStampTop', 'Parte superior del sello de filosofía'],
      ['philosophyStampBottom', 'Parte inferior del sello de filosofía'],
      ['philosophySignatureNote', 'Texto bajo la firma'],
    ],
  },
  {
    title: 'Contacto',
    fields: [
      ['contactEyebrow', 'Frase sobre el contacto'],
      ['contactTitle', 'Titular de contacto'],
      ['contactEmphasis', 'Parte destacada del titular de contacto'],
    ],
  },
];

/** Aísla la edición y la vista previa de la portada publicada. */
export function LandingCopyForm() {
  const [editing, setEditing] = useState(false);
  return (
    <SettingsSection title="Textos de portada">
      {editing ? (
        <LandingCopyEditor />
      ) : (
        <Button type="button" onClick={() => setEditing(true)}>
          Editar textos de portada
        </Button>
      )}
    </SettingsSection>
  );
}

function LandingCopyEditor() {
  const client = useQueryClient();
  const copies = useQuery({
    queryKey,
    queryFn: async ({ signal }): Promise<Copies> => (await ownerRequest(path, { signal })).json(),
  });
  const [dirty, setDirty] = useState(false);
  const [preview, setPreview] = useState<LandingCopy>();
  const [message, setMessage] = useState('');
  const [preparing, setPreparing] = useState(false);
  const [imageError, setImageError] = useState('');
  const change = useMutation({
    mutationFn: async ({
      draft,
      publish,
    }: {
      draft: Partial<LandingCopy>;
      publish: boolean;
    }): Promise<Copies> => {
      const response = await fetch(publish ? `${path}/publish` : path, {
        method: publish ? 'POST' : 'PUT',
        headers: { Authorization: `Bearer ${ownerToken()}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(draft),
      });
      if (response.status === 409) {
        await copies.refetch();
        setPreview(undefined);
        throw new Error('El borrador ha cambiado. Revísalo de nuevo.');
      }
      if (!response.ok) throw new Error('No se pudieron guardar los cambios de portada.');
      return response.json();
    },
    onSuccess: async (result, { publish }) => {
      client.setQueryData(queryKey, result);
      setDirty(false);
      setMessage(publish ? 'Textos publicados en la portada.' : 'Borrador guardado.');
      if (publish) await client.invalidateQueries({ queryKey: ['public-business'] });
    },
  });

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage('');
    const form = new FormData(event.currentTarget);
    const draft = Object.fromEntries(
      Object.keys(initialLandingCopy).map((field) => [field, String(form.get(field)).trim()]),
    ) as LandingCopy;
    setImageError('');
    setPreparing(true);
    try {
      for (const field of ['logoImage', 'photoImage'] as const) {
        const file = form.get(field);
        const previous = copies.data?.draft[field] ?? copies.data?.published[field];
        if (file instanceof File && file.size) draft[field] = await convertLandingImage(file);
        else if (previous) draft[field] = previous;
      }
    } catch (error) {
      setImageError(error instanceof Error ? error.message : 'No se pudo preparar la imagen.');
      return;
    } finally {
      setPreparing(false);
    }
    change.mutate({ draft, publish: false });
  }

  if (copies.isPending) return <p role="status">Cargando los textos de portada…</p>;
  if (copies.isError) return <Notice error>No se pudieron cargar los textos de portada.</Notice>;

  const draft = { ...initialLandingCopy, ...copies.data.published, ...copies.data.draft };
  const hasUnpublishedDraft = Object.keys(copies.data.draft).some((key) => {
    const field = key as keyof LandingCopy;
    return copies.data.draft[field] !== copies.data.published[field];
  });
  const busy = preparing || change.isPending;
  return (
    <div className="form-stack">
      <p>Guarda tus cambios como borrador y revisa la vista previa antes de publicarlos.</p>
      <form
        className="form-stack"
        key={JSON.stringify(draft)}
        onChange={() => {
          setDirty(true);
          setPreview(undefined);
          setMessage('');
        }}
        onSubmit={save}
      >
        {sections.map(({ title, fields }) => (
          <fieldset className="form-stack" key={title} disabled={busy}>
            <legend>{title}</legend>
            {fields.map(([field, label, multiline]) => (
              <Field key={field} label={label} htmlFor={field}>
                {multiline ? (
                  <textarea
                    id={field}
                    name={field}
                    rows={field === 'philosophyBody' ? 8 : 3}
                    maxLength={field === 'metaDescription' ? 300 : 4000}
                    required
                    defaultValue={draft[field]}
                  />
                ) : (
                  <input
                    id={field}
                    name={field}
                    maxLength={
                      field === 'metaTitle'
                        ? 120
                        : field === 'logoAlt' || field === 'photoAlt'
                          ? 300
                          : 4000
                    }
                    required
                    defaultValue={draft[field]}
                  />
                )}
              </Field>
            ))}
          </fieldset>
        ))}
        <fieldset className="form-stack" disabled={busy}>
          <legend>Imágenes de portada</legend>
          <p>JPG, PNG o WebP de hasta 12 MB. Al guardar se convierten a WebP.</p>
          <Field label="Sustituir logotipo" htmlFor="logo-image">
            <input
              id="logo-image"
              name="logoImage"
              type="file"
              accept="image/jpeg,image/png,image/webp"
            />
          </Field>
          <Field label="Sustituir foto de filosofía" htmlFor="photo-image">
            <input
              id="photo-image"
              name="photoImage"
              type="file"
              accept="image/jpeg,image/png,image/webp"
            />
          </Field>
        </fieldset>
        <Button type="submit" disabled={busy || !dirty}>
          Guardar borrador
        </Button>
      </form>
      <div className="row-actions">
        <Button
          type="button"
          variant="outline"
          disabled={dirty}
          onClick={() => setPreview(preview ? undefined : draft)}
        >
          {preview ? 'Cerrar vista previa' : 'Vista previa'}
        </Button>
        <Button
          type="button"
          disabled={busy || dirty || !hasUnpublishedDraft}
          onClick={() => {
            setMessage('');
            change.mutate({ draft: copies.data.draft, publish: true });
          }}
        >
          Publicar portada
        </Button>
      </div>
      {change.isError && <Notice error>{change.error.message}</Notice>}
      {imageError && <Notice error>{imageError}</Notice>}
      {message && <Notice>{message}</Notice>}
      {preview && (
        <section aria-label="Vista previa de la portada" className="landing-copy-preview">
          <div inert>
            <Brand previewCopy={preview} />
            <LandingPage previewCopy={preview} />
          </div>
          <p>
            <strong>{preview.metaTitle}</strong>
          </p>
          <p>{preview.metaDescription}</p>
        </section>
      )}
    </div>
  );
}
