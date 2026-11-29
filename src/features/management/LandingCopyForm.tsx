import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Button, Field, Notice } from '../../components/ui';
import { initialLandingCopy, type LandingCopy } from '../../data/landing-copy';
import { LandingPage } from '../landing/LandingPage';
import { ownerRequest, ownerToken } from './OwnerAccess';
import { SettingsSection } from './SettingsSection';

const path = '/api/management/landing-copy';
const queryKey = ['owner-landing-copy'];

type Copies = { draft: Partial<LandingCopy>; published: Partial<LandingCopy> };

const sections: { title: string; fields: [keyof LandingCopy, string, boolean?][] }[] = [
  {
    title: 'Presentación',
    fields: [
      ['heroEyebrow', 'Frase sobre el titular'],
      ['heroTitle', 'Titular principal'],
      ['heroEmphasis', 'Parte destacada del titular'],
      ['heroDescription', 'Texto de presentación', true],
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
  const change = useMutation({
    mutationFn: async ({
      draft,
      publish,
    }: {
      draft: LandingCopy;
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

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage('');
    const form = new FormData(event.currentTarget);
    const draft = Object.fromEntries(
      Object.keys(initialLandingCopy).map((field) => [field, String(form.get(field)).trim()]),
    ) as LandingCopy;
    change.mutate({ draft, publish: false });
  }

  if (copies.isPending) return <p role="status">Cargando los textos de portada…</p>;
  if (copies.isError) return <Notice error>No se pudieron cargar los textos de portada.</Notice>;

  const draft = { ...initialLandingCopy, ...copies.data.published, ...copies.data.draft };
  const hasUnpublishedDraft = Object.keys(initialLandingCopy).some((key) => {
    const field = key as keyof LandingCopy;
    return draft[field] !== (copies.data.published[field] ?? initialLandingCopy[field]);
  });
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
          <fieldset className="form-stack" key={title} disabled={change.isPending}>
            <legend>{title}</legend>
            {fields.map(([field, label, multiline]) => (
              <Field key={field} label={label} htmlFor={field}>
                {multiline ? (
                  <textarea
                    id={field}
                    name={field}
                    rows={field === 'philosophyBody' ? 8 : 3}
                    maxLength={4000}
                    required
                    defaultValue={draft[field]}
                  />
                ) : (
                  <input
                    id={field}
                    name={field}
                    maxLength={4000}
                    required
                    defaultValue={draft[field]}
                  />
                )}
              </Field>
            ))}
          </fieldset>
        ))}
        <Button type="submit" disabled={change.isPending || !dirty}>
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
          disabled={change.isPending || dirty || !hasUnpublishedDraft}
          onClick={() => {
            setMessage('');
            change.mutate({ draft, publish: true });
          }}
        >
          Publicar textos
        </Button>
      </div>
      {change.isError && <Notice error>{change.error.message}</Notice>}
      {message && <Notice>{message}</Notice>}
      {preview && (
        <section aria-label="Vista previa de la portada" className="landing-copy-preview">
          <div inert>
            <LandingPage previewCopy={preview} />
          </div>
        </section>
      )}
    </div>
  );
}
