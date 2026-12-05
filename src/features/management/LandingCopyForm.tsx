import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  KeyRound,
  LayoutTemplate,
  Menu,
  PawPrint,
  Pencil,
  UserRound,
} from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Button, Field, Modal, Notice } from '../../components/ui';
import { Brand, PublicFooter, PublicNavigation } from '../../components/layout';
import { initialLandingCopy, type LandingCopy } from '../../data/landing-copy';
import { LandingPage, type LandingFieldEditor } from '../landing/LandingPage';
import { ClientAccess, ClientProfileHero } from '../customer/ClientAccount';
import { ownerRequest, ownerToken } from './OwnerAccess';
import { convertLandingImage } from './landing-image';

const path = '/api/management/landing-copy';
const queryKey = ['owner-landing-copy'];

type Copies = { draft: Partial<LandingCopy>; published: Partial<LandingCopy> };

type ImageField = 'logoImage' | 'photoImage' | 'accessImage' | 'profileImage';

const pages = [
  { id: 'landing', label: 'Portada', Icon: LayoutTemplate },
  { id: 'login', label: 'Inicio de sesión', Icon: KeyRound },
  { id: 'registration', label: 'Registro de clientes', Icon: PawPrint },
  { id: 'profile', label: 'Perfil del cliente', Icon: UserRound },
] as const;
type Page = (typeof pages)[number]['id'];

const textFields: [keyof LandingCopy, string, boolean?][] = [
  ['businessName', 'Nombre público del negocio'],
  ['businessTagline', 'Subtítulo del negocio'],
  ['heroEyebrow', 'Frase sobre el titular'],
  ['heroTitle', 'Titular principal'],
  ['heroEmphasis', 'Parte destacada del titular'],
  ['heroDescription', 'Texto de presentación', true],
  ['carePhraseOne', 'Primera frase de la franja'],
  ['carePhraseTwo', 'Segunda frase de la franja'],
  ['carePhraseThree', 'Tercera frase de la franja'],
  ['carePhraseFour', 'Cuarta frase de la franja'],
  ['logoAlt', 'Descripción alternativa del logotipo'],
  ['servicesEyebrow', 'Frase sobre los servicios'],
  ['servicesTitle', 'Titular de servicios'],
  ['servicesEmphasis', 'Parte destacada del titular de servicios'],
  ['servicesDescription', 'Introducción a los servicios', true],
  ['servicesNote', 'Nota al pie de los servicios', true],
  ['philosophyTitle', 'Titular de filosofía'],
  ['philosophyBody', 'Texto de filosofía', true],
  ['philosophySignatureNote', 'Frase final'],
  ['photoAlt', 'Descripción alternativa de la foto'],
  ['contactEyebrow', 'Frase sobre el contacto'],
  ['contactTitle', 'Titular de contacto'],
  ['contactEmphasis', 'Parte destacada del titular de contacto'],
  ['metaTitle', 'Título de la página'],
  ['metaDescription', 'Descripción de la página', true],
  ['bookingAccessTitle', 'Titular al venir de reservas'],
  ['loginTitle', 'Titular de inicio de sesión'],
  ['loginDescription', 'Texto de inicio de sesión', true],
  ['bookingLoginDescription', 'Texto de acceso desde reservas', true],
  ['registrationTitle', 'Titular de registro'],
  ['registrationDescription', 'Texto de registro', true],
];

const images: { field: ImageField; label: string }[] = [
  { field: 'logoImage', label: 'Sustituir logotipo' },
  { field: 'photoImage', label: 'Sustituir foto de filosofía' },
  { field: 'accessImage', label: 'Sustituir imagen de acceso y registro' },
  { field: 'profileImage', label: 'Sustituir imagen del perfil' },
];

const accessTextLimits: Partial<Record<keyof LandingCopy, number>> = {
  bookingAccessTitle: 100,
  loginTitle: 100,
  registrationTitle: 100,
  loginDescription: 300,
  bookingLoginDescription: 300,
  registrationDescription: 300,
};

