import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'motion/react';
import {
  ArrowUpRight,
  Bath,
  Cat,
  ChevronDown,
  ChevronUp,
  Clock3,
  Heart,
  Leaf,
  MapPin,
  PawPrint,
  Scissors,
  Sparkles,
  Sparkle,
} from 'lucide-react';
import { Button } from '../../components/ui';
import { bookingModeFor, businessDays, usePublicBusiness } from '../../data/public-business';
import { initialLandingCopy, landingImageSource, type LandingCopy } from '../../data/landing-copy';

import { whatsappNumber } from '../../lib/whatsapp';
import { LandingContactActions } from './LandingContactActions';

const carePhrases = [
  { Icon: PawPrint, field: 'carePhraseOne' },
  { Icon: Scissors, field: 'carePhraseTwo' },
  { Icon: Cat, field: 'carePhraseThree' },
  { Icon: Heart, field: 'carePhraseFour' },
] as const;

export type LandingFieldEditor = (
  field: keyof LandingCopy,
  content: React.ReactNode,
  block?: boolean,
) => React.ReactNode;

/** Presentación pública con el contacto y catálogo publicados por el negocio. */
export function LandingPage({
  previewCopy,
  renderEditable,
}: {
  previewCopy?: LandingCopy;
  renderEditable?: LandingFieldEditor;
} = {}) {
  const business = usePublicBusiness();
  const copy = previewCopy ?? { ...initialLandingCopy, ...business.data?.landingCopy };
  const editable = renderEditable ?? ((_field, content) => content);
  const editing = Boolean(renderEditable);
  useEffect(() => {
    if (previewCopy || !business.data) return;
    const existingDescription = document.querySelector<HTMLMetaElement>('meta[name="description"]');
    const description = existingDescription ?? document.createElement('meta');
    const previousTitle = document.title;
    const previousDescription = description.content;
    document.title = copy.metaTitle;
    description.name = 'description';
    description.content = copy.metaDescription;
    if (!existingDescription) document.head.append(description);
    return () => {
      document.title = previousTitle;
      if (existingDescription) description.content = previousDescription;
      else description.remove();
    };
  }, [business.data, copy.metaTitle, copy.metaDescription, previewCopy]);
  const contact = business.data?.contact;
  const phone = whatsappNumber(contact?.phone);
  const whatsapp = whatsappNumber(contact?.whatsappPhone ?? contact?.phone);
  const mapQuery = contact?.mapLocation ?? contact?.address;
  const services = business.data?.services ?? [];
  const [showAllServices, setShowAllServices] = useState(false);
  const icons = [Bath, Scissors, Sparkles];
  const featured = services.some((service) => service.featured !== undefined)
    ? services.filter((service) => service.featured)
    : services.slice(0, 3);
  const primaryServices = featured.length > 0 ? featured : services;
  const additionalServices = services.filter((service) => !primaryServices.includes(service));

  function renderService(service: (typeof services)[number], index: number) {
    const Icon = icons[index % icons.length];
    const modes = service.species.map((species) => bookingModeFor(service, species));
    const action = modes.includes('DIRECT')
      ? 'Reservar'
      : modes.includes('APPROVAL')
        ? 'Solicitar'
        : 'Contactar';
    return (
      <article className="service-card" key={service.id}>
        <div className="service-card-top">
          <span className="service-icon">
            <Icon size={28} strokeWidth={1.4} />
          </span>
          <span className="service-index">{String(index + 1).padStart(2, '0')}</span>
        </div>
        <h3>{service.name}</h3>
        <p>{service.description}</p>
        <div className="service-card-bottom">
          <span>{action === 'Contactar' ? action : `${action} cita`}</span>
          {action === 'Contactar' ? (
            <a
              href="#contacto"
              className="round-link"
              aria-label={`Contactar sobre ${service.name}`}
            >
              <ArrowUpRight size={20} />
            </a>
          ) : (
            <Link
              to={`/reservar?${new URLSearchParams({ servicio: service.id })}`}
              aria-label={`${action} ${service.name}`}
              className="round-link"
            >
              <ArrowUpRight size={20} />
            </Link>
          )}
        </div>
      </article>
    );
  }

  return (
    <>
      <section className="hero container">
        <motion.div
          className="hero-copy"
          initial={previewCopy ? false : { opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.55 }}
        >
          <span className="eyebrow">
            <span className="tiny-line" /> {editable('heroEyebrow', copy.heroEyebrow)}
          </span>
          <h1>
            {editable('heroTitle', copy.heroTitle)}{' '}
            <em>{editable('heroEmphasis', copy.heroEmphasis)}</em>
            <svg className="hero-underline" viewBox="0 0 250 16" aria-hidden="true">
              <path
                d="M3 10Q100 0 244 8M20 15Q150 7 220 12"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              />
            </svg>
          </h1>
          <p>{editable('heroDescription', copy.heroDescription)}</p>
        </motion.div>
        <motion.div
          className="hero-art"
          initial={previewCopy ? false : { opacity: 0, scale: 0.96 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.7 }}
        >
          <span className="art-sparkle art-sparkle-one" aria-hidden="true">
            <Sparkle size={50} strokeWidth={1} />
          </span>
          {editable(
            'logoImage',
            <div className="logo-arch">
              <img
                src={landingImageSource(copy.logoImage, '/logo.jpeg')}
                alt={copy.logoAlt}
                fetchPriority={editing ? undefined : 'high'}
              />
            </div>,
            true,
          )}
          <Leaf className="art-leaf" size={55} strokeWidth={1} />
        </motion.div>
      </section>
      <div className="care-ribbon">
        <div className="care-ribbon-line">
          {carePhrases.map(({ Icon, field }, index) => (
            <span className="care-ribbon-item" key={field}>
              {index > 0 && <Sparkle className="ribbon-star" size={16} aria-hidden="true" />}
              <span className="care-ribbon-phrase">
                <Icon size={17} aria-hidden="true" /> {editable(field, copy[field])}
              </span>
            </span>
          ))}
        </div>
      </div>
      <section id="servicios" className="section container">
        <div className="section-heading">
          <div>
            <span className="eyebrow">{editable('servicesEyebrow', copy.servicesEyebrow)}</span>
            <h2>
              {editable('servicesTitle', copy.servicesTitle)}
              <br />
              <em>{editable('servicesEmphasis', copy.servicesEmphasis)}</em>
            </h2>
          </div>
          <p>{editable('servicesDescription', copy.servicesDescription)}</p>
        </div>
        <div className="service-grid" inert={editing || undefined}>
          {business.isPending && <p role="status">Cargando servicios…</p>}
          {business.isError && <p role="status">No se pudieron cargar los servicios.</p>}
          {business.isSuccess && services.length === 0 && (
            <p role="status">Aún no hay servicios publicados.</p>
          )}
          {primaryServices.map(renderService)}
        </div>
        {additionalServices.length > 0 && (
          <div
            className={`service-disclosure${showAllServices ? '' : ' is-collapsed'}`}
            inert={editing || undefined}
          >
            <div className="service-disclosure-action">
              <Button
                type="button"
                aria-expanded={showAllServices}
                aria-controls="servicios-adicionales"
                onClick={() => setShowAllServices((open) => !open)}
              >
                {showAllServices ? 'Mostrar menos' : 'Mostrar más servicios'}
                {showAllServices ? (
                  <ChevronUp size={17} aria-hidden="true" />
                ) : (
                  <ChevronDown size={17} aria-hidden="true" />
                )}
              </Button>
            </div>
            <div
              className="service-disclosure-content"
              id="servicios-adicionales"
              aria-hidden={!showAllServices}
              inert={!showAllServices}
            >
              <div className="service-grid service-grid-more">
                {additionalServices.map((service, index) =>
                  renderService(service, index + primaryServices.length),
                )}
              </div>
            </div>
          </div>
        )}
        <p className="section-footnote">{editable('servicesNote', copy.servicesNote)}</p>
      </section>
      <section id="filosofia" className="philosophy">
        <div className="container philosophy-grid">
          <div className="philosophy-art">
            {editable(
              'photoImage',
              <img
                className="philosophy-image"
                src={landingImageSource(copy.photoImage, '/imagen-landing-page.webp')}
                alt={copy.photoAlt}
                width={1254}
                height={1254}
                loading="lazy"
              />,
              true,
            )}
          </div>
          <div>
            <h2>{editable('philosophyTitle', copy.philosophyTitle)}</h2>
            {editable(
              'philosophyBody',
              copy.philosophyBody
                .split(/\n\s*\n/)
                .map((paragraph, index) => <p key={index}>{paragraph}</p>),
              true,
            )}
            <div className="philosophy-sign">
              <Heart size={19} strokeWidth={1.2} />
              <small>{editable('philosophySignatureNote', copy.philosophySignatureNote)}</small>
            </div>
          </div>
        </div>
      </section>
      <section id="contacto" className="contact-section container">
        <div className="section-heading">
          <div>
            <span className="eyebrow">{editable('contactEyebrow', copy.contactEyebrow)}</span>
            <h2>
              {editable('contactTitle', copy.contactTitle)}{' '}
              <em>{editable('contactEmphasis', copy.contactEmphasis)}</em>
            </h2>
          </div>
          {business.isPending && <p role="status">Cargando datos de contacto…</p>}
          {business.isError && <p role="status">No se pudieron cargar los datos de contacto.</p>}
          {business.isSuccess && !contact && <p>Los datos de contacto aún no están publicados.</p>}
        </div>
        <div className="contact-details" inert={editing || undefined}>
          <div className="published-hours">
            <h3>
              <Clock3 size={21} aria-hidden="true" /> Horario de atención
            </h3>
            {business.isPending && <p role="status">Cargando el horario…</p>}
            {business.isError && <p>No se pudo consultar el horario.</p>}
            {business.isSuccess &&
              (!business.data.hours?.length ? (
                <p>Horario pendiente de publicar.</p>
              ) : (
                <dl>
                  {businessDays.map((label, index) => {
                    const intervals =
                      business.data.hours?.filter((interval) => interval.day === index + 1) ?? [];
                    return (
                      <div key={label}>
                        <dt>{label}</dt>
                        <dd className={intervals.length ? undefined : 'hours-closed'}>
                          {intervals.length
                            ? intervals.map(({ start, end }) => (
                                <span key={`${start}-${end}`}>
                                  {start}–{end}
                                </span>
                              ))
                            : 'Cerrado'}
                        </dd>
                      </div>
                    );
                  })}
                </dl>
              ))}
            {(phone || whatsapp || contact?.instagram) && (
              <LandingContactActions
                phone={phone}
                whatsapp={whatsapp}
                instagram={contact?.instagram}
              />
            )}
          </div>
          {mapQuery && (
            <section className="contact-map" aria-labelledby="contact-map-title">
              <div className="contact-map-heading">
                <h3 id="contact-map-title">
                  <MapPin size={21} aria-hidden="true" /> Cómo llegar
                </h3>
                <a
                  className="inline-link"
                  href={`https://www.google.com/maps/dir/?${new URLSearchParams({ api: '1', destination: mapQuery })}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  Abrir indicaciones <ArrowUpRight size={15} aria-hidden="true" />
                </a>
              </div>
              <iframe
                title={`Mapa de ${copy.businessName}`}
                src={`https://www.google.com/maps?${new URLSearchParams({ q: mapQuery, z: '18', output: 'embed' })}`}
                loading="lazy"
                referrerPolicy="strict-origin-when-cross-origin"
                allowFullScreen
              />
            </section>
          )}
        </div>
      </section>
    </>
  );
}
