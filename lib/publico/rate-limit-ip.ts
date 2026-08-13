/**
 * Límite de peticiones por IP para las rutas públicas (sin sesión que
 * identifique al visitante). En memoria, igual que el del login: la app corre
 * como UN contenedor detrás de Traefik; con varias réplicas cada una contaría
 * por separado y habría que mover esto a un contador compartido.
 */
const WINDOW_MS = 60_000;
const MAX_HITS = 60;

const hits = new Map<string, { count: number; resetAt: number }>();

/** Detrás de Traefik el primer valor de X-Forwarded-For es el cliente real. */
export const ipDesdeHeaders = (headers: Headers): string => {
  const xff = headers.get('x-forwarded-for') ?? '';
  return xff.split(',')[0].trim() || 'desconocida';
};

export const excedeLimite = (ip: string): boolean => {
  const ahora = Date.now();

  if (hits.size > 5000) {
    for (const [clave, entrada] of hits) if (entrada.resetAt <= ahora) hits.delete(clave);
  }

  const entrada = hits.get(ip);
  if (!entrada || entrada.resetAt <= ahora) {
    hits.set(ip, { count: 1, resetAt: ahora + WINDOW_MS });
    return false;
  }
  entrada.count += 1;
  return entrada.count > MAX_HITS;
};
