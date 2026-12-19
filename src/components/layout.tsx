import { OwnerNotifications } from '../features/management/OwnerNotifications';
import { Suspense, useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import {
  ArrowUpRight,
  CalendarDays,
  ChevronDown,
  House,
  KeyRound,
  LayoutTemplate,
  LogOut,
  Menu,
  MessageCircle,
  PawPrint,
  Scissors,
  Settings2,
  UserRound,
  Users,
  X,
} from 'lucide-react';
import { useDemo } from '../data/demo-store';
import { initialLandingCopy, landingImageSource, type LandingCopy } from '../data/landing-copy';
import { usePublicBusiness } from '../data/public-business';
import {
  getClientToken,
  useClientLogout,
  useClientProfile,
} from '../features/customer/client-session';
import { OwnerLogout } from '../features/management/OwnerAccess';
import { Button } from './ui';
import type { LandingFieldEditor } from '../features/landing/LandingPage';

/** Identidad textual acompañada del logotipo original facilitado para el proyecto. */
export function Brand({
  light = false,
  previewCopy,
  renderEditable,
}: {
  light?: boolean;
  previewCopy?: LandingCopy;
  renderEditable?: LandingFieldEditor;
}) {
  const business = usePublicBusiness();
  const copy = previewCopy ?? business.data?.landingCopy;
  const name = copy?.businessName ?? initialLandingCopy.businessName;
  const className = `brand ${light ? 'brand-light' : ''}`;
  const editable = renderEditable ?? ((_field, content) => content);
  const content = (
    <>
      {editable(
        'logoImage',
        <img src={landingImageSource(copy?.logoImage, '/logo.jpeg')} alt="" />,
      )}
      <span className={renderEditable ? 'landing-editor-brand-copy' : undefined}>
        {editable(
          'businessName',
          name === initialLandingCopy.businessName ? (
            <>
              La Guaupelu <i>de Lya</i>
            </>
          ) : (
            name
          ),
        )}
        <small>
          {editable('businessTagline', copy?.businessTagline ?? initialLandingCopy.businessTagline)}
        </small>
      </span>
    </>
  );
  return renderEditable ? (
    <div className={className}>{content}</div>
  ) : (
    <Link to="/" className={className} aria-label={`${name}, inicio`}>
      {content}
    </Link>
  );
}

/** Al cambiar de página restablece la posición; los enlaces con hash conservan su destino. */
export function ScrollToTop() {
  const { pathname, hash } = useLocation();
  useEffect(() => {
    if (!hash) window.scrollTo(0, 0);
  }, [pathname, hash]);
  return null;
}

export function PublicNavigation({ open = false, preview = false }) {
  return (
    <nav
      id={preview ? undefined : 'public-nav'}
      className={open ? 'public-nav open' : 'public-nav'}
      aria-label="Principal"
      inert={preview || undefined}
    >
      <a href="/#servicios">Nuestros cuidados</a>
      <a href="/#filosofia">El espacio de Lya</a>
      <a href="/#contacto">Contacto</a>
      <Button asChild size="small">
        <Link to="/reservar">
          Reservar cita <ArrowUpRight size={16} />
        </Link>
      </Button>
    </nav>
  );
}

export function PublicFooter({ previewCopy }: { previewCopy?: LandingCopy }) {
  return (
    <footer className="footer" inert={Boolean(previewCopy) || undefined}>
      <div className="container footer-inner">
        <Brand previewCopy={previewCopy} />
        <p>Pequeños cuidados. Grandes vínculos.</p>
      </div>
    </footer>
  );
}

/** Marco público con menú móvil y aviso de demostración en todos los recorridos. */
export function PublicLayout() {
  const [menu, setMenu] = useState<'navigation' | 'account' | null>(null);
  const location = useLocation();
  const profile = useClientProfile(getClientToken()).data;
  const logout = useClientLogout();
  const account = useRef<HTMLDivElement>(null);
  const accountButton = useRef<HTMLButtonElement>(null);
  const accountOpen = menu === 'account';
  const initials = profile?.name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => Array.from(word)[0])
    .join('')
    .toLocaleUpperCase('es');

  useEffect(() => setMenu(null), [location]);
  useEffect(() => {
    if (!accountOpen) return;
    function handleOutside(event: PointerEvent) {
      if (event.target instanceof Node && !account.current?.contains(event.target)) {
        setMenu(null);
      }
    }
    function handleEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setMenu(null);
        accountButton.current?.focus();
      }
    }
    document.addEventListener('pointerdown', handleOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('pointerdown', handleOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [accountOpen]);
  return (
    <div className="public-shell">
      <header className="public-header">
        <div className="container header-inner">
          <Brand />
          <PublicNavigation open={menu === 'navigation'} />
          <div className="public-header-actions" data-signed-in={!!profile}>
            <button
              type="button"
              className="icon-button mobile-menu-button"
              onClick={() => setMenu(menu === 'navigation' ? null : 'navigation')}
              aria-expanded={menu === 'navigation'}
              aria-controls="public-nav"
              aria-label={menu === 'navigation' ? 'Cerrar menú' : 'Abrir menú'}
            >
              {menu === 'navigation' ? <X /> : <Menu />}
            </button>
            {profile && (
              <div className="public-account" ref={account}>
                <button
                  type="button"
                  className="public-account-trigger"
                  ref={accountButton}
                  aria-label="Menú de mi cuenta"
                  aria-expanded={accountOpen}
                  aria-controls="public-account-panel"
                  onClick={() => setMenu(accountOpen ? null : 'account')}
                >
                  <span className="public-account-avatar" aria-hidden="true">
                    {initials || <UserRound size={18} />}
                  </span>
                  <ChevronDown size={15} aria-hidden="true" />
                </button>
                <div
                  id="public-account-panel"
                  className="public-account-panel"
                  hidden={!accountOpen}
                >
                  <div className="public-account-identity">
                    <strong>{profile.name}</strong>
                    <small>{profile.email}</small>
                  </div>
                  <nav aria-label="Mi cuenta" onClick={() => setMenu(null)}>
                    <Link to="/mi-espacio">
                      <UserRound size={17} /> Mi perfil
                    </Link>
                    {profile.emailVerified && (
                      <Link to="/reservar?seccion=citas">
                        <CalendarDays size={17} /> Mis citas
                      </Link>
                    )}
                  </nav>
                  <div className="public-account-bottom">
                    <button type="button" onClick={logout}>
                      <LogOut size={17} /> Cerrar sesión
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </header>
      <main id="main-content">
        <Outlet />
      </main>
      <PublicFooter />
    </div>
  );
}

/** Identifica los datos y operaciones de demostración. */
export function DemoBanner() {
  const { storageError } = useDemo();
  return (
    <div className="demo-banner">
      <span>
        <span className="status-dot" />{' '}
        {storageError
          ? 'No se pueden guardar cambios: demo en memoria'
          : 'Prototipo · Datos de ejemplo, sin reservas reales'}
      </span>
    </div>
  );
}

const managementLinks = [
  { to: '/gestion', label: 'Mi agenda', icon: CalendarDays, end: true },
  { to: '/gestion/clientes', label: 'Clientes y mascotas', icon: Users, end: false },
  { to: '/gestion/servicios', label: 'Servicios y tarifas', icon: Scissors, end: false },
  { to: '/gestion/configuracion', label: 'Horarios y reservas', icon: Settings2, end: false },
  { to: '/gestion/contacto', label: 'Contacto y WhatsApp', icon: MessageCircle, end: false },
  { to: '/gestion/portada', label: 'Contenido web', icon: LayoutTemplate, end: false },
  { to: '/gestion/contrasena', label: 'Contraseña', icon: KeyRound, end: false },
];

/** Panel adaptable: navegación lateral en escritorio y horizontal en dispositivos pequeños. */
export function ManagementLayout() {
  const { pathname } = useLocation();
  const demo = pathname.startsWith('/gestion/demo/');
  return (
    <>
      {demo && <DemoBanner />}
      <div className="management-layout">
        <aside className="sidebar">
          <div className="management-header">
            <Brand />
            {!demo && <OwnerNotifications />}
            <OwnerLogout />
          </div>
          <nav aria-label="Gestión">
            {managementLinks.map((item) => (
              <NavLink key={item.to} to={item.to} end={item.end}>
                <item.icon size={19} />
                {item.label}
              </NavLink>
            ))}
          </nav>
          <div className="sidebar-bottom">
            <div className="owner-profile">
              <span className="avatar">N</span>
              <div>
                <strong>Nazaret</strong>
                <small>{demo ? 'Dueña · Modo demostración' : 'Dueña'}</small>
              </div>
              <PawPrint size={18} />
            </div>
            <Link to="/">
              <House size={16} /> Volver a la web
            </Link>
          </div>
        </aside>
        <main id="main-content" className="management-main">
          <Suspense
            fallback={
              <p className="management-section-loading" role="status">
                Cargando sección…
              </p>
            }
          >
            <div className="management-section" key={pathname}>
              <Outlet />
            </div>
          </Suspense>
        </main>
      </div>
    </>
  );
}

/** Encabezado consistente del panel con espacio para una acción principal contextual. */
export function PageHeading({
  title,
  detail,
  action,
}: {
  title: string;
  detail?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="page-heading">
      <div>
        <h1>{title}</h1>
        {detail && <p className="muted">{detail}</p>}
      </div>
      {action}
    </div>
  );
}
