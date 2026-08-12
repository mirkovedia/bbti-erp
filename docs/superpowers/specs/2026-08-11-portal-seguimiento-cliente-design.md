# Portal de seguimiento para el cliente final — diseño

**Fecha:** 2026-08-11
**Estado:** aprobado, pendiente de plan de implementación

## Objetivo

Que el cliente que compró un tablero pueda ver el avance de su pedido desde un
enlace que recibe por WhatsApp, sin cuenta ni contraseña. Es un diferenciador
comercial: hoy el cliente llama por teléfono para preguntar "¿cómo va lo mío?"
y nadie en el rubro le responde con una pantalla.

## Decisiones tomadas

| Decisión | Elegido | Motivo |
|---|---|---|
| Acceso | Enlace único con token secreto | Cero fricción para el cliente; nada de gestionar cuentas. Revocable. |
| Contenido | Avance, fecha, contacto, pagos, documentos (y fotos en fase 2) | El cliente quiere saber *en qué va* y *cuándo llega*. |
| Visibilidad | Interruptores por proyecto | Un cliente delicado puede ver solo el avance; las cifras no viajan por defecto. |
| Alcance | Dos fases | La fase 1 es entregable sola; las fotos son la mitad del trabajo. |
| Estructura | Línea de tiempo vertical + aviso de última novedad | Responde las dos preguntas del cliente sin que tenga que tocar nada. |

## Alcance

**Fase 1 (este spec):** enlace, portal con línea de tiempo, última novedad,
fecha estimada, pagos, documentos publicados y contacto por WhatsApp.

**Fase 2 (spec aparte):** fotos del tablero en producción subidas desde el
celular. No se implementa ahora, pero el interruptor `ver_fotos` y el campo
`publico` de documentos ya quedan creados para no volver a migrar.

## Modelo de datos

Migración nueva. Dos cambios:

```prisma
model proyecto_enlaces {
  proyecto_id    String    @id
  token          String    @unique
  activo         Boolean   @default(true)
  ver_pagos      Boolean   @default(false)  // apagado por prudencia
  ver_documentos Boolean   @default(true)
  ver_fotos      Boolean   @default(true)   // sin efecto hasta la fase 2
  ver_contacto   Boolean   @default(true)
  creado_por     String?
  created_at     DateTime  @default(now()) @db.Timestamptz(6)
  visitas        Int       @default(0)
  ultima_visita  DateTime? @db.Timestamptz(6)
  proyecto       proyectos @relation(fields: [proyecto_id], references: [id], onDelete: Cascade)
}
```

Y en `proyecto_documentos`, un campo `publico Boolean @default(false)`.

Un enlace por proyecto (`proyecto_id` es la clave primaria). Regenerar emite un
token nuevo sobre la misma fila: el anterior deja de existir y quien lo tenga
guardado recibe un 404.

**Token:** `randomBytes(24).toString('base64url')` de `node:crypto` — 192 bits.
No se deriva del ID del proyecto ni de nada adivinable; es lo único que sostiene
la seguridad del modelo sin contraseña.

**Contador de visitas:** cada carga válida incrementa `visitas` y actualiza
`ultima_visita`. Le da a Comercial un dato que hoy no tiene: *el cliente ya lo
vio*.

## Armado de la respuesta

Una única función, `lib/publico/seguimiento.ts` → `getSeguimientoPublico(token)`,
es la responsable de decidir qué sale al mundo. Devuelve `null` si el token no
existe, el enlace está inactivo o el proyecto está en la papelera (`activo:
false`).

Construye un objeto **campo por campo**. No parte del proyecto quitándole cosas:
parte de un objeto vacío y añade solo lo permitido. Es la diferencia entre una
lista blanca y una negra — si mañana alguien agrega una columna `margen` a
`proyectos`, con lista negra se publicaría sola.

