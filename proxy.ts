import { NextResponse, type NextRequest } from 'next/server';
import { jwtVerify } from 'jose';

const SESSION_COOKIE = 'bbti_session';
// jose funciona en runtime edge (jsonwebtoken NO — por eso se eligió jose).

/**
 * Cabeceras de seguridad en TODAS las respuestas.
 * - CSP: red de seguridad contra XSS e iframes falsos (frame-ancestors 'none'
 *   bloquea clickjacking/phishing por embebido). connect-src permite el
 *   endpoint S3/R2 (el navegador sube archivos DIRECTO con presigned URLs).
 * - Se calculan en el proxy (runtime) y no en next.config (build) porque el
 *   endpoint R2 llega por variable de entorno al arrancar el contenedor.
 */
const applySecurityHeaders = (res: NextResponse): NextResponse => {
  let connectSrc = "'self'";
  const r2 = process.env.R2_ENDPOINT_URL;
  if (r2) {
    try {
      const u = new URL(r2);
      // path-style (MinIO dev) usa el host tal cual; virtual-host (R2 real)
      // antepone el bucket como subdominio → se permite también *.host
      connectSrc += ` ${u.protocol}//${u.host} ${u.protocol}//*.${u.host}`;
    } catch {
      // R2_ENDPOINT_URL malformado: no ampliar connect-src
    }
  }
  const esProd = process.env.NODE_ENV === 'production';
  res.headers.set(
    'Content-Security-Policy',
    [
      "default-src 'self'",
      // Next inyecta scripts inline de hidratación; en dev el HMR necesita eval
      `script-src 'self' 'unsafe-inline'${esProd ? '' : " 'unsafe-eval'"}`,
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: blob:",
      "font-src 'self' data:",
      `connect-src ${connectSrc}`,
      "frame-ancestors 'none'",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
    ].join('; ')
  );
  res.headers.set('X-Frame-Options', 'DENY');
  res.headers.set('X-Content-Type-Options', 'nosniff');
  res.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  if (process.env.COOKIE_SECURE === 'true') {
    // Solo detrás de HTTPS real (Traefik): fuerza HTTPS en visitas futuras
    res.headers.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  return res;
};

export async function proxy(request: NextRequest) {
  const pathname = request.nextUrl.pathname;

  // Anti-CSRF (cinturón sobre SameSite=lax): en mutaciones, si el navegador
  // envía Origin, debe coincidir con el host del request (detrás de Traefik,
  // X-Forwarded-Host). Clientes sin Origin (curl, cron, tests) pasan — esto
  // defiende contra navegadores en sitios ajenos, no contra herramientas.
  const method = request.method.toUpperCase();
  if (!['GET', 'HEAD', 'OPTIONS'].includes(method)) {
    const origin = request.headers.get('origin');
    if (origin) {
      const host = request.headers.get('x-forwarded-host') ?? request.headers.get('host');
      let originHost: string | null = null;
      try {
        originHost = new URL(origin).host;
      } catch {
        originHost = null;
      }
      if (!originHost || originHost !== host) {
        return applySecurityHeaders(
          NextResponse.json({ error: 'Origen no permitido' }, { status: 403 })
        );
      }
    }
  }

  // Rutas que deben pasar SIN sesión:
  // - /api/cron/*: se autentica con CRON_SECRET en su handler.
  // - /api/health: lo consulta el healthcheck de Docker.
  // - /api/auth/*: login/logout no tienen sesión todavía (sin este bypass,
  //   el POST de login se redirigiría a /login y sería imposible loguearse);
  //   /api/auth/me valida la sesión por su cuenta y responde 401 JSON.
  // - /seguimiento/* y /api/publico/*: portal del cliente final vía enlace
  //   secreto; el token de la URL es la credencial, no hay sesión de usuario
  //   que verificar aquí.
  // Prefijos con frontera exacta ('/x' o '/x/...') para no matchear rutas
  // hermanas futuras (p. ej. /api/authorize) — esto es el gate de seguridad.
  // esRutaPublica se calcula una sola vez y se reutiliza abajo para el
  // X-Robots-Tag: si el bypass exige frontera exacta, el header no puede
  // decidirse con un startsWith laxo que diverja de esa misma frontera.
  const esRutaPublica =
    pathname === '/seguimiento' || pathname.startsWith('/seguimiento/') ||
    pathname === '/api/publico' || pathname.startsWith('/api/publico/');

  if (
    pathname === '/api/health' ||
    pathname === '/api/cron' || pathname.startsWith('/api/cron/') ||
    pathname === '/api/auth' || pathname.startsWith('/api/auth/') ||
    // Portal del cliente: enlace secreto, sin sesión. El token es la credencial.
    esRutaPublica
  ) {
    const res = applySecurityHeaders(NextResponse.next({ request }));
    // Un enlace reenviado no debe acabar indexado en Google.
    if (esRutaPublica) {
      res.headers.set('X-Robots-Tag', 'noindex, nofollow');
    }
    return res;
  }

  let autenticado = false;
  const token = request.cookies.get(SESSION_COOKIE)?.value;
  if (token && process.env.JWT_SECRET) {
    try {
      await jwtVerify(token, new TextEncoder().encode(process.env.JWT_SECRET), { algorithms: ['HS256'] });
      autenticado = true;
    } catch {
      autenticado = false; // token vencido o alterado → tratar como anónimo
    }
  }

  if (!autenticado && !pathname.startsWith('/login') && pathname !== '/') {
    const url = request.nextUrl.clone();
    url.pathname = '/login';
    return applySecurityHeaders(NextResponse.redirect(url));
  }

  return applySecurityHeaders(NextResponse.next({ request }));
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
    // El patrón anterior excluye archivos con extensión de imagen a propósito
    // (para que /bbti-logo.png y demás estáticos de /public no pasen por el
    // proxy y no se redirijan a /login). Pero un endpoint público puede
    // servir un archivo con esas mismas extensiones (p. ej. un documento vía
    // /api/publico/.../documento/...) y ese archivo necesita el proxy igual
    // que cualquier otra ruta del portal: cabeceras de seguridad y, sobre
    // todo, el X-Robots-Tag que motiva este bypass. Estas dos entradas
    // fuerzan que /seguimiento/* y /api/publico/* SIEMPRE entren al proxy,
    // sin excepción de extensión (el array es un OR de patrones).
    '/seguimiento/:path*',
    '/api/publico/:path*',
  ],
};
