import { useQuery } from '@tanstack/react-query';
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { Button, Field, Notice } from '../../components/ui';

const sessionKey = 'guaupelu-owner-session';

/** Recupera el token de gestión de la pestaña que inició sesión. */
export function ownerToken() {
  return sessionStorage.getItem(sessionKey) ?? localStorage.getItem(sessionKey);
}

export async function ownerRequest(path: string, options: RequestInit = {}) {
  const headers = new Headers(options.headers);
  headers.set('Authorization', `Bearer ${ownerToken()}`);
  const response = await fetch(path, { ...options, headers });
  if (!response.ok) {
    const detail = await response.json().catch(() => null);
    throw Object.assign(
      new Error(
        detail?.message ||
          (response.status === 409
            ? 'El hueco ya no está disponible. Selecciona otro horario.'
            : 'No se pudo completar la operación.'),
      ),
      { status: response.status },
    );
  }
  return response;
}

/** El backend comprueba tanto la vigencia del token como el rol actual de la cuenta. */
export async function checkOwnerSession(token: string, signal?: AbortSignal) {
  const response = await fetch('/api/management/session', {
    headers: { Authorization: `Bearer ${token}` },
    signal,
  });
  if (response.status === 401 || response.status === 403) {
    if (localStorage.getItem(sessionKey) === token) localStorage.removeItem(sessionKey);
    if (sessionStorage.getItem(sessionKey) === token) sessionStorage.removeItem(sessionKey);
    return false;
  }
  if (response.status !== 204) throw new Error('No se pudo comprobar la sesión.');
  return true;
}

/** Cierra la sesión de gestión de esta pestaña. */
export function OwnerLogout() {
  const navigate = useNavigate();
  return (
    <Button
      type="button"
      variant="outline"
      size="small"
      aria-label="Cerrar sesión"
      onClick={() => {
        const token = ownerToken();
        if (token?.startsWith('device-'))
          void fetch('/api/management/session', {
            method: 'DELETE',
            headers: { Authorization: 'Bearer ' + token },
            keepalive: true,
          }).catch(() => {});
        localStorage.removeItem(sessionKey);
        sessionStorage.removeItem(sessionKey);
        navigate('/acceso-gestion', { replace: true });
      }}
    >
      Salir
    </Button>
  );
}

/** Protege la entrada directa y vuelve a consultar el permiso al cambiar de sección. */
export function RequireOwner({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  const previousPath = useRef(pathname);
  const token = ownerToken();
  const session = useQuery({
    queryKey: ['sesion-gestion', token],
    queryFn: ({ signal }) => checkOwnerSession(token ?? '', signal),
    enabled: !!token,
    staleTime: 0,
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
  });
  const { refetch } = session;
  useEffect(() => {
    function changed(event: StorageEvent) {
      if (event.key === sessionKey) void refetch();
    }
    window.addEventListener('storage', changed);
    return () => window.removeEventListener('storage', changed);
  }, [refetch]);
  useEffect(() => {
    if (previousPath.current === pathname) return;
    previousPath.current = pathname;
    if (token) void refetch();
  }, [pathname, refetch, token]);

  if (!token || session.data === false) {
    return <Navigate to="/acceso-gestion" replace state={{ from: pathname }} />;
  }
  if (session.isError && session.data === undefined) {
    return (
      <main className="container section" id="main-content">
        <Notice error>No se pudo comprobar la sesión de gestión.</Notice>
        <Button type="button" onClick={() => void session.refetch()}>
          Reintentar
        </Button>
      </main>
    );
  }
  if (session.isPending) {
    return (
      <main className="container section" id="main-content" role="status">
        Comprobando sesión…
      </main>
    );
  }
  return children;
}

/** Solicita las credenciales y abre el panel después de verificar el permiso en la API. */
export function OwnerAccess() {
  const navigate = useNavigate();
  const { state } = useLocation();
  const [message, setMessage] = useState('');
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setPending(true);
    setMessage('');
    try {
      const response = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          nickname: String(data.get('nickname')).trim(),
          password: data.get('password'),
        }),
      });
      if (response.status === 401 || response.status === 403) {
        setMessage('El usuario o la contraseña no son correctos.');
        return;
      }
      if (!response.ok) throw new Error('No se pudo iniciar sesión.');
      const { token } = await response.json();
      if (!(await checkOwnerSession(token))) {
        setMessage('Esta cuenta no tiene acceso al panel de gestión.');
        return;
      }
      if (data.has('remember')) {
        const device = await fetch('/api/management/session', {
          method: 'POST',
          headers: { Authorization: 'Bearer ' + token },
        });
        if (!device.ok) throw new Error();
        const remembered = await device.json();
        if (!(await checkOwnerSession(remembered.token))) throw new Error();
        sessionStorage.removeItem(sessionKey);
        localStorage.setItem(sessionKey, remembered.token);
      } else {
        localStorage.removeItem(sessionKey);
        sessionStorage.setItem(sessionKey, token);
      }
      const from = state?.from;
      navigate(typeof from === 'string' && /^\/gestion(?:\/|$)/.test(from) ? from : '/gestion', {
        replace: true,
      });
    } catch {
      setMessage('No se pudo abrir el panel. Vuelve a intentarlo.');
    } finally {
      setPending(false);
    }
  }

  return (
    <main className="container section" id="main-content">
      <Link className="brand" to="/" aria-label="La Guaupelu de Lya, inicio">
        <img src="/logo.jpeg" alt="" />
        <span>
          La Guaupelu <i>de Lya</i>
        </span>
      </Link>
      <form className="panel settings-panel" onSubmit={submit}>
        <h1>Acceso de gestión</h1>
        <Field label="Usuario" htmlFor="owner-nickname">
          <input id="owner-nickname" name="nickname" autoComplete="username" required />
        </Field>
        <Field label="Contraseña" htmlFor="owner-password">
          <input
            id="owner-password"
            name="password"
            type="password"
            autoComplete="current-password"
            required
          />
        </Field>
        <label className="owner-remember">
          <input type="checkbox" name="remember" /> Recordar en este dispositivo
        </label>
        {message && <Notice error>{message}</Notice>}
        <Button className="mt-4" type="submit" disabled={pending}>
          {pending ? 'Comprobando…' : 'Entrar'}
        </Button>
      </form>
    </main>
  );
}