const seoHints: Partial<Record<keyof LandingCopy, string>> = {
  businessName:
    'SEO. Google usa el nombre para identificar tu negocio. Escribe el nombre con el que te conocen tus clientes y que aparece en tu ficha de Google.',
  businessTagline:
    'SEO. Este subtítulo explica qué haces a quien visita la portada y ayuda a Google a entender tu actividad. Puedes mencionar la peluquería canina y felina con tus propias palabras.',
  heroTitle:
    'SEO. Es el titular principal de la portada. Elige una frase que ayude a entender tu negocio y que suene natural para tus clientes.',
  heroDescription:
    'SEO. Este texto también lo lee Google. Puedes explicar qué haces y mencionar Cáceres de forma natural cuando ayude a tus clientes a situarte.',
  servicesDescription:
    'SEO. Describe los servicios que realmente ofreces para que tus clientes y Google entiendan qué pueden encontrar aquí.',
  metaTitle:
    'SEO. Es el título de la pestaña y Google puede mostrarlo en sus resultados. Incluye la marca, el servicio y Cáceres en una frase fácil de leer.',
  metaDescription:
    'SEO. Google puede usar este resumen bajo el título del resultado. Cuenta en una frase qué ofreces y dónde estás, pensando en quien busca una peluquería para su mascota.',
};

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
  const [page, setPage] = useState<Page>();
  const [fromBooking, setFromBooking] = useState(false);
  const [registrationStep, setRegistrationStep] = useState<1 | 2>(1);
  const [files, setFiles] = useState<Partial<Record<ImageField, File>>>({});
  const [selection, setSelection] = useState<keyof LandingCopy | 'metadata'>();
  const activeTrigger = useRef<HTMLButtonElement>(null);
  const logoPreview = useImagePreview(files.logoImage);
  const photoPreview = useImagePreview(files.photoImage);
  const accessPreview = useImagePreview(files.accessImage);
  const profilePreview = useImagePreview(files.profileImage);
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
      if (!response.ok) throw new Error('No se pudieron guardar los cambios del contenido web.');
      return response.json();
    },
    onSuccess: async (result, { publish }) => {
      client.setQueryData(queryKey, result);
      setEdits({});
      setFiles({});
      setMessage(publish ? 'Cambios publicados en la web.' : 'Borrador guardado.');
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
      for (const { field } of images) {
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

  if (copies.isPending) return <p role="status">Cargando el contenido web…</p>;
  if (copies.isError) return <Notice error>No se pudo cargar el contenido web.</Notice>;

  const draft = { ...initialLandingCopy, ...copies.data.published, ...copies.data.draft };
  const hasUnpublishedDraft = Object.keys(copies.data.draft).some((key) => {
    const field = key as keyof LandingCopy;
    return copies.data.draft[field] !== copies.data.published[field];
  });
  const busy = preparing || change.isPending;
  const previewCopy = { ...draft, ...edits };
  const image = images.find(({ field }) => field === selection);
  const relatedAlt =
    image?.field === 'logoImage'
      ? 'logoAlt'
      : image?.field === 'photoImage'
        ? 'photoAlt'
        : undefined;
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
    accessImage: accessPreview ?? previewCopy.accessImage,
    profileImage: profilePreview ?? previewCopy.profileImage,
  };

  return (
    <div className="landing-editor">
      {!page ? (
        <section className="panel settings-panel form-stack" aria-labelledby="web-content-choice">
          <h2 id="web-content-choice">Elige qué quieres editar</h2>
          <div className="web-content-choices">
            {pages.map(({ id, label, Icon }) => (
              <Button key={id} type="button" variant="outline" onClick={() => setPage(id)}>
                <Icon size={20} aria-hidden="true" /> {label}
              </Button>
            ))}
          </div>
        </section>
      ) : (
        <div className="web-content-toolbar">
          <Button type="button" variant="outline" onClick={() => setPage(undefined)}>
            <ArrowLeft size={17} aria-hidden="true" /> Elegir otra página
          </Button>
          {page === 'profile' && (
            <p className="muted">
              Esta imagen aparece en la cabecera del perfil en pantallas amplias.
            </p>
          )}
          {(page === 'login' || page === 'registration') && (
            <Field label="Cómo llega el cliente" htmlFor="access-preview-origin">
              <select
                id="access-preview-origin"
                value={fromBooking ? 'booking' : 'direct'}
                onChange={(event) => setFromBooking(event.target.value === 'booking')}
              >
                <option value="direct">Desde la web</option>
                <option value="booking">Desde Reservar cita</option>
              </select>
            </Field>
          )}
          {page === 'registration' && (
            <Field label="Paso del registro" htmlFor="access-preview-step">
              <select
                id="access-preview-step"
                value={registrationStep}
                onChange={(event) => setRegistrationStep(event.target.value === '2' ? 2 : 1)}
              >
                <option value="1">Paso 1 · Tus datos</option>
                <option value="2">Paso 2 · Tu mascota</option>
              </select>
            </Field>
          )}
        </div>
      )}
      {page && (
        <section
          className="landing-editor-canvas"
          aria-label={
            page === 'landing'
              ? 'Vista previa de la portada'
              : page === 'login'
                ? 'Vista previa de inicio de sesión'
                : page === 'registration'
                  ? 'Vista previa del registro'
                  : 'Vista previa del perfil'
          }
        >
          <div className="landing-editor-brand">
            <Brand
              previewCopy={visualCopy}
              renderEditable={page === 'landing' ? renderEditable : (_field, content) => content}
            />
            <PublicNavigation preview />
            <span className="icon-button landing-editor-menu" aria-hidden="true">
              <Menu />
            </span>
          </div>
          {page === 'landing' ? (
            <LandingPage previewCopy={visualCopy} renderEditable={renderEditable} />
          ) : page === 'profile' ? (
            <div className="container client-profile-page">
              <ClientProfileHero
                name="Clara"
                email="clara@example.com"
                image={visualCopy.profileImage}
                renderEditable={renderEditable}
              />
            </div>
          ) : (
            <ClientAccess
              register={page === 'registration'}
              preview={{
                copy: visualCopy,
                edit: renderEditable,
                booking: fromBooking,
                step: registrationStep,
              }}
            />
          )}
          <PublicFooter previewCopy={visualCopy} />
        </section>
      )}
      {page === 'landing' && (
        <div>
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={(event) => {
              activeTrigger.current = event.currentTarget;
              setSelection('metadata');
            }}
          >
            <Pencil size={16} aria-hidden="true" /> Editar metadatos de búsqueda
          </Button>
        </div>
      )}
      <div
        className="landing-editor-actions"
        data-sticky={dirty || hasUnpublishedDraft || undefined}
      >
        {change.isError && <Notice error>{change.error.message}</Notice>}
        {imageError && <Notice error>{imageError}</Notice>}
        {message && <Notice>{message}</Notice>}
        {hasUnpublishedDraft && (
          <p className="muted">
            Al publicar se aplican los cambios guardados de todas las páginas.
          </p>
        )}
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
            Publicar cambios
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
                    maxLength={
                      accessTextLimits[field] ?? (field === 'metaDescription' ? 300 : 4000)
                    }
                    required
                    defaultValue={previewCopy[field]}
                    aria-describedby={seoHints[field] ? `${field}-seo-help` : undefined}
                  />
                ) : (
                  <input
                    id={field}
                    name={field}
                    maxLength={
                      accessTextLimits[field] ??
                      (field === 'metaTitle'
                        ? 120
                        : field === 'logoAlt' || field === 'photoAlt'
                          ? 300
                          : 4000)
                    }
                    required
                    defaultValue={previewCopy[field]}
                    aria-describedby={seoHints[field] ? `${field}-seo-help` : undefined}
                  />
                )}
                {seoHints[field] && (
                  <small id={`${field}-seo-help`} className="muted">
                    {seoHints[field]}
                  </small>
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
