export const initialLandingCopy = {
  businessName: 'La Guaupelu de Lya',
  businessTagline: 'PELUQUERÍA CANINA Y FELINA',
  logoAlt: 'Logotipo de La Guaupelu de Lya',
  photoAlt: 'Una peluquera recorta con tijeras el pelo de un perro blanco.',
  metaTitle: 'La Guaupelu de Lya · Peluquería canina y felina en Cáceres',
  metaDescription:
    'Peluquería canina y felina en Cáceres. Consulta los servicios, el horario y las citas de La Guaupelu de Lya.',
  heroEyebrow: 'UN LUGAR PENSADO PARA ELLOS Y PARA QUIENES LOS QUIEREN.',
  heroTitle: 'Cuidar de ellos,',
  heroEmphasis: 'como se merecen.',
  heroDescription:
    'Mucho más que un baño y un corte. Un lugar donde cada perro recibe atención, cariño y cuidados adaptados a él. Porque su bienestar importa tanto como el resultado.',
  heroCaption: 'aquí, cada patita cuenta.',
  heroNote: 'En buenas manos.',
  heroNoteDetail: 'Y con mucho cariño.',
  carePhraseOne: 'Cuidado con calma',
  carePhraseTwo: 'Cada manto, su mimo',
  carePhraseThree: 'Perros y gatos',
  carePhraseFour: 'Los detalles importan',
  servicesEyebrow: 'SU MOMENTO FAVORITO',
  servicesTitle: 'Un ratito para sentirse bien.',
  servicesEmphasis: 'Cuidados hechos a medida.',
  servicesDescription:
    'Cada perro necesita algo diferente. Por eso ofrecemos distintos servicios para cuidar su pelaje y mantenerlo limpio, sano y precioso.',
  servicesNote:
    'El cuidado se adapta a su especie, tamaño y manto. El importe final se valorará según sus necesidades.',
  philosophyTitle: 'MUCHO MÁS QUE UNA PELUQUERÍA',
  philosophyBody: [
    'En La Guaupelu de Lya creemos que cada perro es diferente y que cada uno merece recibir un trato especial.',
    'Nos gusta hacer las cosas con calma, conocer a cada perro y adaptarnos a sus necesidades, respetando su carácter y su forma de ser. Porque para nosotros no se trata solo de que salgan guapos, sino también de que se sientan cómodos y bien cuidados durante todo el proceso.',
    'Hemos creado un espacio donde el cuidado, la paciencia y el cariño forman parte de cada visita.',
    'La Guaupelu de Lya nace del amor por los animales y lleva consigo un pedacito de Lya, la perrita que inspiró este proyecto y que siempre tendrá un lugar especial en él.',
    'Porque estar guapos está genial, pero sentirse a gusto es lo más importante.',
  ].join('\n\n'),
  philosophySignature: 'Nazaret',
  philosophyCaption: 'con calma y con cariño',
  philosophyStampTop: 'PEQUEÑAS PATITAS',
  philosophyStampBottom: 'GRANDES VÍNCULOS',
  philosophySignatureNote: 'El cariño también está en los detalles.',
  contactEyebrow: 'NOS ENCANTARÁ CONOCEROS',
  contactTitle: 'Tu próxima visita empieza por aquí.',
  contactEmphasis: '¡Cuéntanos qué necesitas!',
  bookingAccessTitle: 'Reserva para tu mascota',
  loginTitle: 'Tu espacio en La Guaupelu',
  loginDescription: 'Entra para consultar tus citas y gestionar las fichas de tus mascotas.',
  bookingLoginDescription: 'Entra en tu cuenta para continuar con la reserva.',
  registrationTitle: 'Crea tu cuenta',
  registrationDescription:
    'Crea tu perfil y añade a tu primera mascota para poder solicitar citas.',
};

export type LandingCopy = typeof initialLandingCopy & {
  logoImage?: string;
  photoImage?: string;
  accessImage?: string;
  profileImage?: string;
};

/** El borrador usa bytes locales y la portada publicada recibe una URL del backend. */
export function landingImageSource(value: string | undefined, fallback: string) {
  if (!value) return fallback;
  return value.startsWith('/api/public/landing-image/') || value.startsWith('blob:')
    ? value
    : `data:image/webp;base64,${value}`;
}
