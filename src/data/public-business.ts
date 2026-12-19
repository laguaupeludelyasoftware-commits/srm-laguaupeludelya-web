import { useQuery } from '@tanstack/react-query';
import type { Service, Species } from '../domain/models';
import type { LandingCopy } from './landing-copy';

export interface BusinessInterval {
  day: number;
  start: string;
  end: string;
}

export const businessDays = [
  'Lunes',
  'Martes',
  'Miércoles',
  'Jueves',
  'Viernes',
  'Sábado',
  'Domingo',
];

export type BookingMode = 'DIRECT' | 'APPROVAL' | 'CONTACT';
type PublicService = Omit<Service, 'active'> & {
  bookingMode?: BookingMode;
  catBookingMode?: BookingMode;
  featured?: boolean;
  requiresMatchingTariff?: boolean;
  iguala?: boolean;
  maintenanceDays?: number;
};

/** Devuelve la modalidad publicada para una especie admitida por el servicio. */
export function bookingModeFor(service: PublicService, species: Species): BookingMode {
  return species === 'Gato'
    ? (service.catBookingMode ?? 'CONTACT')
    : (service.bookingMode ?? 'DIRECT');
}

interface PublicBusiness {
  contact: {
    phone: string;
    address: string;
    whatsappPhone?: string;
    mapLocation?: string;
    instagram?: string | null;
  } | null;
  services: PublicService[];
  hours?: BusinessInterval[];
  landingCopy?: Partial<LandingCopy>;
}

/** Comparte la consulta del catálogo publicado entre la landing y su enlace de reserva. */
export function usePublicBusiness() {
  return useQuery({
    queryKey: ['public-business'],
    queryFn: async ({ signal }): Promise<PublicBusiness> => {
      const response = await fetch('/api/public/business', { signal });
      if (!response.ok) {
        throw new Error('No se pudieron consultar los datos del negocio.');
      }
      return response.json();
    },
  });
}
