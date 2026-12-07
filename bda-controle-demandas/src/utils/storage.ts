import { DEFAULT_OMS_AEROMOVEIS } from '../../shared/omsAeromoveis';
import type { Demand, OmRecord, UserRole } from '../../shared/types';

const STORAGE_KEYS = {
  DEMANDS: 'bda_demandas_v1_records',
  OMS: 'bda_demandas_v1_oms',
  SESSION: 'bda_demandas_v1_session',
  AUTH_TOKEN: 'bda_auth_token',
  USER_CACHE: 'bda_user_cache',
};

export interface UserSession {
  nome: string;
  perfil: UserRole;
  autenticado: boolean;
}

export function loadDemands(): Demand[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.DEMANDS);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as Demand[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveDemands(demands: Demand[]): void {
  try {
    const sanitized = demands.map((d) => ({
      ...d,
      anexos: d.anexos.map((a) =>
        a.dataUrl && a.dataUrl.length > 350_000 ? { ...a, dataUrl: undefined } : a
      ),
    }));
    localStorage.setItem(STORAGE_KEYS.DEMANDS, JSON.stringify(sanitized));
  } catch {
    // Silencioso caso o navegador esteja com cota cheia
  }
}

export function loadOms(): OmRecord[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.OMS);
    if (!raw) return DEFAULT_OMS_AEROMOVEIS;
    const parsed = JSON.parse(raw) as OmRecord[];
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : DEFAULT_OMS_AEROMOVEIS;
  } catch {
    return DEFAULT_OMS_AEROMOVEIS;
  }
}

export function saveOms(oms: OmRecord[]): void {
  try {
    localStorage.setItem(STORAGE_KEYS.OMS, JSON.stringify(oms));
  } catch {
    // ignore
  }
}

export function loadSession(): UserSession {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.SESSION);
    if (raw) {
      return JSON.parse(raw) as UserSession;
    }
  } catch {
    // ignore
  }
  return {
    nome: '',
    perfil: 'Consulta',
    autenticado: false,
  };
}

export function saveSession(session: UserSession): void {
  try {
    localStorage.setItem(STORAGE_KEYS.SESSION, JSON.stringify(session));
  } catch {
    // ignore
  }
}

export function clearSession(): void {
  localStorage.removeItem(STORAGE_KEYS.SESSION);
  localStorage.removeItem(STORAGE_KEYS.AUTH_TOKEN);
  localStorage.removeItem(STORAGE_KEYS.USER_CACHE);
}

export function getStoredAuthToken(): string | null {
  return localStorage.getItem(STORAGE_KEYS.AUTH_TOKEN);
}

export function setStoredAuthToken(token: string | null): void {
  if (token) {
    localStorage.setItem(STORAGE_KEYS.AUTH_TOKEN, token);
  } else {
    localStorage.removeItem(STORAGE_KEYS.AUTH_TOKEN);
  }
}

export function cacheUserData(user: any): void {
  try {
    localStorage.setItem(STORAGE_KEYS.USER_CACHE, JSON.stringify(user));
  } catch {
    // ignore
  }
}

export function getCachedUserData(): any | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.USER_CACHE);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}