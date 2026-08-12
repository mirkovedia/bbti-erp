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
eq(
  construirEtapas([
    { etapa: 'ingenieria', confirmada_at: '2026-07-01T00:00:00.000Z' },
    { etapa: 'logistica', confirmada_at: '2026-07-05T00:00:00.000Z' },
    { etapa: 'produccion', confirmada_at: '2026-07-10T00:00:00.000Z' },
    { etapa: 'pruebas', confirmada_at: '2026-07-15T00:00:00.000Z' },
    { etapa: 'completado', confirmada_at: '2026-07-20T00:00:00.000Z' },
  ]).map((e) => e.estado),
  ['completada', 'completada', 'completada', 'completada', 'completada'],
  'todas las etapas firmadas: ninguna queda en curso'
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

// pagos: casos límite que no debían llegar tal cual al cliente
const pagoExcedido = armarSeguimientoPublico(
  { ...datos, monto: 1000, adelanto: 800, pagos: [{ monto: 700 }] },
  { verPagos: true, verDocumentos: false, verContacto: false }
);
eq(pagoExcedido.pagos, { total: 1000, pagado: 1000, saldo: 0 }, 'lo pagado nunca supera el total aunque adelanto + pagos lo excedan');

const montoNegativo = armarSeguimientoPublico(
  { ...datos, monto: -500, adelanto: 0, pagos: [] },
  { verPagos: true, verDocumentos: false, verContacto: false }
);
eq(montoNegativo.pagos, { total: 0, pagado: 0, saldo: 0 }, 'un monto negativo nunca se expone tal cual');

console.log(`\n===== ${pass} OK / ${fail} fallos =====`);
process.exit(fail ? 1 : 0);
