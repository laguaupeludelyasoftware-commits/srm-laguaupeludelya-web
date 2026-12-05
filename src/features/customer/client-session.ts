import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';

export const sessionKey = 'guaupelu-client-session';
export const registrationBookingKey = 'client-registration-booking';

export function bookingReturnTo(value: unknown): string | undefined {
  return typeof value === 'string' && /^\/reservar(?:\?[^#]*)?$/.test(value) ? value : undefined;
}

export function getClientToken() {
  return sessionStorage.getItem(sessionKey);
}

export function useClientLogout() {
  const navigate = useNavigate();
  return () => {
    sessionStorage.removeItem(sessionKey);
    sessionStorage.removeItem(registrationBookingKey);
    navigate('/iniciar-sesion', { replace: true });
  };
}

interface ClientProfile {
  name: string;
  email: string;
  emailVerified: boolean;
  inPersonValidated: boolean;
  verificationResendAvailableAt?: string | null;
}

/** Comprueba la sesión y lee los datos de la cuenta autenticada. */
export function useClientProfile(token: string | null, pollWhileUnverified = false) {
  return useQuery<ClientProfile | null>({
    queryKey: ['client-profile', token],
    enabled: !!token,
    gcTime: 0,
    retry: false,
    refetchInterval: pollWhileUnverified
      ? (query) => (query.state.data?.emailVerified === false ? 4000 : false)
      : false,
    queryFn: async ({ signal }): Promise<ClientProfile | null> => {
      const response = await fetch('/api/auth/client/me', {
        headers: { Authorization: `Bearer ${token}` },
        signal,
      });
      if (response.status === 401 || response.status === 403) return null;
      if (!response.ok) throw new Error();
      return response.json();
    },
  });
}
