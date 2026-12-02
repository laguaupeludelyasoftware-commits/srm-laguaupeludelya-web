import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState, type FormEvent } from 'react';
import { Button, Field, Notice } from '../../components/ui';
import { Brand } from '../../components/layout';
import { initialLandingCopy, type LandingCopy } from '../../data/landing-copy';
import { LandingPage, type LandingSection } from '../landing/LandingPage';
import { ownerRequest, ownerToken } from './OwnerAccess';
import { convertLandingImage } from './landing-image';

const path = '/api/management/landing-copy';
const queryKey = ['owner-landing-copy'];

type Copies = { draft: Partial<LandingCopy>; published: Partial<LandingCopy> };

type PreviewSection = LandingSection | 'identity' | 'metadata';
type ImageField = 'logoImage' | 'photoImage';

const sections: {
  id: PreviewSection;
  title: string;
  image?: { field: ImageField; label: string };
  fields: [keyof LandingCopy, string, boolean?][];
}[] = [
  {
    id: 'identity',
    title: 'Identidad pública',
    fields: [
      ['businessName', 'Nombre público del negocio'],
      ['businessTagline', 'Subtítulo del negocio'],
    ],
  },
  {
    id: 'hero',
    image: { field: 'logoImage', label: 'Sustituir logotipo' },
    title: 'Presentación',
    fields: [
      ['heroEyebrow', 'Frase sobre el titular'],
      ['heroTitle', 'Titular principal'],
      ['heroEmphasis', 'Parte destacada del titular'],
      ['heroDescription', 'Texto de presentación', true],
      ['carePhraseOne', 'Primera frase de la franja'],
      ['carePhraseTwo', 'Segunda frase de la franja'],
      ['carePhraseThree', 'Tercera frase de la franja'],
      ['carePhraseFour', 'Cuarta frase de la franja'],
      ['logoAlt', 'Descripción alternativa del logotipo'],
    ],
  },
  {
    id: 'services',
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
    id: 'philosophy',
    image: { field: 'photoImage', label: 'Sustituir foto de filosofía' },
    title: 'Filosofía',
    fields: [
      ['philosophyTitle', 'Titular de filosofía'],
      ['philosophyBody', 'Texto de filosofía', true],
      ['philosophySignatureNote', 'Frase final'],
      ['photoAlt', 'Descripción alternativa de la foto'],
    ],
  },
  {
    id: 'contact',
    title: 'Contacto',
    fields: [
      ['contactEyebrow', 'Frase sobre el contacto'],
      ['contactTitle', 'Titular de contacto'],
      ['contactEmphasis', 'Parte destacada del titular de contacto'],
    ],
  },
  {
    id: 'metadata',
    title: 'Metadatos de búsqueda',
    fields: [
      ['metaTitle', 'Título de la página'],
      ['metaDescription', 'Descripción de la página', true],
    ],
  },
];

function useImagePreview(file: File | undefined) {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    const next = file ? URL.createObjectURL(file) : undefined;
    setUrl(next);
    return () => {
      if (next) URL.revokeObjectURL(next);
    };
  }, [file]);
  return url;
}

function SectionPreview({
  section,
  copy,
  files,
}: {
  section: PreviewSection;
  copy: LandingCopy;
  files: Partial<Record<ImageField, File>>;
}) {
  const logo = useImagePreview(files.logoImage);
  const photo = useImagePreview(files.photoImage);
  const preview = {
    ...copy,
    logoImage: logo ?? copy.logoImage,
    photoImage: photo ?? copy.photoImage,
  };
  if (section === 'metadata') {
    return (
      <div className="landing-editor-search-preview">
        <strong>{preview.metaTitle}</strong>
        <p>{preview.metaDescription}</p>
      </div>
    );
  }
  return (
    <div inert>
      {section === 'identity' ? (
        <Brand previewCopy={preview} />
      ) : (
        <LandingPage previewCopy={preview} previewSection={section} />
      )}
    </div>
  );
}

