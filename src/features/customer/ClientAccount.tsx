import { useEffect, useState, type FormEvent } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { Button, Field, Notice } from '../../components/ui';
import {
  bookingReturnTo,
  getClientToken,
  sessionKey,
  useClientLogout,
  useClientProfile,
} from './client-session';
import { ClientPets } from './ClientPets';
import { OnlineBooking } from './OnlineBooking';
import { ReminderPreference } from './ReminderPreference';
import { emailVerificationPendingPath, PendingEmailVerification } from './EmailVerification';

/** Registro y entrada de clientes mediante correo y contraseña. */
export function ClientAccess({ register = false }: { register?: boolean }) {
  const navigate = useNavigate();
  const { state } = useLocation();
  const destination = bookingReturnTo(state?.returnTo) ?? '/mi-espacio';
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [email, setEmail] = useState('');
  const [step, setStep] = useState<'email' | 'password' | 'code' | 'activate'>('email');
  const [activationCode, setActivationCode] = useState('');
  const settingPassword = register || step === 'activate';

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    if (!register && step === 'code') {
      setActivationCode(String(data.get('code')));
      setError('');
      setStep('activate');
      return;
    }
    const submittedEmail = register || step === 'email' ? String(data.get('email')).trim() : email;
    const password = String(data.get('password') ?? '');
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
          name: register ? String(data.get('name')).trim() : undefined,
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
              400: 'Revisa el nombre, el correo y la contraseña.',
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
        navigate(emailVerificationPendingPath, { replace: true, state: { returnTo: destination } });
      } else {
        navigate(destination, { replace: true });
      }
    } catch {
      setError('No se pudo completar la solicitud. Vuelve a intentarlo.');
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="container access-page">
      <div className="access-intro">
        <span className="eyebrow">LA GUAUPELU DE LYA</span>
        <h1>Vuestro espacio</h1>
        <p>Accede a tu cuenta de cliente de la peluquería.</p>
      </div>
      <div className="panel access-panel">
        <h2>
          {register
            ? 'Crear cuenta'
            : step === 'activate'
              ? 'Establece tu contraseña'
              : step === 'code'
                ? 'Comprueba tu correo'
                : 'Iniciar sesión'}
        </h2>
        <form className="form-stack" onSubmit={submit}>
          {register && (
            <Field label="Tu nombre" htmlFor="client-name">
              <input id="client-name" name="name" autoComplete="name" maxLength={100} required />
            </Field>
          )}
          {(register || step === 'email') && (
            <Field label="Correo electrónico" htmlFor="client-email">
              <input
                id="client-email"
                name="email"
                type="email"
                autoComplete="username"
                maxLength={254}
                defaultValue={email}
                required
              />
            </Field>
          )}
          {!register && step !== 'email' && <p className="muted">{email}</p>}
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
          {(register || step === 'password' || step === 'activate') && (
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
                autoFocus={!register}
                required
              />
            </Field>
          )}
          {error && <Notice error>{error}</Notice>}
          <Button type="submit" disabled={pending}>
            {pending
              ? 'Un momento…'
              : register
                ? 'Crear cuenta'
                : step === 'email' || step === 'code'
                  ? 'Continuar'
                  : step === 'activate'
                    ? 'Guardar contraseña y entrar'
                    : 'Entrar'}
          </Button>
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
        <Link
          className="inline-link"
          to={register ? '/iniciar-sesion' : '/registro'}
          state={{ returnTo: destination }}
        >
          {register ? 'Ya tengo cuenta' : 'Crear una cuenta'}
        </Link>
      </div>
    </section>
  );
}

/** Presenta los datos de la cuenta y sus mascotas vinculadas. */
export function ClientAccount() {
  const logout = useClientLogout();
  const { hash } = useLocation();
  const token = getClientToken();
  const profile = useClientProfile(token);
  useEffect(() => {
    if (hash && profile.data) {
      document.getElementById(hash.slice(1))?.scrollIntoView();
    }
  }, [hash, profile.data]);
  if (!token || profile.data === null) return <Navigate to="/iniciar-sesion" replace />;

  return (
    <section className="container section">
      {profile.isPending && <p role="status">Cargando tu cuenta…</p>}
      {profile.isError && (
        <>
          <Notice error>No se pudo consultar tu cuenta.</Notice>
          <Button onClick={() => void profile.refetch()}>Reintentar</Button>
        </>
      )}
      {profile.data && (
        <>
          <div className="panel settings-panel">
            <h1>Hola, {profile.data.name}</h1>
            <h2>Mi perfil</h2>
            <p>Correo electrónico: {profile.data.email}</p>
            <p>
              {profile.data.emailVerified
                ? 'Correo verificado.'
                : 'Verificación de correo pendiente.'}
            </p>
            {!profile.data.emailVerified && <PendingEmailVerification token={token} />}
            <Button onClick={logout}>Cerrar sesión</Button>
          </div>
          <div id="mascotas" className="client-account-anchor">
            <ClientPets token={token} />
          </div>
          <div id="recordatorios" className="client-account-anchor">
            <ReminderPreference token={token} />
          </div>
          <Button asChild>
            <Link to="/reservar?seccion=citas">Consultar mis citas</Link>
          </Button>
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
  if (
    profile.data?.emailVerified === false &&
    new URLSearchParams(location.search).get('seccion') !== 'citas'
  ) {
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
