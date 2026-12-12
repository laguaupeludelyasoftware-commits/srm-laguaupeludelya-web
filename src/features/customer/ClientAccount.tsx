import { useEffect, useState, type FormEvent } from 'react';
import { ArrowRight, CalendarDays, KeyRound, Mail, MailCheck, PawPrint } from 'lucide-react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { whatsappNumber } from '../../lib/whatsapp';
import { DniField } from './DniField';
import { Button, Field, Notice } from '../../components/ui';
import { initialLandingCopy, landingImageSource, type LandingCopy } from '../../data/landing-copy';
import { usePublicBusiness } from '../../data/public-business';
import type { LandingFieldEditor } from '../landing/LandingPage';
import {
  bookingReturnTo,
  getClientToken,
  registrationBookingKey,
  sessionKey,
  useClientProfile,
} from './client-session';
import { ClientPets } from './ClientPets';
import { OnlineBooking } from './OnlineBooking';
import { ReminderPreference } from './ReminderPreference';
import { emailVerificationPendingPath, PendingEmailVerification } from './EmailVerification';
import { PetFields, readPetFields, type PetDetails } from './PetForm';

/** Registro y entrada de clientes mediante correo y contraseña. */
export function ClientAccess({
  register = false,
  preview,
}: {
  register?: boolean;
  preview?: { copy: LandingCopy; edit: LandingFieldEditor; booking: boolean; step: 1 | 2 };
}) {
  const navigate = useNavigate();
  const { state } = useLocation();
  const destination = bookingReturnTo(state?.returnTo) ?? '/mi-espacio';
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [email, setEmail] = useState('');
  const [step, setStep] = useState<'email' | 'password' | 'code' | 'activate'>('email');
  const [activationCode, setActivationCode] = useState('');
  const [currentRegistrationStep, setRegistrationStep] = useState(1);
  const registrationStep = preview?.step ?? currentRegistrationStep;
  const [registration, setRegistration] = useState({
    name: '',
    email: '',
    phone: '',
    dni: '',
    password: '',
  });
  const [pet, setPet] = useState<PetDetails>();
  const booking = preview?.booking ?? Boolean(bookingReturnTo(state?.returnTo));
  const business = usePublicBusiness();
  const copy = preview?.copy ?? { ...initialLandingCopy, ...business.data?.landingCopy };
  const editable = preview?.edit ?? ((_field, content) => content);
  const titleField = booking ? 'bookingAccessTitle' : register ? 'registrationTitle' : 'loginTitle';
  const descriptionField = register
    ? 'registrationDescription'
    : booking
      ? 'bookingLoginDescription'
      : 'loginDescription';
  const settingPassword = register || step === 'activate';
  const AccessIcon = register ? PawPrint : step === 'code' ? MailCheck : KeyRound;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (preview) return;
    const data = new FormData(event.currentTarget);
    if (register && registrationStep === 1) {
      const details = {
        name: String(data.get('name')).trim(),
        email: String(data.get('email')).trim(),
        phone: String(data.get('phone')).trim(),
        dni: String(data.get('dni')).trim(),
        password: String(data.get('password')),
      };
      if (!whatsappNumber(details.phone)) {
        setError(
          'Introduce un teléfono válido. Si es extranjero, incluye el prefijo internacional.',
        );
        return;
      }
      if (!details.name || new TextEncoder().encode(details.password).length > 72) {
        setError('Revisa tu nombre y usa una contraseña de hasta 72 bytes.');
        return;
      }
      setRegistration(details);
      setError('');
      setRegistrationStep(2);
      return;
    }
    if (!register && step === 'code') {
      setActivationCode(String(data.get('code')));
      setError('');
      setStep('activate');
      return;
    }
    const submittedEmail = register
      ? registration.email
      : step === 'email'
        ? String(data.get('email')).trim()
        : email;
    const password = register ? registration.password : String(data.get('password') ?? '');
    if (settingPassword && new TextEncoder().encode(password).length > 72) {
      setError('La contraseña supera el límite de 72 bytes.');
      return;
    }
    setPending(true);
    setError('');
    try {
      const emailStep = !register && step === 'email';
      const endpoint = register
        ? '/api/auth/register'
        : `/api/auth/client/${emailStep ? 'access' : step === 'activate' ? 'activate' : 'login'}`;
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: register ? registration.name : undefined,
          phone: register ? registration.phone : undefined,
          dni: register ? registration.dni : undefined,
          pet: register ? readPetFields(event.currentTarget) : undefined,
          email: submittedEmail,
          password: emailStep ? undefined : password,
          code: step === 'activate' && activationCode ? activationCode : undefined,
        }),
      });
      if (!response.ok) {
        if (step === 'activate' && response.status === 422) {
          setActivationCode('');
          setStep('code');
          setError(
            'El código no es válido o ha caducado. Revísalo o vuelve al correo para solicitar otro.',
          );
          return;
        }
        const errors: Record<number, string> = register
          ? {
              400: 'Revisa tus datos y los de tu mascota.',
              401: 'El registro de clientes está cerrado en este momento.',
              403: 'El registro de clientes está cerrado en este momento.',
              409: 'Ya hay una cuenta con ese correo. Puedes iniciar sesión.',
              503: 'No se pudo enviar el enlace de verificación. Vuelve a intentarlo.',
            }
          : {
              400: 'Revisa el correo y la contraseña.',
              401: 'El correo o la contraseña no son correctos.',
              409: 'Vuelve al paso del correo para continuar.',
              503: 'No se pudo enviar el código. Vuelve a intentarlo en unos instantes.',
            };
        setError(
          errors[response.status] ?? 'No se pudo completar la solicitud. Vuelve a intentarlo.',
        );
        return;
      }
      const result = await response.json();
      if (emailStep) {
        setEmail(submittedEmail);
        setActivationCode('');
        setStep(
          result.requiresCode === true
            ? 'code'
            : result.requiresInitialPassword === true
              ? 'activate'
              : 'password',
        );
        return;
      }
      const { token } = result;
      if (typeof token !== 'string' || !token) throw new Error();
      sessionStorage.setItem(sessionKey, token);
      if (register) {
        if (booking) sessionStorage.setItem(registrationBookingKey, destination);
        else sessionStorage.removeItem(registrationBookingKey);
        navigate(emailVerificationPendingPath, {
          replace: true,
          state: { returnTo: destination, verificationSent: result.verificationSent },
        });
      } else {
        if (state?.afterVerification) {
          navigate('/mi-espacio', { replace: true, state: { returnTo: destination } });
        } else {
          navigate(destination, { replace: true });
        }
      }
    } catch {
      setError('No se pudo completar la solicitud. Vuelve a intentarlo.');
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="client-access">
      <div className="container access-page">
        <div className="access-intro">
          <h1>{editable(titleField, copy[titleField])}</h1>
          <p>{editable(descriptionField, copy[descriptionField])}</p>
          <div className="access-art">
            <PawPrint className="access-art-paw" strokeWidth={1} aria-hidden="true" />
            {editable(
              'accessImage',
              <img
                src={landingImageSource(copy.accessImage, '/mascotas-acceso.webp')}
                alt=""
                width={900}
                height={600}
                loading="lazy"
              />,
              true,
            )}
          </div>
        </div>
        <div className="panel access-panel client-access-card" inert={Boolean(preview)}>
          <div className="client-access-heading">
            <span className="client-access-icon">
              <AccessIcon size={25} aria-hidden="true" />
            </span>
            <h2>
              {register
                ? registrationStep === 1
                  ? 'Paso 1 de 2 · Tus datos'
                  : 'Paso 2 de 2 · Tu primera mascota'
                : step === 'activate'
                  ? 'Establece tu contraseña'
                  : step === 'code'
                    ? 'Comprueba tu correo'
                    : 'Iniciar sesión'}
            </h2>
            {register && (
              <ol className="client-access-progress" aria-label="Pasos del registro">
                <li aria-current={registrationStep === 1 ? 'step' : undefined}>Tus datos</li>
                <li aria-current={registrationStep === 2 ? 'step' : undefined}>Tu mascota</li>
              </ol>
            )}
          </div>
          <form
            className="form-stack"
            onSubmit={submit}
            key={register ? registrationStep : 'access'}
          >
            {register && registrationStep === 1 && (
              <Field label="Tu nombre" htmlFor="client-name">
                <input
                  id="client-name"
                  name="name"
                  autoComplete="name"
                  maxLength={100}
                  defaultValue={registration.name}
                  required
                />
              </Field>
            )}
            {(register ? registrationStep === 1 : step === 'email') && (
              <Field label="Correo electrónico" htmlFor="client-email">
                <input
                  id="client-email"
                  name="email"
                  type="email"
                  autoComplete="username"
                  maxLength={254}
                  defaultValue={register ? registration.email : email}
                  required
                />
              </Field>
            )}
            {!register && step !== 'email' && <p className="muted">{email}</p>}
            {register && registrationStep === 1 && (
              <>
                <Field label="Teléfono de contacto" htmlFor="client-registration-phone">
                  <input
                    id="client-registration-phone"
                    name="phone"
                    type="tel"
                    autoComplete="tel"
                    maxLength={32}
                    defaultValue={registration.phone}
                    required
                  />
                </Field>
                <DniField id="client-registration-dni" defaultValue={registration.dni} />
              </>
            )}
            {!register && step === 'code' && (
              <Field
                label="Código de activación"
                htmlFor="client-activation-code"
                hint="Introduce los seis dígitos que te enviamos por correo."
              >
                <input
                  id="client-activation-code"
                  name="code"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  pattern="[0-9]{6}"
                  maxLength={6}
                  autoFocus
                  required
                />
              </Field>
            )}
            {(register ? registrationStep === 1 : step === 'password' || step === 'activate') && (
              <Field
                label="Contraseña"
                htmlFor="client-password"
                hint={settingPassword ? 'Al menos 8 caracteres.' : undefined}
              >
                <input
                  id="client-password"
                  name="password"
                  type="password"
                  autoComplete={settingPassword ? 'new-password' : 'current-password'}
                  minLength={settingPassword ? 8 : undefined}
                  defaultValue={register ? registration.password : undefined}
                  autoFocus={!register}
                  required
                />
              </Field>
            )}
            {register && registrationStep === 2 && (
              <PetFields species={['Perro', 'Gato']} pet={pet} requireAge useBreedCatalog />
            )}
            {error && <Notice error>{error}</Notice>}
            <Button type="submit" className="client-access-submit" disabled={pending}>
              {pending
                ? 'Un momento…'
                : register
                  ? registrationStep === 1
                    ? 'Continuar'
                    : 'Crear cuenta'
                  : step === 'email' || step === 'code'
                    ? 'Continuar'
                    : step === 'activate'
                      ? 'Guardar contraseña y entrar'
                      : 'Entrar'}
              {!pending && <ArrowRight size={18} aria-hidden="true" />}
            </Button>
            {register && registrationStep === 2 && (
              <Button
                type="button"
                variant="outline"
                disabled={pending}
                onClick={(event) => {
                  if (event.currentTarget.form) setPet(readPetFields(event.currentTarget.form));
                  setError('');
                  setRegistrationStep(1);
                }}
              >
                Volver a tus datos
              </Button>
            )}
            {!register && step !== 'email' && (
              <Button
                type="button"
                variant="outline"
                disabled={pending}
                onClick={() => {
                  setError('');
                  setStep('email');
                }}
              >
                {step === 'code' ? 'Volver al correo' : 'Cambiar correo'}
              </Button>
            )}
          </form>
          <div className="client-access-switch">
            <Link
              className="inline-link"
              to={register ? '/iniciar-sesion' : '/registro'}
              state={{ returnTo: destination }}
            >
              {register ? 'Ya tengo cuenta' : 'Crear una cuenta'}
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}