```
{
  orden, cliente,
  estado: <texto de cliente>,
  entregaEstimada,
  etapas: [{ nombre, estado: completada|en_curso|pendiente, fecha }],
  ultimaNovedad: { texto, fecha } | null,
  pagos:      { total, pagado, saldo } | null,   // solo si ver_pagos
  documentos: [{ id, nombre }]         | [],     // solo si ver_documentos y publico
  contacto:   { nombre, whatsapp }     | null,   // solo si ver_contacto
}
```

Nunca salen: IDs internos de documentos ajenos, `storage_path`, montos si el
interruptor está apagado, nombres del personal de planta, estado "RETRASADO",
observaciones internas ni comentarios.

**La página es un Server Component** que llama a esa función directamente. No
hay endpoint público de lectura: menos superficie expuesta y un solo lugar donde
se decide qué se publica. (Esto acota lo que conversamos: en vez de dos
endpoints públicos, queda uno solo, el de descarga.)

## Rutas y API

**Pública (sin sesión):**

- `app/(publico)/seguimiento/[token]/page.tsx` — la página, con su propio layout
  sin barra lateral.
- `GET /api/publico/seguimiento/[token]/documento/[docId]` — valida que el
  documento pertenezca al proyecto de ese token **y** tenga `publico: true`, y
  recién entonces firma la URL de R2 con `getR2SignedUrl`. Cualquier otro caso:
  404.

Ambas cuelgan de prefijos propios (`/seguimiento`, `/api/publico`) para que el
bypass en `proxy.ts` sea una frontera única y explícita, con el mismo patrón de
límite exacto que ya usan `/api/cron` y `/api/health`.

**Privada (con sesión, gate `canEditComercial` o Admin, revalidado en servidor):**

- `POST /api/proyectos/[id]/enlace` — genera o regenera el token.
- `PATCH /api/proyectos/[id]/enlace` — cambia interruptores o activa/desactiva.
- `DELETE /api/proyectos/[id]/enlace` — revoca.
- `PATCH /api/documentos/[id]` — marca un documento como público o privado.

El estado del enlace no tiene endpoint de lectura propio: viaja dentro del
`GET /api/proyectos/[id]`, que ya devuelve el proyecto completo.

Generar, regenerar y revocar quedan registrados en `actividad_log`.

## Seguridad

1. **Lista blanca de campos** en el armado de la respuesta (arriba).
2. **Descarga verificada dos veces**: el documento debe ser de ese proyecto y
   estar marcado público. No se reutiliza `/api/documentos/download-url`, que
   exige sesión y no filtra por proyecto.
3. **`noindex`**: metadatos `robots: { index: false, follow: false }` en la
   página y cabecera `X-Robots-Tag: noindex` en la ruta pública, para que un
   enlace reenviado no acabe en Google.
4. **Límite por IP** en la página y en la descarga (60 peticiones por minuto),
   con el mismo enfoque en memoria de `lib/auth/rate-limit.ts`. La clave es el
   primer valor de `X-Forwarded-For`, fiable solo detrás de Traefik.
5. **Respuesta uniforme**: token inexistente, revocado o de proyecto en papelera
   devuelven exactamente la misma página de "enlace no disponible". No se
   distingue "nunca existió" de "fue revocado".
6. Las cabeceras de seguridad del proxy (CSP, HSTS, frame-ancestors) siguen
   aplicando a la ruta pública sin cambios.

## Pantalla del cliente

Formato móvil primero: llega por WhatsApp, se abre en el celular. Tema **claro**
(el ERP interno es oscuro, pero el claro se lee mejor a plena luz y transmite
formalidad), con petróleo `#255468` y ámbar `#ec9d2e` de la marca.

De arriba abajo:

1. **Cabecera** con el logo bbti y "Seguimiento de pedido".
2. **Tarjeta de estado**: número de orden, cliente, estado en grande y fecha
   estimada de entrega.
3. **Última novedad**, destacada: "Se completó el área de pintura · hace 2
   horas". Sale del evento más reciente entre las confirmaciones de etapa
   (`proyecto_confirmaciones.confirmada_at`) y las sub-etapas de producción
   completadas (`proyecto_etapas.completado_at`). Sin nombre del operario.
