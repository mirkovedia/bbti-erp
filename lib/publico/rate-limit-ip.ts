/**
 * Límite de peticiones por IP para las rutas públicas (sin sesión que
 * identifique al visitante). En memoria, igual que el del login: la app corre
 * como UN contenedor detrás de Traefik; con varias réplicas cada una contaría
 * por separado y habría que mover esto a un contador compartido.
 */
const WINDOW_MS = 60_000;
const MAX_HITS = 60;
// Cota dura de entradas simultáneas. La poda por expiración (abajo) no
// alcanza sola: bajo una inundación con IPs distintas dentro de la misma
// ventana de 60s, ninguna entrada está vencida todavía, así que no se borra
// nada y el Map crecería sin límite. Con esta cota, al llegar al tope se
// descarta la entrada más vieja (FIFO, por orden de inserción del Map) antes
// de admitir una IP nueva — se "olvida" esa IP antes de tiempo, pero el
// proceso nunca crece sin límite.
const MAX_ENTRADAS = 5000;

const hits = new Map<string, { count: number; resetAt: number }>();

/** Detrás de Traefik el primer valor de X-Forwarded-For es el cliente real. */
export const ipDesdeHeaders = (headers: Headers): string => {
  const xff = headers.get('x-forwarded-for') ?? '';
  return xff.split(',')[0].trim() || 'desconocida';
};

export const excedeLimite = (ip: string): boolean => {
  const ahora = Date.now();

  const entrada = hits.get(ip);
  if (entrada && entrada.resetAt > ahora) {
    entrada.count += 1;
    return entrada.count > MAX_HITS;
  }

  if (hits.size >= MAX_ENTRADAS) {
    // Primero, poda barata: las entradas ya vencidas no cuestan nada de más.
    for (const [clave, valor] of hits) if (valor.resetAt <= ahora) hits.delete(clave);
  }
  if (hits.size >= MAX_ENTRADAS) {
    // La poda no liberó espacio (todas las ventanas siguen vigentes):
    // evicción FIFO de la entrada más vieja para no superar la cota.
    const masVieja = hits.keys().next().value;
    if (masVieja !== undefined) hits.delete(masVieja);
  }

  hits.set(ip, { count: 1, resetAt: ahora + WINDOW_MS });
  return false;
};