export function ClientProfileHero({
  name,
  email,
  booking,
  emailVerified = true,
  image,
  renderEditable,
}: {
  name: string;
  email: string;
  booking?: string;
  emailVerified?: boolean;
  image?: string;
  renderEditable?: LandingFieldEditor;
}) {
  const picture = (
    <img
      src={landingImageSource(image, '/mascota-perfil.webp')}
      alt=""
      width={900}
      height={600}
      loading="lazy"
    />
  );
  return (
    <header className="client-profile-hero">
      <div className="client-profile-welcome" inert={Boolean(renderEditable)}>
        <span className="eyebrow">Mi perfil</span>
        <h1>Hola, {name}</h1>
        <p className="client-profile-email">
          <Mail size={16} aria-hidden="true" />
          <span>Correo electrónico: {email}</span>
        </p>
        {emailVerified && (
          <>
            <div className="client-profile-actions">
              <Button asChild>
                <Link to={booking ?? '/reservar'}>
                  {booking ? 'Continuar con mi reserva' : 'Solicitar cita'}
                  <ArrowRight size={17} aria-hidden="true" />
                </Link>
              </Button>
              <Button asChild variant="outline">
                <Link to="/reservar?seccion=citas">
                  <CalendarDays size={17} aria-hidden="true" /> Mis citas
                </Link>
              </Button>
            </div>
            <a className="inline-link client-profile-whatsapp-link" href="#recordatorios">
              Configurar avisos de WhatsApp
            </a>
          </>
        )}
      </div>
      <div className="client-profile-art">
        <PawPrint strokeWidth={1} aria-hidden="true" />
        {renderEditable ? renderEditable('profileImage', picture, true) : picture}
      </div>
    </header>
  );
}