4. **Línea de tiempo** de cinco etapas, cada una con su fecha real de firma.
5. **Documentos** publicados, con su botón de descarga (si el interruptor está
   encendido y hay alguno).
6. **Estado de pago**: total, pagado y saldo (si el interruptor está encendido).
7. **Contacto**: nombre del ejecutivo responsable y botón verde de WhatsApp.

### Vocabulario de cliente

Las etapas internas se traducen; el motor de firmas no cambia:

| Interno | En el portal |
|---|---|
| ingenieria | Diseño y planos |
| logistica | Compra de materiales |
| produccion | Fabricación |
| pruebas | Control de calidad |
| completado | Listo para entrega |

El estado sigue la misma lógica: sin firmas "En diseño", y luego "Comprando
materiales", "En fabricación", "En control de calidad", "Listo para entrega" y
"Entregado".

**El portal nunca muestra "RETRASADO".** Es una etiqueta de gestión interna y en
la cara del cliente sería contraproducente. Si la fecha estimada ya pasó y el
pedido no está entregado, en lugar de la fecha se muestra: *"En proceso — tu
ejecutivo te contactará con la fecha actualizada"*. Honesto, sin alarmar.

## Pantalla de Comercial

En la pestaña Comercial del proyecto, una tarjeta **"Seguimiento del cliente"**:

- Sin enlace: un botón "Generar enlace de seguimiento".
- Con enlace: la URL en un campo de solo lectura con botones **Copiar** y
  **Compartir por WhatsApp** (abre `wa.me` con el mensaje ya escrito), los cuatro
  interruptores, el indicador de visitas ("Abierto 3 veces · última hace 2 h" o
  "Aún no lo ha abierto") y las acciones **Regenerar** y **Desactivar**.

Para publicar documentos, un icono de ojo junto a cada archivo en las pestañas
Comercial e Ingeniería, visible solo para Comercial y Admin. Un único
responsable de lo que ve el cliente evita el "yo pensé que el otro lo revisaba".

El teléfono del botón de WhatsApp sale de `company_config.telefono`. Si está
vacío, el botón no se muestra (no se inventa un número).

## Manejo de errores

| Caso | Respuesta |
|---|---|
| Token inexistente, revocado o proyecto en papelera | Página "Este enlace ya no está disponible", 404 |
| Documento inexistente, de otro proyecto o no público | 404 |
| Exceso de peticiones por IP | 429 |
| `company_config.telefono` vacío | Se omite el botón de WhatsApp |
| Proyecto sin fecha de entrega | Se omite la línea de fecha estimada |
| Proyecto sin ninguna etapa firmada | Línea de tiempo con las cinco pendientes y estado "En diseño" |

## Pruebas

**Unitarias** (`scripts/test-seguimiento-publico.ts`, funciones puras):

- Traducción de etapas y estado a vocabulario de cliente.
- Elección de la "última novedad" entre confirmaciones y sub-etapas.
- Armado del objeto público: con cada interruptor apagado, el campo
  correspondiente **no existe** en el resultado (no basta con que venga vacío).
- Fecha vencida sin entrega → mensaje de fecha actualizada, nunca "retrasado".

**End to end** (`scripts/e2e-portal-cliente.mjs`, Playwright + fetch):

- Comercial genera el enlace; se abre **sin sesión** y muestra el avance.
- Con `ver_pagos` apagado, ninguna cifra aparece en el HTML.
- Documento no marcado público → 404 en la descarga.
- Documento de otro proyecto con token válido → 404.
- Revocar → 404. Regenerar → el token viejo deja de servir.
- La respuesta incluye `noindex`.
- El contador de visitas sube al abrir.

## Fuera de alcance

- **Fotos de producción** (fase 2). Nota para entonces: la CSP del proxy tiene
  `img-src 'self' data: blob:` y habrá que añadir el host de R2 para mostrarlas.
- Envío automático de WhatsApp (requeriría la API de Meta, de pago).
- Historial de varios proyectos por cliente en un mismo enlace.
- Que el cliente comente o apruebe planos desde el portal.
