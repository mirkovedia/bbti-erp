# Portal de seguimiento para el cliente — plan de implementación (fase 1)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Que el cliente abra un enlace recibido por WhatsApp y vea el avance de su tablero sin cuenta ni contraseña.

**Architecture:** Una tabla `proyecto_enlaces` con token secreto e interruptores por proyecto. Las funciones puras que traducen el estado interno a vocabulario de cliente viven en `lib/utils/seguimiento.ts` (testeables sin base de datos); una única función `getSeguimientoPublico(token)` en `lib/publico/seguimiento.ts` consulta y arma la respuesta con lista blanca de campos. La página es un Server Component bajo el grupo de rutas `(publico)`, exenta del guard de sesión en `proxy.ts`.

**Tech Stack:** Next.js 16 (App Router, `params` es Promise), Prisma 6, PostgreSQL, R2/MinIO vía presigned URLs, Tailwind v4.

## Global Constraints

- **Comentarios y mensajes de commit en español; identificadores en inglés.**
- **`blue-*` NO es azul en este proyecto.** `globals.css` sobrescribe la paleta Tailwind: `blue-*` pinta ÁMBAR y `cyan-*` pinta TEAL. En el portal usar colores explícitos (`#255468` petróleo, `#ec9d2e` ámbar) o neutrales `slate-*`/`white`.
- **El `<html>` raíz tiene `className="dark"`.** El portal es de tema CLARO: no usar variantes `dark:`, solo clases claras explícitas.
- **Next 16:** en rutas y páginas, `params` es `Promise<...>` y debe hacerse `await params`.
- **TypeScript estricto, sin `any`.** Usar `unknown` + guardas.
- **Nunca usar `getSession()` directo en rutas API**: siempre `getSessionUser()` de `lib/auth/session-user.ts`.
- **Los permisos se leen con `getRolePermissionsServer()`**, no de la matriz estática — son editables desde la UI.
- **El portal nunca muestra "RETRASADO"** ni nombres del personal de planta.
- Tests unitarios se ejecutan con `npx tsx scripts/<archivo>.ts`; los E2E con `node scripts/<archivo>.mjs` contra `npm run dev` en `http://localhost:3000`.
- Entorno de desarrollo: `docker compose -f docker-compose.dev.yml up -d` (Postgres en **5434**, MinIO en 9000).

---

## File Structure

**Se crean:**

| Archivo | Responsabilidad |
|---|---|
| `lib/utils/seguimiento.ts` | Funciones puras: traducción de etapas, estado público, línea de tiempo, última novedad, texto de entrega, armado con lista blanca. Sin Prisma. |
| `lib/publico/seguimiento.ts` | Consulta a base de datos por token y registro de visita. Único punto de acceso público a los datos. |
| `lib/publico/rate-limit-ip.ts` | Límite de peticiones por IP para las rutas públicas. |
| `app/(publico)/layout.tsx` | Layout claro sin barra lateral. |
| `app/(publico)/not-found.tsx` | Página "enlace no disponible". |
| `app/(publico)/seguimiento/[token]/page.tsx` | La página del cliente (Server Component). |
| `components/publico/LineaTiempo.tsx` | Las cinco etapas con su estado y fecha. |
| `components/publico/TarjetaEstado.tsx` | Orden, cliente, estado y entrega estimada. |
| `components/publico/UltimaNovedad.tsx` | Aviso destacado del último avance. |
| `app/api/publico/seguimiento/[token]/documento/[docId]/route.ts` | Descarga verificada de un documento publicado. |
| `app/api/proyectos/[id]/enlace/route.ts` | Generar, ajustar y revocar el enlace. |
| `components/proyectos/TarjetaSeguimiento.tsx` | Panel de Comercial: enlace, interruptores, visitas. |
| `scripts/test-seguimiento.ts` | Tests unitarios de las funciones puras. |
| `scripts/e2e-portal-cliente.mjs` | End to end del flujo completo. |

**Se modifican:** `prisma/schema.prisma`, `types/index.ts`, `proxy.ts`, `app/api/proyectos/[id]/route.ts`, `app/api/documentos/[id]/route.ts`, `components/proyectos/tabs/TabComercial.tsx`, `components/proyectos/tabs/TabIngenieria.tsx`.

---

## Task 1: Migración y tipos

**Files:**
- Modify: `prisma/schema.prisma`
- Modify: `types/index.ts`

**Interfaces:**
- Produces: modelo `proyecto_enlaces`, campo `proyecto_documentos.publico`, tipos `EnlaceSeguimiento`, `EtapaPublica`, `SeguimientoPublico`, `Documento.publico`.

- [ ] **Step 1: Añadir el modelo al schema**

En `prisma/schema.prisma`, tras el modelo `proyecto_confirmaciones`:

```prisma
// Enlace público de seguimiento: el cliente lo abre desde WhatsApp sin cuenta.
// Un enlace por proyecto; regenerar reemplaza el token y mata el anterior.
model proyecto_enlaces {
  proyecto_id    String    @id
  token          String    @unique
  activo         Boolean   @default(true)
  ver_pagos      Boolean   @default(false)
  ver_documentos Boolean   @default(true)
  ver_fotos      Boolean   @default(true)
  ver_contacto   Boolean   @default(true)
  creado_por     String?
  created_at     DateTime  @default(now()) @db.Timestamptz(6)
  visitas        Int       @default(0)
  ultima_visita  DateTime? @db.Timestamptz(6)
  proyecto       proyectos @relation(fields: [proyecto_id], references: [id], onDelete: Cascade)
}
```

En el modelo `proyecto_documentos`, añadir tras `estado`:

```prisma
  publico        Boolean   @default(false)
```

En el modelo `proyectos`, añadir a la lista de relaciones (junto a `confirmaciones`):

```prisma
  enlace           proyecto_enlaces?
```

- [ ] **Step 2: Crear y aplicar la migración**

Run: `npx prisma migrate dev --name portal_seguimiento_cliente`
Expected: crea la migración y aplica; `npx prisma generate` corre solo.

- [ ] **Step 3: Verificar que la tabla existe**

Run: `npx prisma migrate status`
Expected: `Database schema is up to date!`

- [ ] **Step 4: Añadir los tipos**

En `types/index.ts`, al final:

```ts
export interface EnlaceSeguimiento {
  token: string;
  activo: boolean;
  ver_pagos: boolean;
  ver_documentos: boolean;
  ver_fotos: boolean;
  ver_contacto: boolean;
  visitas: number;
  ultima_visita: string | null;
  created_at: string;
}

export type EstadoEtapaPublica = 'completada' | 'en_curso' | 'pendiente';

export interface EtapaPublica {
  nombre: string;
  estado: EstadoEtapaPublica;
  fecha: string | null;
}

/** Lo ÚNICO que sale al mundo. Se arma campo por campo (lista blanca). */
export interface SeguimientoPublico {
  orden: string;
  cliente: string;
  estado: string;
  entrega: string | null;
  etapas: EtapaPublica[];
  ultimaNovedad: { texto: string; fecha: string } | null;
  pagos: { total: number; pagado: number; saldo: number } | null;
  documentos: { id: string; nombre: string }[];
  contacto: { nombre: string; whatsapp: string | null } | null;
}
```

En la interfaz `Documento` existente, añadir:

```ts
  publico?: boolean;
```

En la interfaz `Proyecto` existente, añadir:

```ts
  enlace?: EnlaceSeguimiento | null;
```

- [ ] **Step 5: Verificar tipos**

Run: `npx tsc --noEmit`
Expected: sin errores.

- [ ] **Step 6: Commit**

```bash
git add prisma/schema.prisma prisma/migrations types/index.ts
git commit -m "feat: modelo de enlaces de seguimiento y campo publico en documentos"
```

---

## Task 2: Funciones puras del portal

**Files:**
- Create: `lib/utils/seguimiento.ts`
- Test: `scripts/test-seguimiento.ts`

