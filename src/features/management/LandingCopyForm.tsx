import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Menu, Pencil } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Button, Field, Modal, Notice } from '../../components/ui';
import { Brand, PublicFooter, PublicNavigation } from '../../components/layout';
import { initialLandingCopy, type LandingCopy } from '../../data/landing-copy';
import { LandingPage, type LandingFieldEditor } from '../landing/LandingPage';
import { ownerRequest, ownerToken } from './OwnerAccess';
import { convertLandingImage } from './landing-image';

const path = '/api/management/landing-copy';
const queryKey = ['owner-landing-copy'];

type Copies = { draft: Partial<LandingCopy>; published: Partial<LandingCopy> };

type ImageField = 'logoImage' | 'photoImage';

const sections: {
  id: 'hero' | 'services' | 'philosophy' | 'contact' | 'identity' | 'metadata';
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

const textFields = sections.flatMap((section) => section.fields);
const images = sections.flatMap((section) => (section.image ? [section.image] : []));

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

export function LandingCopyForm() {
  const client = useQueryClient();
  const copies = useQuery({
    queryKey,
    refetchOnWindowFocus: false,
    queryFn: async ({ signal }): Promise<Copies> => (await ownerRequest(path, { signal })).json(),
  });
  const [edits, setEdits] = useState<Partial<LandingCopy>>({});
  const [files, setFiles] = useState<Partial<Record<ImageField, File>>>({});
  const [selection, setSelection] = useState<keyof LandingCopy | 'metadata'>();
  const activeTrigger = useRef<HTMLButtonElement>(null);
  const logoPreview = useImagePreview(files.logoImage);
  const photoPreview = useImagePreview(files.photoImage);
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
        setSelection(undefined);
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

  async function save() {
    if (!copies.data) return;
    setMessage('');
    const draft = {
      ...initialLandingCopy,
      ...copies.data.published,
      ...copies.data.draft,
      ...edits,
    };
    setImageError('');
    setPreparing(true);
    try {
      for (const field of ['logoImage', 'photoImage'] as const) {
        const file = files[field];
        if (file) draft[field] = await convertLandingImage(file);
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
  const image = images.find(({ field }) => field === selection);
  const relatedAlt = image?.field === 'logoImage' ? 'logoAlt' : 'photoAlt';
  const fields = textFields.filter(
    ([field]) =>
      field === selection ||
      (image && field === relatedAlt) ||
      (selection === 'metadata' && (field === 'metaTitle' || field === 'metaDescription')),
  );
  const title =
    selection === 'metadata' ? 'Metadatos de búsqueda' : (image?.label ?? fields[0]?.[1] ?? '');
  const renderEditable: LandingFieldEditor = (field, content, block) => {
    const Wrapper = block ? 'div' : 'span';
    const imageLabel = images.find((entry) => entry.field === field)?.label;
    const fieldLabel = textFields.find(([key]) => key === field)?.[1];
    return (
      <Wrapper className="landing-editable" data-image={imageLabel ? true : undefined}>
        {content}
        <Pencil className="landing-editable-pencil" size={16} aria-hidden="true" />
        <button
          type="button"
          disabled={busy}
          aria-label={imageLabel ?? `Editar ${fieldLabel?.toLocaleLowerCase('es')}`}
          onClick={(event) => {
            activeTrigger.current = event.currentTarget;
            setSelection(field);
          }}
        />
      </Wrapper>
    );
  };

  function applyEdit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    setEdits((previous) => {
      const next = { ...previous };
      for (const [field] of fields) {
        const value = String(values.get(field)).trim();
        if (value === draft[field]) delete next[field];
        else next[field] = value;
      }
      return next;
    });
    if (image) {
      const file = values.get(image.field);
      if (file instanceof File && file.size) {
        setFiles((previous) => ({ ...previous, [image.field]: file }));
      }
    }
    setMessage('');
    setImageError('');
    setSelection(undefined);
  }

  const visualCopy = {
    ...previewCopy,
    logoImage: logoPreview ?? previewCopy.logoImage,
    photoImage: photoPreview ?? previewCopy.photoImage,
  };

  return (
    <div className="landing-editor">
      <nav className="landing-editor-nav" aria-label="Secciones de la portada">
        {sections.map(({ id, title: sectionTitle }) =>
          id === 'metadata' ? (
            <Button
              key={id}
              type="button"
              variant="outline"
              disabled={busy}
              onClick={(event) => {
                activeTrigger.current = event.currentTarget;
                setSelection(id);
              }}
            >
              {sectionTitle}
            </Button>
          ) : (
            <a key={id} href={`#editar-${id}`}>
              {sectionTitle}
            </a>
          ),
        )}
      </nav>
      <section className="landing-editor-canvas" aria-label="Vista previa de la portada">
        <div className="landing-editor-brand" id="editar-identity">
          <Brand previewCopy={visualCopy} renderEditable={renderEditable} />
          <PublicNavigation preview />
          <span className="icon-button landing-editor-menu" aria-hidden="true">
            <Menu />
          </span>
        </div>
        <LandingPage previewCopy={visualCopy} renderEditable={renderEditable} />
        <PublicFooter previewCopy={visualCopy} />
      </section>
      <div
        className="landing-editor-actions"
        data-sticky={dirty || hasUnpublishedDraft || undefined}
      >
        {change.isError && <Notice error>{change.error.message}</Notice>}
        {imageError && <Notice error>{imageError}</Notice>}
        {message && <Notice>{message}</Notice>}
        <div className="row-actions">
          <Button type="button" disabled={busy || !dirty} onClick={() => void save()}>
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
      </div>
      <Modal
        open={Boolean(selection)}
        onOpenChange={(open) => {
          if (!open) setSelection(undefined);
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          activeTrigger.current?.focus({ preventScroll: true });
        }}
        placement="responsive-editor"
        title={title}
        description="Aplica el cambio para revisarlo en la vista previa."
      >
        {selection && (
          <form className="form-stack" key={selection} onSubmit={applyEdit}>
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
            {fields.map(([field, label, multiline]) => (
              <Field key={field} label={label} htmlFor={field}>
                {multiline ? (
                  <textarea
                    id={field}
                    name={field}
                    rows={field === 'philosophyBody' ? 8 : 3}
                    maxLength={field === 'metaDescription' ? 300 : 4000}
                    required
                    defaultValue={previewCopy[field]}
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
                    defaultValue={previewCopy[field]}
                  />
                )}
              </Field>
            ))}
            <Button type="submit">Aplicar cambio</Button>
          </form>
        )}
      </Modal>
    </div>
  );
}
