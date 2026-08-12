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

  // El total nunca se expone negativo (un monto mal cargado no debe llegar así al
  // cliente) y lo pagado nunca supera el total aunque adelanto + pagos lo excedan:
  // mismo criterio de acotado que ya se aplicaba al saldo.
  const total = Math.max(0, Math.round(d.monto * 100) / 100);
  const pagadoBruto = d.adelanto + d.pagos.reduce((s, p) => s + (p.monto ?? 0), 0);
  const pagado = Math.max(0, Math.min(total, Math.round(pagadoBruto * 100) / 100));

  return {
    orden: d.orden,
    cliente: d.cliente,
    estado: estadoPublico(confirmadas),
    entrega: textoEntrega(d.fechaEntrega, d.hoy, entregado),
    etapas: construirEtapas(d.confirmaciones),
    ultimaNovedad: ultimaNovedad(d.confirmaciones, d.subEtapas),
    pagos: o.verPagos
      ? {
          total,
          pagado,
          saldo: Math.max(0, Math.round((total - pagado) * 100) / 100),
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