export function LandingCopyForm() {
  const client = useQueryClient();
  const copies = useQuery({
    queryKey,
    refetchOnWindowFocus: false,
    queryFn: async ({ signal }): Promise<Copies> => (await ownerRequest(path, { signal })).json(),
  });
  const [edits, setEdits] = useState<Partial<LandingCopy>>({});
  const [files, setFiles] = useState<Partial<Record<ImageField, File>>>({});
  const [preview, setPreview] = useState<PreviewSection>();
  const dirty = Object.keys(edits).length > 0 || Object.values(files).some(Boolean);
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
        setEdits({});
        setFiles({});
        setPreview(undefined);
        throw new Error('El borrador ha cambiado. Revísalo de nuevo.');
      }
      if (!response.ok) throw new Error('No se pudieron guardar los cambios de portada.');
      return response.json();
    },
    onSuccess: async (result, { publish }) => {
      client.setQueryData(queryKey, result);
      setEdits({});
      setFiles({});
      setMessage(publish ? 'Textos publicados en la portada.' : 'Borrador guardado.');
      if (publish) await client.invalidateQueries({ queryKey: ['public-business'] });
    },
  });

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage('');
    const form = new FormData(event.currentTarget);
    const draft = Object.fromEntries(
      (Object.keys(initialLandingCopy) as (keyof typeof initialLandingCopy)[]).map((field) => [
        field,
        form.get(field)?.toString().trim() ??
          copies.data?.draft[field] ??
          copies.data?.published[field] ??
          initialLandingCopy[field],
      ]),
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
  const previewCopy = { ...draft, ...edits };
  return (
    <div className="form-stack">
      <nav className="landing-editor-nav" aria-label="Secciones de la portada">
        {sections.map(({ id, title }) => (
          <a key={id} href={`#editar-${id}`}>
            {title}
          </a>
        ))}
      </nav>
      <form
        className="form-stack"
        key={JSON.stringify(draft)}
        onSubmit={save}
        onChange={(event) => {
          const field = event.target;
          if (!(field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement)) return;
          setMessage('');
          if (field instanceof HTMLInputElement && field.type === 'file') {
            setFiles((previous) => ({ ...previous, [field.name]: field.files?.[0] }));
          } else {
            setEdits((previous) => ({ ...previous, [field.name]: field.value }));
          }
        }}
      >
        {sections.map(({ id, title, fields, image }) => (
          <section
            className="panel landing-editor-section"
            key={id}
            id={`editar-${id}`}
            aria-labelledby={`titulo-editor-${id}`}
          >
            <div className="landing-editor-heading">
              <h2 id={`titulo-editor-${id}`}>{title}</h2>
              <Button
                type="button"
                variant="outline"
                aria-expanded={preview === id}
                onClick={() => setPreview(preview === id ? undefined : id)}
              >
                {preview === id ? 'Ocultar vista previa' : 'Ver vista previa'}
              </Button>
            </div>
            <div className="landing-editor-block" data-preview={preview === id || undefined}>
              {preview === id && (
                <section aria-label={`Vista previa de ${title}`} className="landing-editor-preview">
                  <SectionPreview section={id} copy={previewCopy} files={files} />
                </section>
              )}
              <fieldset
                className="form-stack landing-editor-fields"
                aria-label={title}
                disabled={busy}
              >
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
                {image && (
                  <Field
                    label={image.label}
                    htmlFor={image.field}
                    hint="JPG, PNG o WebP de hasta 12 MB. Al guardar se convierte a WebP."
                  >
                    <input
                      id={image.field}
                      name={image.field}
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                    />
                  </Field>
                )}
              </fieldset>
            </div>
          </section>
        ))}
        <div className="row-actions">
          <Button type="submit" disabled={busy || !dirty}>
            Guardar borrador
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
      </form>
      {change.isError && <Notice error>{change.error.message}</Notice>}
      {imageError && <Notice error>{imageError}</Notice>}
      {message && <Notice>{message}</Notice>}
    </div>
  );
}