**Interfaces:**
- Consumes: `EtapaFlujo`, `EtapaPublica`, `SeguimientoPublico` de `@/types`; `DOC_PREFIX` de `@/lib/constants`.
- Produces: `ETAPA_PUBLICA`, `estadoPublico(confirmadas: Set<EtapaFlujo>): string`, `construirEtapas(confirmaciones): EtapaPublica[]`, `ultimaNovedad(confirmaciones, subEtapas): { texto, fecha } | null`, `fechaLarga(iso: string): string`, `textoEntrega(fechaEntrega, hoy, entregado): string | null`, `nombreLimpio(nombre: string): string`, `armarSeguimientoPublico(datos: DatosSeguimiento, opciones: OpcionesVisibilidad): SeguimientoPublico`, y los tipos `DatosSeguimiento` y `OpcionesVisibilidad`.

- [ ] **Step 1: Escribir el test que falla**

Crear `scripts/test-seguimiento.ts`:

```ts
// Tests unitarios de las funciones puras del portal de seguimiento.
import {
  estadoPublico, construirEtapas, ultimaNovedad, fechaLarga,
  textoEntrega, nombreLimpio, armarSeguimientoPublico,
} from '../lib/utils/seguimiento';
import type { EtapaFlujo } from '../types';

let pass = 0, fail = 0;
const eq = (got: unknown, exp: unknown, msg: string) => {
  const ok = JSON.stringify(got) === JSON.stringify(exp);
  console.log((ok ? '✅ ' : `❌ (got ${JSON.stringify(got)}) `) + msg);
  ok ? pass++ : fail++;
};

const set = (...e: EtapaFlujo[]) => new Set<EtapaFlujo>(e);

// estadoPublico
eq(estadoPublico(set()), 'En diseño', 'sin firmas → En diseño');
eq(estadoPublico(set('ingenieria')), 'Comprando materiales', 'ingeniería firmada');
eq(estadoPublico(set('ingenieria', 'logistica')), 'En fabricación', 'logística firmada');
eq(estadoPublico(set('ingenieria', 'logistica', 'produccion')), 'En control de calidad', 'producción firmada');
eq(estadoPublico(set('ingenieria', 'logistica', 'produccion', 'pruebas')), 'Listo para entrega', 'pruebas firmadas');
eq(estadoPublico(set('ingenieria', 'logistica', 'produccion', 'pruebas', 'completado')), 'Entregado', 'completado');

// construirEtapas
eq(
  construirEtapas([{ etapa: 'ingenieria', confirmada_at: '2026-07-12T15:00:00.000Z' }]),
  [
    { nombre: 'Diseño y planos', estado: 'completada', fecha: '2026-07-12T15:00:00.000Z' },
    { nombre: 'Compra de materiales', estado: 'en_curso', fecha: null },
    { nombre: 'Fabricación', estado: 'pendiente', fecha: null },
    { nombre: 'Control de calidad', estado: 'pendiente', fecha: null },
    { nombre: 'Listo para entrega', estado: 'pendiente', fecha: null },
  ],
  'la primera etapa sin firmar queda en curso'
);
eq(
  construirEtapas([]).map((e) => e.estado),
  ['en_curso', 'pendiente', 'pendiente', 'pendiente', 'pendiente'],
  'sin firmas: solo la primera está en curso'
);

// ultimaNovedad — gana el evento más reciente de ambas fuentes
eq(
  ultimaNovedad(
    [{ etapa: 'ingenieria', confirmada_at: '2026-07-12T15:00:00.000Z' }],
    [{ nombre: 'Área de Pintura', estado: 'COMPLETADO', completado_at: '2026-08-01T10:00:00.000Z' }]
  ),
  { texto: 'Se completó Área de Pintura', fecha: '2026-08-01T10:00:00.000Z' },
  'gana la sub-etapa más reciente'
);
eq(
  ultimaNovedad([{ etapa: 'logistica', confirmada_at: '2026-08-05T10:00:00.000Z' }], []),
  { texto: 'Se completó Compra de materiales', fecha: '2026-08-05T10:00:00.000Z' },
  'confirmación traducida a vocabulario de cliente'
);
eq(ultimaNovedad([], []), null, 'sin eventos → null');
eq(
  ultimaNovedad([], [{ nombre: 'Área de Corte', estado: 'PENDIENTE', completado_at: null }]),
  null,
  'sub-etapa no completada no cuenta'
);

// fechaLarga y textoEntrega
eq(fechaLarga('2026-08-28'), '28 de agosto de 2026', 'fecha en texto largo');
eq(textoEntrega('2026-08-28', '2026-08-11', false), 'Entrega estimada: 28 de agosto de 2026', 'fecha futura');
eq(
  textoEntrega('2026-08-01', '2026-08-11', false),
  'En proceso — tu ejecutivo te contactará con la fecha actualizada',
  'fecha vencida: nunca dice retrasado'
);
eq(textoEntrega('2026-08-01', '2026-08-11', true), 'Pedido entregado', 'entregado');
eq(textoEntrega(null, '2026-08-11', false), null, 'sin fecha → null');

// nombreLimpio
eq(nombreLimpio('OC: orden-compra.pdf'), 'orden-compra.pdf', 'quita el prefijo interno');
eq(nombreLimpio('plano-tablero.pdf'), 'plano-tablero.pdf', 'sin prefijo queda igual');

// armarSeguimientoPublico — la lista blanca
const datos = {
  orden: 'PR-07-2026',
  cliente: 'ACME',
  fechaEntrega: '2026-08-28',
  confirmaciones: [{ etapa: 'ingenieria', confirmada_at: '2026-07-12T15:00:00.000Z' }],
  subEtapas: [],
  monto: 10000,
  adelanto: 4000,
  pagos: [{ monto: 1000 }],
  documentosPublicos: [{ id: 'doc-1', nombre: 'OC: orden.pdf' }],
  responsable: 'José Flores',
  telefonoEmpresa: '51999888777',
  hoy: '2026-08-11',
};
const todo = armarSeguimientoPublico(datos, { verPagos: true, verDocumentos: true, verContacto: true });
eq(todo.pagos, { total: 10000, pagado: 5000, saldo: 5000 }, 'pagos: adelanto + pagos sueltos');
eq(todo.documentos, [{ id: 'doc-1', nombre: 'orden.pdf' }], 'documentos con nombre limpio');
eq(todo.contacto, { nombre: 'José Flores', whatsapp: '51999888777' }, 'contacto completo');
eq(todo.estado, 'Comprando materiales', 'estado traducido');

const cerrado = armarSeguimientoPublico(datos, { verPagos: false, verDocumentos: false, verContacto: false });
eq(cerrado.pagos, null, 'con ver_pagos apagado no hay cifras');
eq(cerrado.documentos, [], 'con ver_documentos apagado no hay archivos');
eq(cerrado.contacto, null, 'con ver_contacto apagado no hay contacto');
eq(
  JSON.stringify(cerrado).includes('10000'),
  false,
  'el monto NO aparece por ningún lado cuando los pagos están apagados'
);

const sinTelefono = armarSeguimientoPublico({ ...datos, telefonoEmpresa: null }, { verPagos: true, verDocumentos: true, verContacto: true });
eq(sinTelefono.contacto, { nombre: 'José Flores', whatsapp: null }, 'sin teléfono configurado el contacto no inventa número');

console.log(`\n===== ${pass} OK / ${fail} fallos =====`);
process.exit(fail ? 1 : 0);
```

- [ ] **Step 2: Ejecutar el test y verificar que falla**

Run: `npx tsx scripts/test-seguimiento.ts`
Expected: FALLA con "Cannot find module '../lib/utils/seguimiento'".

- [ ] **Step 3: Implementar las funciones puras**

Crear `lib/utils/seguimiento.ts`:

```ts
import type { EtapaFlujo, EtapaPublica, SeguimientoPublico } from '@/types';
import { DOC_PREFIX } from '@/lib/constants';

/**
 * Traducción del flujo interno al vocabulario del cliente. "Logística" y
 * "Pruebas" son lenguaje de taller; el cliente lee otra cosa. El motor de
 * firmas no cambia: esto es solo la capa de presentación pública.
 */
export const ETAPA_PUBLICA: Record<EtapaFlujo, string> = {
  ingenieria: 'Diseño y planos',
  logistica: 'Compra de materiales',
  produccion: 'Fabricación',
  pruebas: 'Control de calidad',
  completado: 'Listo para entrega',
};

const ORDEN: EtapaFlujo[] = ['ingenieria', 'logistica', 'produccion', 'pruebas', 'completado'];

/** Estado que se muestra según la última etapa firmada. */
const ESTADO_POR_ETAPA: Record<EtapaFlujo, string> = {
  ingenieria: 'Comprando materiales',
  logistica: 'En fabricación',
  produccion: 'En control de calidad',
  pruebas: 'Listo para entrega',
  completado: 'Entregado',
};

export const estadoPublico = (confirmadas: Set<EtapaFlujo>): string => {
  for (let i = ORDEN.length - 1; i >= 0; i--) {
    if (confirmadas.has(ORDEN[i])) return ESTADO_POR_ETAPA[ORDEN[i]];
  }
  return 'En diseño';
};

interface ConfirmacionInput {
  etapa: string;
  confirmada_at?: string | null;
}

interface SubEtapaInput {
  nombre: string;
  estado?: string | null;
  completado_at?: string | null;
}

/** Las cinco etapas: firmadas como completadas, la primera pendiente en curso. */
export const construirEtapas = (confirmaciones: ConfirmacionInput[]): EtapaPublica[] => {
  const fechas = new Map(confirmaciones.map((c) => [c.etapa, c.confirmada_at ?? null]));
  let enCursoAsignada = false;
  return ORDEN.map((etapa) => {
    if (fechas.has(etapa)) {
      return { nombre: ETAPA_PUBLICA[etapa], estado: 'completada' as const, fecha: fechas.get(etapa) ?? null };
    }
    if (!enCursoAsignada) {
      enCursoAsignada = true;
      return { nombre: ETAPA_PUBLICA[etapa], estado: 'en_curso' as const, fecha: null };
    }
    return { nombre: ETAPA_PUBLICA[etapa], estado: 'pendiente' as const, fecha: null };
  });
};

/**
 * El avance más reciente, mirando tanto las firmas de etapa como las
 * sub-etapas de producción. Sin nombre del operario: al cliente le importa
 * el hecho, y publicar quién lo hizo es exponer al personal.
 */
export const ultimaNovedad = (
  confirmaciones: ConfirmacionInput[],
  subEtapas: SubEtapaInput[]
): { texto: string; fecha: string } | null => {
  const eventos: { texto: string; fecha: string }[] = [];

  for (const c of confirmaciones) {
    const nombre = ETAPA_PUBLICA[c.etapa as EtapaFlujo];
    if (nombre && c.confirmada_at) eventos.push({ texto: `Se completó ${nombre}`, fecha: c.confirmada_at });
  }
  for (const s of subEtapas) {
    if (s.estado === 'COMPLETADO' && s.completado_at) {
      eventos.push({ texto: `Se completó ${s.nombre}`, fecha: s.completado_at });
    }
  }
  if (eventos.length === 0) return null;

  eventos.sort((a, b) => (a.fecha < b.fecha ? 1 : -1));
  return eventos[0];
};

const MESES = [
  'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
  'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre',
];

/** "2026-08-28" → "28 de agosto de 2026". Sin toLocaleDateString: determinista. */
export const fechaLarga = (fechaISO: string): string => {
  const [anio, mes, dia] = fechaISO.slice(0, 10).split('-').map(Number);
  return `${dia} de ${MESES[mes - 1]} de ${anio}`;
};

/**
 * El portal NUNCA dice "retrasado": es una etiqueta de gestión interna y en
 * la cara del cliente juega en contra. Si la fecha pasó, se avisa que el
 * ejecutivo dará la nueva.
 */
export const textoEntrega = (
  fechaEntrega: string | null | undefined,
  hoy: string,
  entregado: boolean
): string | null => {
  if (entregado) return 'Pedido entregado';
  if (!fechaEntrega) return null;
  if (fechaEntrega < hoy) return 'En proceso — tu ejecutivo te contactará con la fecha actualizada';
  return `Entrega estimada: ${fechaLarga(fechaEntrega)}`;
};

/** Quita el prefijo interno con el que se clasifican los adjuntos. */
export const nombreLimpio = (nombre: string): string => {
  for (const prefijo of Object.values(DOC_PREFIX)) {
    if (nombre.startsWith(prefijo)) return nombre.slice(prefijo.length);
  }
  return nombre;
};

export interface DatosSeguimiento {
  orden: string;
  cliente: string;
  fechaEntrega: string | null;
  confirmaciones: ConfirmacionInput[];
  subEtapas: SubEtapaInput[];
  monto: number;
  adelanto: number;
  pagos: { monto?: number | null }[];
  documentosPublicos: { id: string; nombre: string }[];
  responsable: string | null;
  telefonoEmpresa: string | null;
  hoy: string;
}

export interface OpcionesVisibilidad {
  verPagos: boolean;
  verDocumentos: boolean;
  verContacto: boolean;
}

/**
 * Arma la respuesta pública campo por campo: parte de nada y añade solo lo
 * permitido. Es lista blanca a propósito — si mañana aparece una columna
 * nueva en el modelo, no se publica sola.
 */
export const armarSeguimientoPublico = (
  d: DatosSeguimiento,
  o: OpcionesVisibilidad
): SeguimientoPublico => {
  const confirmadas = new Set(d.confirmaciones.map((c) => c.etapa as EtapaFlujo));
  const entregado = confirmadas.has('completado');

  const pagado = d.adelanto + d.pagos.reduce((s, p) => s + (p.monto ?? 0), 0);

  return {
    orden: d.orden,
    cliente: d.cliente,
    estado: estadoPublico(confirmadas),
    entrega: textoEntrega(d.fechaEntrega, d.hoy, entregado),
    etapas: construirEtapas(d.confirmaciones),
    ultimaNovedad: ultimaNovedad(d.confirmaciones, d.subEtapas),
    pagos: o.verPagos
      ? {
          total: d.monto,
          pagado: Math.round(pagado * 100) / 100,
          saldo: Math.max(0, Math.round((d.monto - pagado) * 100) / 100),
        }
      : null,
    documentos: o.verDocumentos
      ? d.documentosPublicos.map((doc) => ({ id: doc.id, nombre: nombreLimpio(doc.nombre) }))
      : [],
    contacto: o.verContacto && d.responsable
      ? { nombre: d.responsable, whatsapp: d.telefonoEmpresa }
      : null,
  };
};
```

- [ ] **Step 4: Ejecutar el test y verificar que pasa**

Run: `npx tsx scripts/test-seguimiento.ts`
Expected: `===== 24 OK / 0 fallos =====`

- [ ] **Step 5: Commit**

```bash
git add lib/utils/seguimiento.ts scripts/test-seguimiento.ts
git commit -m "feat: funciones puras del portal de seguimiento con lista blanca de campos"
```

---

## Task 3: Consulta pública por token

**Files:**
- Create: `lib/publico/seguimiento.ts`

**Interfaces:**
- Consumes: `armarSeguimientoPublico`, `DatosSeguimiento` de `@/lib/utils/seguimiento`; `prisma` de `@/lib/db`.
- Produces: `getSeguimientoPublico(token: string): Promise<SeguimientoPublico | null>`, `registrarVisita(token: string): Promise<void>`.

- [ ] **Step 1: Implementar la consulta**

Crear `lib/publico/seguimiento.ts`:

```ts
import { prisma } from '@/lib/db';
import { armarSeguimientoPublico } from '@/lib/utils/seguimiento';
import type { SeguimientoPublico } from '@/types';

/**
 * Único punto de acceso a los datos del enlace público. Devuelve null en
 * todos los casos de "no disponible" (token inexistente, enlace revocado,
 * proyecto en papelera) para que la página responda siempre igual y no se
 * pueda distinguir "nunca existió" de "fue revocado".
 */
export const getSeguimientoPublico = async (token: string): Promise<SeguimientoPublico | null> => {
  const enlace = await prisma.proyecto_enlaces.findUnique({
    where: { token },
    include: {
      proyecto: {
        include: {
          comercial: { select: { fecha_entrega: true, adelanto: true } },
          confirmaciones: { select: { etapa: true, confirmada_at: true } },
          etapas: { select: { nombre: true, estado: true, completado_at: true } },
          pagos: { select: { monto: true } },
          documentos: {
            where: { publico: true },
            select: { id: true, nombre: true },
            orderBy: { created_at: 'desc' },
          },
        },
      },
    },
  });

  if (!enlace || !enlace.activo) return null;
  const p = enlace.proyecto;
  if (!p || p.activo === false) return null;

  const config = await prisma.company_config.findFirst({ select: { telefono: true } });

  return armarSeguimientoPublico(
    {
      orden: p.id,
      cliente: p.cliente,
      fechaEntrega: p.comercial?.fecha_entrega ?? null,
      confirmaciones: p.confirmaciones.map((c) => ({
        etapa: c.etapa,
        confirmada_at: c.confirmada_at.toISOString(),
      })),
      subEtapas: p.etapas.map((e) => ({
        nombre: e.nombre,
        estado: e.estado,
        completado_at: e.completado_at ? e.completado_at.toISOString() : null,
      })),
      monto: p.monto,
      adelanto: p.comercial?.adelanto ?? 0,
      pagos: p.pagos,
      documentosPublicos: p.documentos,
      responsable: p.usuario_nombre,
      telefonoEmpresa: config?.telefono ?? null,
      hoy: new Date().toISOString().split('T')[0],
    },
    {
      verPagos: enlace.ver_pagos,
      verDocumentos: enlace.ver_documentos,
      verContacto: enlace.ver_contacto,
    }
  );
};

/** Suma una visita. Nunca lanza: un fallo aquí no debe romper la página. */
export const registrarVisita = async (token: string): Promise<void> => {
  try {
    await prisma.proyecto_enlaces.update({
      where: { token },
      data: { visitas: { increment: 1 }, ultima_visita: new Date() },
    });
  } catch (err) {
    console.error('No se pudo registrar la visita del enlace:', err);
  }
};
```

- [ ] **Step 2: Verificar tipos**

Run: `npx tsc --noEmit`
Expected: sin errores.

- [ ] **Step 3: Commit**

```bash
git add lib/publico/seguimiento.ts
git commit -m "feat: consulta del seguimiento público por token"
```

---

## Task 4: API privada del enlace

**Files:**
- Create: `app/api/proyectos/[id]/enlace/route.ts`
- Modify: `app/api/proyectos/[id]/route.ts` (función `buildFullProyecto`)

**Interfaces:**
- Consumes: `getSessionUser`, `getRolePermissionsServer`, `registrarActividad`.
- Produces: `POST/PATCH/DELETE /api/proyectos/[id]/enlace`; el proyecto completo pasa a incluir `enlace`.

- [ ] **Step 1: Crear la ruta**

Crear `app/api/proyectos/[id]/enlace/route.ts`:

```ts
import { NextResponse } from 'next/server';
import { randomBytes } from 'node:crypto';
import { prisma } from '@/lib/db';
import { getSessionUser } from '@/lib/auth/session-user';
import { getRolePermissionsServer } from '@/lib/auth/permissions-server';
import { registrarActividad } from '@/lib/utils/actividad';
import type { Rol } from '@/types';

/** 192 bits de aleatoriedad: es lo único que protege el enlace sin contraseña. */
const nuevoToken = (): string => randomBytes(24).toString('base64url');

/** Solo Comercial y Admin deciden qué ve el cliente. */
const puedeGestionar = async (rol: Rol): Promise<boolean> => {
  const perms = await getRolePermissionsServer();
  return perms[rol]?.canEditComercial === true;
};

export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ error: 'No autenticado' }, { status: 401 });
    if (!(await puedeGestionar(user.rol as Rol))) {
      return NextResponse.json({ error: 'Sin permiso para gestionar el enlace' }, { status: 403 });
    }

    const proyecto = await prisma.proyectos.findUnique({ where: { id }, select: { cliente: true } });
    if (!proyecto) return NextResponse.json({ error: 'Proyecto no encontrado' }, { status: 404 });

    const token = nuevoToken();
    const enlace = await prisma.proyecto_enlaces.upsert({
      where: { proyecto_id: id },
      create: { proyecto_id: id, token, creado_por: user.nombre },
      // Regenerar: token nuevo, contador a cero y enlace reactivado.
      update: { token, activo: true, visitas: 0, ultima_visita: null, creado_por: user.nombre },
    });

    await registrarActividad({
      proyectoId: id,
      cliente: proyecto.cliente,
      usuario: user.nombre,
      rol: user.rol,
      accion: 'enlace_cliente',
      detalle: 'generó un enlace de seguimiento para el cliente',
    });

    return NextResponse.json(enlace, { status: 201 });
  } catch (err) {
    console.error('POST /api/proyectos/[id]/enlace error:', err);
    return NextResponse.json({ error: 'Error interno del servidor' }, { status: 500 });
  }
}

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ error: 'No autenticado' }, { status: 401 });
    if (!(await puedeGestionar(user.rol as Rol))) {
      return NextResponse.json({ error: 'Sin permiso para gestionar el enlace' }, { status: 403 });
    }

    const body: unknown = await request.json();
    const campos = ['activo', 'ver_pagos', 'ver_documentos', 'ver_fotos', 'ver_contacto'] as const;
    const data: Record<string, boolean> = {};
    for (const campo of campos) {
      const valor = (body as Record<string, unknown>)?.[campo];
      if (typeof valor === 'boolean') data[campo] = valor;
    }
    if (Object.keys(data).length === 0) {
      return NextResponse.json({ error: 'Nada que actualizar' }, { status: 400 });
    }

    try {
      const enlace = await prisma.proyecto_enlaces.update({ where: { proyecto_id: id }, data });
      return NextResponse.json(enlace);
    } catch (e: unknown) {
      if (typeof e === 'object' && e !== null && 'code' in e && (e as { code: string }).code === 'P2025') {
        return NextResponse.json({ error: 'Este proyecto no tiene enlace' }, { status: 404 });
      }
      throw e;
    }
  } catch (err) {
    console.error('PATCH /api/proyectos/[id]/enlace error:', err);
    return NextResponse.json({ error: 'Error interno del servidor' }, { status: 500 });
  }
}

export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ error: 'No autenticado' }, { status: 401 });
    if (!(await puedeGestionar(user.rol as Rol))) {
      return NextResponse.json({ error: 'Sin permiso para gestionar el enlace' }, { status: 403 });
    }

    try {
      await prisma.proyecto_enlaces.delete({ where: { proyecto_id: id } });
    } catch (e: unknown) {
      if (typeof e === 'object' && e !== null && 'code' in e && (e as { code: string }).code === 'P2025') {
        return NextResponse.json({ error: 'Este proyecto no tiene enlace' }, { status: 404 });
      }
      throw e;
    }

    await registrarActividad({
      proyectoId: id,
      usuario: user.nombre,
      rol: user.rol,
      accion: 'enlace_cliente',
      detalle: 'revocó el enlace de seguimiento del cliente',
    });

    return NextResponse.json({ success: true });
  } catch (err) {
    console.error('DELETE /api/proyectos/[id]/enlace error:', err);
    return NextResponse.json({ error: 'Error interno del servidor' }, { status: 500 });
  }
}
```

- [ ] **Step 2: Incluir el enlace en el proyecto completo**

En `app/api/proyectos/[id]/route.ts`, dentro del `include` de `buildFullProyecto`, añadir tras `confirmaciones: true,`:

```ts
      enlace: true,
```

Y en el `const { ... } = p;` que desestructura, añadir `enlace` a la lista, y en el objeto `fullProyecto` añadir:

```ts
    enlace,
```

- [ ] **Step 3: Verificar tipos y arrancar**

Run: `npx tsc --noEmit && npm run lint`
Expected: sin errores.

- [ ] **Step 4: Probar a mano contra el servidor**

Con `npm run dev` corriendo y un proyecto existente:

```bash
node -e "
const B='http://localhost:3000';
(async () => {
  const r = await fetch(B+'/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:'jflores@bbti.com.pe',password:'jflores03'})});
  const cookie = r.headers.getSetCookie().map(c=>c.split(';')[0]).join('; ');
  const lista = await (await fetch(B+'/api/proyectos',{headers:{cookie}})).json();
  const id = lista[0].id;
  const gen = await fetch(B+'/api/proyectos/'+id+'/enlace',{method:'POST',headers:{cookie}});
  console.log('POST enlace →', gen.status, await gen.json());
})();
"
```
Expected: `201` y un objeto con `token` de 32 caracteres.

- [ ] **Step 5: Commit**

```bash
git add app/api/proyectos
git commit -m "feat: generar, ajustar y revocar el enlace de seguimiento"
```

---

## Task 5: Ruta pública exenta del guard y límite por IP

**Files:**
- Create: `lib/publico/rate-limit-ip.ts`
- Modify: `proxy.ts`

**Interfaces:**
- Produces: `ipDesdeHeaders(headers: Headers): string`, `excedeLimite(ip: string): boolean`.

- [ ] **Step 1: Crear el límite por IP**

Crear `lib/publico/rate-limit-ip.ts`:

```ts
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
```

- [ ] **Step 2: Eximir las rutas públicas en el proxy**

En `proxy.ts`, en el bloque de rutas que pasan sin sesión, añadir las dos líneas nuevas conservando el patrón de frontera exacta:

```ts
  if (
    pathname === '/api/health' ||
    pathname === '/api/cron' || pathname.startsWith('/api/cron/') ||
    pathname === '/api/auth' || pathname.startsWith('/api/auth/') ||
    // Portal del cliente: enlace secreto, sin sesión. El token es la credencial.
    pathname === '/seguimiento' || pathname.startsWith('/seguimiento/') ||
    pathname === '/api/publico' || pathname.startsWith('/api/publico/')
  ) {
    const res = applySecurityHeaders(NextResponse.next({ request }));
    // Un enlace reenviado no debe acabar indexado en Google.
    if (pathname.startsWith('/seguimiento') || pathname.startsWith('/api/publico')) {
      res.headers.set('X-Robots-Tag', 'noindex, nofollow');
    }
    return res;
  }
```

- [ ] **Step 3: Verificar que la ruta ya no redirige al login**

Run: `curl -s -o /dev/null -w "%{http_code}\n" http://localhost:3000/seguimiento/inventado`
Expected: `404` (no `307` a `/login`).

- [ ] **Step 4: Commit**

```bash
git add proxy.ts lib/publico/rate-limit-ip.ts
git commit -m "feat: eximir el portal del cliente del guard de sesión con noindex y límite por IP"
```

---

## Task 6: Página del cliente

**Files:**
- Create: `app/(publico)/layout.tsx`
- Create: `app/(publico)/not-found.tsx`
- Create: `app/(publico)/seguimiento/[token]/page.tsx`
- Create: `components/publico/TarjetaEstado.tsx`
- Create: `components/publico/UltimaNovedad.tsx`
- Create: `components/publico/LineaTiempo.tsx`

**Interfaces:**
- Consumes: `getSeguimientoPublico`, `registrarVisita`, tipos `SeguimientoPublico` y `EtapaPublica`.
- Produces: la ruta `/seguimiento/[token]`.

- [ ] **Step 1: Layout claro sin barra lateral**

Crear `app/(publico)/layout.tsx`:

```tsx
// Layout del portal del cliente: tema CLARO y sin barra lateral. El <html>
// raíz lleva class="dark", por eso aquí no se usan variantes dark: sino
// clases claras explícitas.
export default function PublicoLayout({ children }: { children: React.ReactNode }) {
  return <div className="min-h-screen bg-[#f6f7f9]">{children}</div>;
}
```

- [ ] **Step 2: Página de enlace no disponible**

Crear `app/(publico)/not-found.tsx`:

```tsx
export default function EnlaceNoDisponible() {
  return (
    <div className="min-h-screen flex flex-col items-center justify-center px-6 text-center">
      <div className="text-2xl font-extrabold tracking-tight text-[#255468] mb-4">
        bb<span className="text-[#ec9d2e]">ti</span>
      </div>
      <h1 className="text-lg font-semibold text-slate-800">Este enlace ya no está disponible</h1>
      <p className="mt-2 text-sm text-slate-500 max-w-sm">
        Es posible que haya sido reemplazado por uno nuevo. Comunícate con tu ejecutivo de BBTI
        para recibir el enlace actualizado.
      </p>
    </div>
  );
}
```

- [ ] **Step 3: Componentes de presentación**

Crear `components/publico/TarjetaEstado.tsx`:

```tsx
interface Props {
  orden: string;
  cliente: string;
  estado: string;
  entrega: string | null;
}

export const TarjetaEstado = ({ orden, cliente, estado, entrega }: Props) => (
  <div className="bg-white border border-slate-200 rounded-xl p-4">
    <p className="text-[11px] tracking-wide text-slate-400 uppercase">
      {orden} · {cliente}
    </p>
    <p className="text-xl font-bold text-[#255468] mt-1">{estado}</p>
    {entrega && <p className="text-sm text-slate-500 mt-1">{entrega}</p>}
  </div>
);
```

Crear `components/publico/UltimaNovedad.tsx`:

```tsx
import { tiempoRelativo } from '@/lib/utils/format';

interface Props {
  texto: string;
  fecha: string;
}

export const UltimaNovedad = ({ texto, fecha }: Props) => (
  <div className="bg-[#fff6e6] border-l-4 border-[#ec9d2e] rounded-r-xl px-4 py-3">
    <p className="text-sm font-semibold text-slate-800">{texto}</p>
    <p className="text-xs text-slate-500 mt-0.5">{tiempoRelativo(fecha)}</p>
  </div>
);
```

Crear `components/publico/LineaTiempo.tsx`:

```tsx
import type { EtapaPublica } from '@/types';
import { fechaLarga } from '@/lib/utils/seguimiento';

interface Props {
  etapas: EtapaPublica[];
}

export const LineaTiempo = ({ etapas }: Props) => (
  <div className="bg-white border border-slate-200 rounded-xl p-4">
    {etapas.map((etapa, i) => (
      <div key={etapa.nombre}>
        <div className="flex items-start gap-3">
          <span
            className={
              etapa.estado === 'completada'
                ? 'w-4 h-4 rounded-full bg-green-600 shrink-0 mt-0.5 flex items-center justify-center text-[9px] text-white'
                : etapa.estado === 'en_curso'
                  ? 'w-4 h-4 rounded-full bg-[#ec9d2e] shrink-0 mt-0.5 ring-4 ring-[#ec9d2e]/25'
                  : 'w-4 h-4 rounded-full bg-slate-300 shrink-0 mt-0.5'
            }
          >
            {etapa.estado === 'completada' ? '✓' : ''}
          </span>
          <div>
            <p className={etapa.estado === 'pendiente' ? 'text-sm text-slate-400' : 'text-sm font-semibold text-slate-800'}>
              {etapa.nombre}
            </p>
            <p className="text-xs text-slate-400">
              {etapa.estado === 'completada' && etapa.fecha
                ? fechaLarga(etapa.fecha.slice(0, 10))
                : etapa.estado === 'en_curso'
                  ? 'En curso'
                  : ''}
            </p>
          </div>
        </div>
        {i < etapas.length - 1 && <div className="w-0.5 h-4 bg-slate-200 ml-[7px]" />}
      </div>
    ))}
  </div>
);
```

- [ ] **Step 4: La página**

Crear `app/(publico)/seguimiento/[token]/page.tsx`:

```tsx
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getSeguimientoPublico, registrarVisita } from '@/lib/publico/seguimiento';
import { TarjetaEstado } from '@/components/publico/TarjetaEstado';
import { UltimaNovedad } from '@/components/publico/UltimaNovedad';
import { LineaTiempo } from '@/components/publico/LineaTiempo';
import { fm } from '@/lib/utils/format';

export const metadata: Metadata = {
  title: 'Seguimiento de pedido — BBTI',
  robots: { index: false, follow: false },
};

// El avance cambia a cada rato: nada de caché estática.
export const dynamic = 'force-dynamic';

export default async function SeguimientoPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const data = await getSeguimientoPublico(token);
  if (!data) notFound();

  await registrarVisita(token);

  return (
    <div className="max-w-md mx-auto pb-10">
      <header className="bg-[#255468] text-white px-4 py-3 flex items-center gap-2">
        <span className="font-extrabold tracking-tight">
          bb<span className="text-[#ec9d2e]">ti</span>
        </span>
        <span className="text-xs opacity-80">Seguimiento de pedido</span>
      </header>

      <main className="p-3 space-y-3">
        <TarjetaEstado orden={data.orden} cliente={data.cliente} estado={data.estado} entrega={data.entrega} />

        {data.ultimaNovedad && (
          <UltimaNovedad texto={data.ultimaNovedad.texto} fecha={data.ultimaNovedad.fecha} />
        )}

        <LineaTiempo etapas={data.etapas} />

        {data.documentos.length > 0 && (
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <p className="text-[11px] uppercase tracking-wide text-slate-400 font-bold mb-2">Documentos</p>
            <div className="space-y-2">
              {data.documentos.map((doc) => (
                <a
                  key={doc.id}
                  href={`/api/publico/seguimiento/${token}/documento/${doc.id}`}
                  className="flex items-center justify-between text-sm text-slate-700 hover:text-[#255468]"
                >
                  <span className="truncate">{doc.nombre}</span>
                  <span className="text-xs text-[#255468] font-semibold shrink-0 ml-2">Descargar</span>
                </a>
              ))}
            </div>
          </div>
        )}

        {data.pagos && (
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <p className="text-[11px] uppercase tracking-wide text-slate-400 font-bold mb-2">Estado de pago</p>
            <div className="flex justify-between text-sm text-slate-600 py-0.5">
              <span>Total</span><span className="font-semibold text-slate-800">{fm(data.pagos.total)}</span>
            </div>
            <div className="flex justify-between text-sm text-slate-600 py-0.5">
              <span>Pagado</span><span className="font-semibold text-green-700">{fm(data.pagos.pagado)}</span>
            </div>
            <div className="flex justify-between text-sm text-slate-600 py-0.5 border-t border-slate-100 mt-1 pt-1.5">
              <span>Saldo</span><span className="font-bold text-slate-900">{fm(data.pagos.saldo)}</span>
            </div>
          </div>
        )}

        {data.contacto && (
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <p className="text-[11px] uppercase tracking-wide text-slate-400 font-bold">Tu ejecutivo</p>
            <p className="text-sm font-semibold text-slate-800 mt-1">{data.contacto.nombre}</p>
            {data.contacto.whatsapp && (
              <a
                href={`https://wa.me/${data.contacto.whatsapp}?text=${encodeURIComponent(`Hola, consulto por mi pedido ${data.orden}`)}`}
                className="block text-center bg-[#25D366] text-white text-sm font-bold rounded-lg py-2 mt-3"
              >
                Consultar por WhatsApp
              </a>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
```

- [ ] **Step 5: Verificar en el navegador**

Con un token real generado en la Task 4:
Run: `curl -s -o /dev/null -w "%{http_code}\n" "http://localhost:3000/seguimiento/<TOKEN>"`
Expected: `200`. Con un token inventado: `404`.

- [ ] **Step 6: Commit**

```bash
git add "app/(publico)" components/publico
git commit -m "feat: página de seguimiento del cliente con línea de tiempo y última novedad"
```

---

## Task 7: Descarga pública de documentos

**Files:**
- Create: `app/api/publico/seguimiento/[token]/documento/[docId]/route.ts`

**Interfaces:**
- Consumes: `excedeLimite`, `ipDesdeHeaders`, `getR2SignedUrl`, `nombreLimpio`, `logDocumentoEvento`.

- [ ] **Step 1: Crear la ruta de descarga**

```ts
import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { getR2SignedUrl } from '@/lib/r2/r2Storage';
import { nombreLimpio } from '@/lib/utils/seguimiento';
import { excedeLimite, ipDesdeHeaders } from '@/lib/publico/rate-limit-ip';
import { logDocumentoEvento } from '@/lib/documento-eventos';

// Todos los rechazos responden 404 igual: no se distingue "no existe" de
// "existe pero no es público", que es lo que permitiría sondear el sistema.
const noDisponible = () => NextResponse.json({ error: 'No disponible' }, { status: 404 });

export async function GET(
  request: Request,
  { params }: { params: Promise<{ token: string; docId: string }> }
) {
  try {
    const { token, docId } = await params;

    if (excedeLimite(ipDesdeHeaders(request.headers))) {
      return NextResponse.json({ error: 'Demasiadas peticiones' }, { status: 429 });
    }

    const enlace = await prisma.proyecto_enlaces.findUnique({
      where: { token },
      select: { proyecto_id: true, activo: true, ver_documentos: true },
    });
    if (!enlace || !enlace.activo || !enlace.ver_documentos) return noDisponible();

    // Doble comprobación: el documento debe ser DE ESE proyecto y estar publicado.
    const doc = await prisma.proyecto_documentos.findFirst({
      where: { id: docId, proyecto_id: enlace.proyecto_id, publico: true },
      select: { id: true, nombre: true, storage_path: true },
    });
    if (!doc?.storage_path) return noDisponible();

    const url = await getR2SignedUrl(doc.storage_path, 300, nombreLimpio(doc.nombre));

    await logDocumentoEvento({
      documentoId: doc.id,
      proyectoId: enlace.proyecto_id,
      documentoNombre: doc.nombre,
      tipo: 'descarga',
      usuario: 'Cliente (enlace público)',
      rol: 'Cliente',
    });

    return NextResponse.redirect(url, 302);
  } catch (err) {
    console.error('GET descarga pública error:', err);
    return NextResponse.json({ error: 'Error interno del servidor' }, { status: 500 });
  }
}
```

- [ ] **Step 2: Verificar tipos**

Run: `npx tsc --noEmit`
Expected: sin errores.

- [ ] **Step 3: Commit**

```bash
git add "app/api/publico"
git commit -m "feat: descarga pública de documentos publicados, verificada por token y proyecto"
```

---

## Task 8: Marcar documentos como publicados

**Files:**
- Modify: `app/api/documentos/[id]/route.ts` (añadir `PATCH`)
- Create: `components/shared/BotonPublicar.tsx`
- Modify: `components/proyectos/tabs/TabIngenieria.tsx`
- Modify: `components/proyectos/tabs/TabComercial.tsx`

**Interfaces:**
- Produces: `PATCH /api/documentos/[id]` con cuerpo `{ publico: boolean }`; componente `BotonPublicar` con props `{ doc: Documento; onDone: () => Promise<void> | void }`.

> El botón vive en un componente compartido, no copiado en cada pestaña: las
> dos lo usan igual y duplicar la llamada al API en dos sitios garantiza que
> se desincronicen.

- [ ] **Step 1: Añadir el PATCH**

Al final de `app/api/documentos/[id]/route.ts`, con estos imports añadidos arriba: `getRolePermissionsServer` de `@/lib/auth/permissions-server` y `type { Rol }` de `@/types`:

```ts
/** Publica o despublica un documento en el portal del cliente. */
export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ error: 'No autenticado' }, { status: 401 });

    // Un solo responsable de lo que ve el cliente: Comercial (y Admin).
    const perms = await getRolePermissionsServer();
    if (perms[user.rol as Rol]?.canEditComercial !== true) {
      return NextResponse.json({ error: 'Sin permiso para publicar documentos' }, { status: 403 });
    }

    const body: unknown = await request.json();
    const publico = (body as { publico?: unknown })?.publico;
    if (typeof publico !== 'boolean') {
      return NextResponse.json({ error: 'El campo publico debe ser booleano' }, { status: 400 });
    }

    try {
      const doc = await prisma.proyecto_documentos.update({ where: { id }, data: { publico } });
      return NextResponse.json({ id: doc.id, publico: doc.publico });
    } catch (e: unknown) {
      if (typeof e === 'object' && e !== null && 'code' in e && (e as { code: string }).code === 'P2025') {
        return NextResponse.json({ error: 'Documento no encontrado' }, { status: 404 });
      }
      throw e;
    }
  } catch (err) {
    console.error('PATCH /api/documentos/[id] error:', err);
    return NextResponse.json({ error: 'Error interno del servidor' }, { status: 500 });
  }
}
```

- [ ] **Step 2: Crear el botón compartido**

Crear `components/shared/BotonPublicar.tsx`:

```tsx
'use client';

import { useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import type { Documento } from '@/types';
import { useAppStore } from '@/store/appStore';
import { can } from '@/lib/auth/permissions';
import { cn } from '@/lib/utils';

interface Props {
  doc: Documento;
  /** Se llama tras publicar/despublicar para que la pestaña recargue el proyecto. */
  onDone: () => Promise<void> | void;
}

/**
 * Publica o retira un documento del portal del cliente. Solo Comercial y
 * Admin lo ven: un único responsable de lo que ve el cliente.
 */
export const BotonPublicar = ({ doc, onDone }: Props) => {
  const { user } = useAppStore();
  const [guardando, setGuardando] = useState(false);

  if (!can(user, 'canEditComercial')) return null;

  const alternar = async () => {
    setGuardando(true);
    try {
      const res = await fetch(`/api/documentos/${doc.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ publico: !doc.publico }),
      });
      if (res.ok) await onDone();
    } finally {
      setGuardando(false);
    }
  };

  return (
    <button
      onClick={alternar}
      disabled={guardando}
      title={doc.publico ? 'Visible para el cliente — clic para ocultar' : 'Oculto — clic para mostrarlo al cliente'}
      className={cn(
        'p-1.5 rounded-lg transition-colors disabled:opacity-50',
        doc.publico ? 'text-green-400 hover:bg-green-500/10' : 'text-slate-500 hover:text-white hover:bg-slate-700'
      )}
    >
      {doc.publico ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
    </button>
  );
};
```

- [ ] **Step 3: Usarlo en ambas pestañas**

En `components/proyectos/tabs/TabIngenieria.tsx`, importar `BotonPublicar` y colocarlo antes del botón de descargar, en la lista de planos y en la de despiece:

```tsx
                <BotonPublicar doc={doc} onDone={refetch} />
```

En `components/proyectos/tabs/TabComercial.tsx`, importarlo y colocarlo junto al botón de descarga del archivo vigente en las tarjetas de OC y de Especificaciones:

```tsx
                <BotonPublicar doc={oc} onDone={refetch} />
```

```tsx
                <BotonPublicar doc={especificaciones} onDone={refetch} />
```

- [ ] **Step 4: Probar a mano**

Con `npm run dev`: entrar como Comercial a un proyecto con documentos, pulsar el ojo de un plano y comprobar que queda verde; recargar y verificar que persiste.

- [ ] **Step 5: Commit**

```bash
git add "app/api/documentos" components/proyectos/tabs
git commit -m "feat: publicar documentos en el portal del cliente desde Comercial"
```

---

## Task 9: Panel del enlace en la pestaña Comercial

**Files:**
- Create: `components/proyectos/TarjetaSeguimiento.tsx`
- Modify: `components/proyectos/tabs/TabComercial.tsx`

**Interfaces:**
- Consumes: `POST/PATCH/DELETE /api/proyectos/[id]/enlace`; `proyecto.enlace`.

- [ ] **Step 1: Crear el panel**

Crear `components/proyectos/TarjetaSeguimiento.tsx`:

```tsx
'use client';

import { useState } from 'react';
import { Link2, Copy, Check, RefreshCw, Trash2, Eye, Loader2 } from 'lucide-react';
import type { Proyecto } from '@/types';
import { useAppStore } from '@/store/appStore';
import { can } from '@/lib/auth/permissions';
import { tiempoRelativo } from '@/lib/utils/format';
import { nextSyncToken, applyIfFresh } from '@/lib/utils/proyecto-sync';
import { cn } from '@/lib/utils';

interface Props {
  proyecto: Proyecto;
  onUpdate: (p: Proyecto) => void;
}

const INTERRUPTORES = [
  { campo: 'ver_documentos', etiqueta: 'Documentos publicados' },
  { campo: 'ver_pagos', etiqueta: 'Estado de pago' },
  { campo: 'ver_contacto', etiqueta: 'Contacto del ejecutivo' },
] as const;

export const TarjetaSeguimiento = ({ proyecto, onUpdate }: Props) => {
  const { user } = useAppStore();
  const puedeGestionar = can(user, 'canEditComercial');
  const enlace = proyecto.enlace;
  const [trabajando, setTrabajando] = useState(false);
  const [copiado, setCopiado] = useState(false);

  if (!puedeGestionar) return null;

  const url = enlace ? `${window.location.origin}/seguimiento/${enlace.token}` : '';

  const refetch = async () => {
    const token = nextSyncToken();
    const res = await fetch(`/api/proyectos/${proyecto.id}`);
    if (res.ok) applyIfFresh(token, await res.json(), onUpdate);
  };

  const llamar = async (metodo: 'POST' | 'PATCH' | 'DELETE', body?: Record<string, boolean>) => {
    setTrabajando(true);
    try {
      const res = await fetch(`/api/proyectos/${proyecto.id}/enlace`, {
        method: metodo,
        headers: body ? { 'Content-Type': 'application/json' } : undefined,
        body: body ? JSON.stringify(body) : undefined,
      });
      if (res.ok) await refetch();
    } finally {
      setTrabajando(false);
    }
  };

  const copiar = async () => {
    await navigator.clipboard.writeText(url);
    setCopiado(true);
    setTimeout(() => setCopiado(false), 2000);
  };

  return (
    <div className="p-4 bg-slate-800/40 rounded-lg border border-slate-700">
      <div className="flex items-center gap-2 mb-3">
        <Link2 className="w-4 h-4 text-green-400" />
        <span className="text-sm font-medium text-white">Seguimiento del cliente</span>
      </div>

      {!enlace ? (
        <>
          <p className="text-xs text-slate-500 mb-2">
            Genera un enlace para que el cliente vea el avance de su pedido desde WhatsApp.
          </p>
          <button
            onClick={() => llamar('POST')}
            disabled={trabajando}
            className="flex items-center gap-2 px-3 py-1.5 bg-blue-600 hover:bg-blue-500 text-white text-xs rounded-lg transition-colors disabled:opacity-50"
          >
            {trabajando ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Link2 className="w-3.5 h-3.5" />}
            Generar enlace de seguimiento
          </button>
        </>
      ) : (
        <>
          <div className="flex items-center gap-2 mb-2">
            <input
              readOnly
              value={url}
              className="flex-1 px-2 py-1.5 bg-slate-900/60 border border-slate-700 rounded text-xs text-slate-300"
            />
            <button onClick={copiar} title="Copiar" className="p-1.5 text-slate-400 hover:text-white">
              {copiado ? <Check className="w-4 h-4 text-green-400" /> : <Copy className="w-4 h-4" />}
            </button>
          </div>

          <a
            href={`https://wa.me/?text=${encodeURIComponent(`Hola, puedes seguir el avance de tu pedido ${proyecto.id} aquí: ${url}`)}`}
            target="_blank"
            rel="noopener noreferrer"
            className="block text-center bg-[#25D366] text-white text-xs font-bold rounded-lg py-2 mb-3"
          >
            Compartir por WhatsApp
          </a>

          <div className="space-y-1.5 mb-3">
            {INTERRUPTORES.map(({ campo, etiqueta }) => (
              <label key={campo} className="flex items-center justify-between cursor-pointer">
                <span className="text-xs text-slate-400">{etiqueta}</span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={enlace[campo]}
                  onClick={() => llamar('PATCH', { [campo]: !enlace[campo] })}
                  disabled={trabajando}
                  className={cn('relative w-9 h-5 rounded-full transition-colors', enlace[campo] ? 'bg-blue-600' : 'bg-slate-700')}
                >
                  <span className={cn('absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-white transition-transform', enlace[campo] && 'translate-x-4')} />
                </button>
              </label>
            ))}
          </div>

          <p className="text-[11px] text-slate-500 flex items-center gap-1.5 mb-2">
            <Eye className="w-3.5 h-3.5" />
            {enlace.visitas > 0 && enlace.ultima_visita
              ? `Abierto ${enlace.visitas} ${enlace.visitas === 1 ? 'vez' : 'veces'} · última ${tiempoRelativo(enlace.ultima_visita)}`
              : 'El cliente aún no lo ha abierto'}
          </p>

          <div className="flex gap-2">
            <button
              onClick={() => llamar('POST')}
              disabled={trabajando}
              title="Genera un token nuevo; el enlace anterior deja de funcionar"
              className="flex items-center gap-1.5 px-2.5 py-1.5 bg-slate-800 border border-slate-700 hover:bg-slate-700 text-white text-xs rounded-lg disabled:opacity-50"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Regenerar
            </button>
            <button
              onClick={() => {
                if (window.confirm('¿Revocar el enlace? El cliente dejará de poder abrirlo.')) llamar('DELETE');
              }}
              disabled={trabajando}
              className="flex items-center gap-1.5 px-2.5 py-1.5 bg-slate-800 border border-slate-700 hover:bg-red-500/10 hover:text-red-400 text-white text-xs rounded-lg disabled:opacity-50"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Revocar
            </button>
          </div>
        </>
      )}
    </div>
  );
};
```

- [ ] **Step 2: Insertarlo en la pestaña Comercial**

En `components/proyectos/tabs/TabComercial.tsx`, importar el componente y renderizarlo justo después del bloque `{/* Documentos comerciales: OC y Especificaciones Técnicas */}`:

```tsx
      <TarjetaSeguimiento proyecto={proyecto} onUpdate={onUpdate} />
```

- [ ] **Step 3: Probar el ciclo completo a mano**

Como Comercial: generar el enlace, copiarlo, abrirlo en una ventana de incógnito (sin sesión) y comprobar que se ve el avance; apagar "Estado de pago" y recargar el portal para ver que las cifras desaparecen; revocar y comprobar que sale la página de enlace no disponible.

- [ ] **Step 4: Commit**

```bash
git add components/proyectos
git commit -m "feat: panel del enlace de seguimiento en la pestaña Comercial"
```

---

## Task 10: Prueba end to end

**Files:**
- Create: `scripts/e2e-portal-cliente.mjs`

- [ ] **Step 1: Escribir el E2E**

```js
// Portal de seguimiento del cliente: enlace, visibilidad, descargas y revocación.
import { db, getAuthCookie, BASE_URL } from './lib/test-helpers.mjs';
const BASE = BASE_URL;

let pass = 0, fail = 0;
const ok = (c, m) => { console.log((c ? 'OK  ' : 'XX  ') + m); c ? pass++ : fail++; };

async function main() {
  let pid = null;
  try {
    const cookie = await getAuthCookie('admin@bbti.com.pe', 'admin2024');

    const proy = await (await fetch(`${BASE}/api/proyectos`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', cookie },
      body: JSON.stringify({ cliente: 'PRUEBA PORTAL CLIENTE', monto: 10000, adelanto: 4000 }),
    })).json();
    pid = proy.id;

    // 1. Generar el enlace
    const gen = await fetch(`${BASE}/api/proyectos/${pid}/enlace`, { method: 'POST', headers: { cookie } });
    ok(gen.status === 201, 'Comercial genera el enlace');
    const enlace = await gen.json();
    ok(typeof enlace.token === 'string' && enlace.token.length >= 30, 'el token es largo y aleatorio');

    // 2. Abrir SIN sesión
    const portal = await fetch(`${BASE}/seguimiento/${enlace.token}`);
    const html = await portal.text();
    ok(portal.status === 200, 'el portal abre sin sesión');
    ok(html.includes('PRUEBA PORTAL CLIENTE'), 'muestra el cliente');
    ok(html.includes('Diseño y planos'), 'usa vocabulario de cliente, no "Ingeniería"');
    ok(!html.includes('RETRASADO'), 'nunca muestra RETRASADO');
    ok(portal.headers.get('x-robots-tag')?.includes('noindex') === true, 'responde con noindex');

    // 3. Pagos apagados por defecto → sin cifras
    ok(!html.includes('10,000'), 'con ver_pagos apagado no aparece el monto');

    // 4. Encender pagos → aparecen
    await fetch(`${BASE}/api/proyectos/${pid}/enlace`, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json', cookie },
      body: JSON.stringify({ ver_pagos: true }),
    });
    const conPagos = await (await fetch(`${BASE}/seguimiento/${enlace.token}`)).text();
    ok(conPagos.includes('10,000'), 'con ver_pagos encendido sí aparece el monto');

    // 5. Documento no publicado → 404
    const doc = await db.proyecto_documentos.create({
      data: { proyecto_id: pid, nombre: 'OC: privado.pdf', storage_path: `${pid}/inexistente.pdf`, publico: false },
    });
    const priv = await fetch(`${BASE}/api/publico/seguimiento/${enlace.token}/documento/${doc.id}`, { redirect: 'manual' });
    ok(priv.status === 404, 'documento no publicado → 404');

    // 6. Token inventado → 404
    const falso = await fetch(`${BASE}/seguimiento/token-que-no-existe`);
    ok(falso.status === 404, 'token inventado → 404');

    // 7. El contador de visitas subió
    const guardado = await db.proyecto_enlaces.findUnique({ where: { proyecto_id: pid } });
    ok(guardado.visitas >= 2, `el contador de visitas subió (${guardado.visitas})`);

    // 8. Revocar → 404
    await fetch(`${BASE}/api/proyectos/${pid}/enlace`, { method: 'DELETE', headers: { cookie } });
    const revocado = await fetch(`${BASE}/seguimiento/${enlace.token}`);
    ok(revocado.status === 404, 'enlace revocado → 404');

    // 9. Un rol sin permiso no puede generar enlaces
    const cookieProd = await getAuthCookie('produccion@bbti.com.pe', 'anat');
    const intruso = await fetch(`${BASE}/api/proyectos/${pid}/enlace`, { method: 'POST', headers: { cookie: cookieProd } });
    ok(intruso.status === 403, 'Producción no puede generar el enlace');
  } finally {
    if (pid) {
      await db.actividad_log.deleteMany({ where: { proyecto_id: pid } });
      await db.proyectos.delete({ where: { id: pid } }).catch(() => {});
    }
    await db.$disconnect();
  }

  console.log(`\n===== ${pass} OK / ${fail} fallos =====`);
  process.exit(fail ? 1 : 0);
}

