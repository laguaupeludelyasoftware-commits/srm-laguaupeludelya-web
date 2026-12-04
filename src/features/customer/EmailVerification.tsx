import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Button, Notice } from '../../components/ui';
import { getClientToken } from './client-session';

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

  const next = getClientToken()
    ? status === 'verified'
      ? '/reservar'
      : '/mi-espacio'
    : '/iniciar-sesion';
  return (
    <section className="container section">
      <div className="panel settings-panel form-stack">
        <h1>{status === 'verified' ? 'Correo verificado' : 'Verificar correo'}</h1>
        {status === 'pending' && <p role="status">Comprobando el enlace…</p>}
        {status === 'verified' && <Notice>Ya puedes solicitar una cita.</Notice>}
        {status === 'invalid' && (
          <Notice error>
            El enlace caducó o ya se usó. Si tu correo sigue pendiente, puedes solicitar otro desde
            Mi espacio.
          </Notice>
        )}
        {status === 'error' && (
          <>
            <Notice error>No se pudo verificar el correo en este momento.</Notice>
            <Button type="button" onClick={verify}>
              Reintentar
            </Button>
          </>
        )}
        {status !== 'pending' && (
          <Button asChild>
            <Link to={next}>
              {next === '/iniciar-sesion'
                ? 'Iniciar sesión'
                : next === '/reservar'
                  ? 'Solicitar cita'
                  : 'Ir a Mi espacio'}
            </Link>
          </Button>
        )}
      </div>
    </section>
  );
}