/** Presenta los datos de la cuenta y sus mascotas vinculadas. */
export function ClientAccount() {
  const { hash, state } = useLocation();
  const booking = bookingReturnTo(state?.returnTo);
  const token = getClientToken();
  const profile = useClientProfile(token, true);
  const business = usePublicBusiness();
  useEffect(() => {
    if (hash && profile.data) {
      document.getElementById(hash.slice(1))?.scrollIntoView();
    }
  }, [hash, profile.data]);
  if (!token || profile.data === null) return <Navigate to="/iniciar-sesion" replace />;

  return (
    <section className="container client-profile-page">
      {profile.isPending && <p role="status">Cargando tu cuenta…</p>}
      {profile.isError && (
        <>
          <Notice error>No se pudo consultar tu cuenta.</Notice>
          <Button onClick={() => void profile.refetch()}>Reintentar</Button>
        </>
      )}
      {profile.data && (
        <>
          <ClientProfileHero
            name={profile.data.name}
            email={profile.data.email}
            booking={booking}
            emailVerified={profile.data.emailVerified}
            image={business.data?.landingCopy?.profileImage}
          />
          {!profile.data.emailVerified && (
            <section className="panel client-profile-verification" aria-labelledby="profile-verify">
              <h2 id="profile-verify">Verificación de correo pendiente.</h2>
              <p>Verifica tu correo para acceder a las funciones de tu cuenta.</p>
              <PendingEmailVerification
                token={token}
                availableAt={profile.data.verificationResendAvailableAt}
              />
            </section>
          )}
          {profile.data.emailVerified && (
            <div className="client-profile-content">
              <div id="mascotas" className="client-account-anchor">
                <ClientPets token={token} inPersonValidated={profile.data.inPersonValidated} />
              </div>
              <div id="recordatorios" className="client-account-anchor">
                <ReminderPreference token={token} />
              </div>
            </div>
          )}
        </>
      )}
    </section>
  );
}

/** Protege el acceso público a reservas y conserva el servicio elegido durante el registro. */
export function ClientBooking() {
  const location = useLocation();
  const token = getClientToken();
  const profile = useClientProfile(token);
  if (!token || profile.data === null) {
    return (
      <Navigate
        to="/iniciar-sesion"
        replace
        state={{ returnTo: location.pathname + location.search }}
      />
    );
  }
  if (profile.data?.emailVerified === false) {
    return (
      <Navigate
        to={emailVerificationPendingPath}
        replace
        state={{ returnTo: location.pathname + location.search }}
      />
    );
  }
  return (
    <section className="container section">
      {profile.isPending && <p role="status">Comprobando tu cuenta…</p>}
      {profile.isError && (
        <>
          <Notice error>No se pudo comprobar tu cuenta.</Notice>
          <Button onClick={() => void profile.refetch()}>Reintentar</Button>
        </>
      )}
      {profile.isSuccess && profile.data && (
        <OnlineBooking
          token={token}
          inPersonValidated={profile.data.inPersonValidated}
          emailVerified={profile.data.emailVerified}
        />
      )}
    </section>
  );
}
