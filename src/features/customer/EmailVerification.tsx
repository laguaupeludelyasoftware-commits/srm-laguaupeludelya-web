import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { AlertCircle, Check, MailCheck, PawPrint } from 'lucide-react';
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { Button, Notice } from '../../components/ui';
import {
  bookingReturnTo,
  getClientToken,
  registrationBookingKey,
  useClientProfile,
} from './client-session';

export const emailVerificationPendingPath = '/verificar-correo/pendiente';

/** Espera la confirmación en esta pestaña aunque el enlace se abra en otra. */
export function EmailVerificationPending() {
  const { state } = useLocation();
  const destination = bookingReturnTo(state?.returnTo) ?? '/mi-espacio';
  const token = getClientToken();
  const profile = useClientProfile(token, true);

  if (!token || profile.data === null) {
    return <Navigate to="/iniciar-sesion" replace state={{ returnTo: destination }} />;
  }
  if (profile.data?.emailVerified)
    return <Navigate to="/mi-espacio" replace state={{ returnTo: destination }} />;

  return (
    <section className="container section verification-pending">
      <div className="panel access-panel form-stack">
        <span className="icon-orbit">
          <MailCheck size={24} aria-hidden="true" />
        </span>
        <h1>Comprueba tu correo</h1>
        {profile.data && <p className="muted">{profile.data.email}</p>}
        {state?.verificationSent === false && (
          <Notice error>No se pudo enviar el enlace. Puedes solicitar otro aquí.</Notice>
        )}
        {profile.isError && <Notice error>No se pudo comprobar el estado de tu correo.</Notice>}
        {profile.isPending && <p role="status">Comprobando tu cuenta…</p>}
        {profile.data && <PendingEmailVerification token={token} />}
        <Button type="button" disabled={profile.isFetching} onClick={() => void profile.refetch()}>
          {profile.isFetching ? 'Comprobando…' : 'Ya he verificado mi correo'}
        </Button>
        <Link className="inline-link" to="/mi-espacio">
          Ir a Mi espacio
        </Link>
      </div>
    </section>
  );
}

/** Reenvía al correo de la sesión cuando todavía está pendiente de verificar. */
export function PendingEmailVerification({ token }: { token: string }) {
  const [status, setStatus] = useState<'idle' | 'pending' | 'sent' | 'error'>('idle');

  async function resend() {
    setStatus('pending');
    try {
      const response = await fetch('/api/auth/client/email/resend', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      setStatus(response.ok ? 'sent' : 'error');
    } catch {
      setStatus('error');
    }
  }

  return (
    <div className="form-stack">
      <Notice>Abre el enlace que te enviamos por correo para poder solicitar una cita.</Notice>
      {status === 'sent' && (
        <Notice>
          Revisa tu bandeja de entrada. Si pediste un enlace hace menos de un minuto, usa el último
          que recibiste.
        </Notice>
      )}
      {status === 'error' && (
        <Notice error>No se pudo reenviar el enlace. Vuelve a intentarlo.</Notice>
      )}
      <Button
        type="button"
        variant="outline"
        disabled={status === 'pending'}
        onClick={() => void resend()}
      >
        {status === 'pending' ? 'Enviando…' : 'Reenviar enlace'}
      </Button>
    </div>
  );
}

/** El enlace verifica el correo sin iniciar sesión ni dejar el token en la URL. */
export function EmailVerification() {
  const [params] = useSearchParams();
  const [token] = useState(() => params.get('token'));
  const [status, setStatus] = useState<'pending' | 'verified' | 'invalid' | 'error'>(
    token ? 'pending' : 'invalid',
  );
  const started = useRef(false);
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  function verify() {
    if (!token) return;
    setStatus('pending');
    void fetch('/api/auth/client/email/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token }),
    })
      .then((response) => {
        if (response.ok) {
          void queryClient.invalidateQueries({ queryKey: ['client-profile'] });
          setStatus('verified');
        } else {
          setStatus(response.status === 422 ? 'invalid' : 'error');
        }
      })
      .catch(() => setStatus('error'));
  }

  useEffect(() => {
    if (!token || started.current) return;
    started.current = true;
    void navigate('/verificar-correo', { replace: true });
    verify();
  }, [token, navigate]);

  useEffect(() => {
    if (status === 'pending') return;
    const timer = window.setTimeout(() => {
      if (status !== 'verified') {
        navigate('/', { replace: true });
        return;
      }
      const returnTo = bookingReturnTo(sessionStorage.getItem(registrationBookingKey));
      sessionStorage.removeItem(registrationBookingKey);
      navigate(getClientToken() ? '/mi-espacio' : '/iniciar-sesion', {
        replace: true,
        state: { returnTo, afterVerification: true },
      });
    }, 5000);
    return () => window.clearTimeout(timer);
  }, [status, navigate]);

  const verified = status === 'verified';
  const pending = status === 'pending';
  return (
    <section className="container section verification-result">
      <div className="panel access-panel verification-card" data-result={status} role="status">
        <div className="verification-paw" aria-hidden="true">
          <PawPrint size={48} strokeWidth={1.5} />
          {!pending && <span>{verified ? <Check size={19} /> : <AlertCircle size={19} />}</span>}
        </div>
        <h1>
          {pending
            ? 'Verificando tu correo'
            : verified
              ? '¡Tu cuenta está verificada!'
              : 'No hemos podido verificar tu correo'}
        </h1>
        <p>
          {pending
            ? 'Estamos comprobando el enlace.'
            : verified
              ? 'Te llevamos a tu perfil en 5 segundos.'
              : status === 'invalid'
                ? 'El enlace ha caducado o no es válido. En 5 segundos volverás a la portada.'
                : 'No se pudo completar la verificación en este momento. En 5 segundos volverás a la portada.'}
        </p>
        {!pending && (
          <div className="verification-progress" aria-hidden="true">
            <span />
          </div>
        )}
      </div>
    </section>
  );
}