main();
```

- [ ] **Step 2: Ejecutar**

Run: `node scripts/e2e-portal-cliente.mjs`
Expected: `===== 14 OK / 0 fallos =====`

- [ ] **Step 3: Verificación final completa**

Run: `npx tsc --noEmit && npm run lint && npx tsx scripts/test-seguimiento.ts && npm run build`
Expected: todo en verde, build sin errores.

- [ ] **Step 4: Commit**

```bash
git add scripts/e2e-portal-cliente.mjs
git commit -m "test: end to end del portal de seguimiento del cliente"
```

---

## Self-review del plan

**Cobertura del spec:** modelo de datos (T1), lista blanca (T2), consulta única (T3), API privada (T4), bypass del proxy + noindex + límite por IP (T5), pantalla del cliente con vocabulario propio y sin "retrasado" (T2 y T6), descarga verificada dos veces (T7), marcado de publicables (T8), panel de Comercial con visitas y WhatsApp (T9), pruebas unitarias y E2E (T2 y T10). Fotos: fuera de alcance por diseño (fase 2).

**Consistencia de nombres:** `armarSeguimientoPublico`, `getSeguimientoPublico`, `registrarVisita`, `nombreLimpio`, `excedeLimite`, `ipDesdeHeaders` se usan con la misma firma en todas las tareas.

**Riesgo conocido:** el E2E del paso 5 crea un documento cuyo archivo no existe en el almacenamiento; por eso solo se comprueba el 404 del caso no publicado, sin intentar la descarga real de uno publicado (`getR2SignedUrl` firma sin verificar existencia, pero la descarga real requeriría subir el archivo). Si se quiere cubrir también el camino feliz, súbase el archivo con el flujo de `subirDocumento` antes de marcarlo público.
