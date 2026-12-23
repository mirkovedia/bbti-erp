import type { EstadoProyecto } from '@/types';

export type TipoVencimiento = 'retrasado' | 'por_vencer';

/** Días enteros entre dos fechas YYYY-MM-DD, calculado como (b - a). */
export const diasDeDiferencia = (a: string, b: string): number => {
  const ms = Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`);
  return Math.round(ms / 86_400_000);
};

/**
 * Clasifica el vencimiento de un proyecto respecto a hoy.
 * - COMPLETADO o sin fecha → null (nunca alerta).
 * - fecha < hoy → 'retrasado'.
 * - hoy <= fecha <= hoy + diasAlerta → 'por_vencer'.
 * - resto → null.
 */
export const clasificarVencimiento = (
  fechaEntrega: string | null | undefined,
  hoy: string,
  diasAlerta: number,
  estado: EstadoProyecto
): TipoVencimiento | null => {
  if (estado === 'COMPLETADO' || !fechaEntrega) return null;
  const diff = diasDeDiferencia(hoy, fechaEntrega); // fechaEntrega - hoy
  if (diff < 0) return 'retrasado';
  if (diff <= diasAlerta) return 'por_vencer';
  return null;
};

/** Texto legible del aviso de vencimiento. */
export const mensajeVencimiento = (
  tipo: TipoVencimiento,
  proyectoId: string,
  cliente: string,
  dias: number,
  etapaLabel: string
): string =>
  tipo === 'retrasado'
    ? `${proyectoId} (${cliente}) está retrasado ${dias} día(s). Está en ${etapaLabel}.`
    : `${proyectoId} (${cliente}) vence en ${dias} día(s). Está en ${etapaLabel}.`;

/** Aviso de una orden en el calendario. Una completada ya no vence ni cuenta días. */
export const avisoEntrega = (estado: string, dias: number): { vencido: boolean; texto: string } => {
  if (estado === 'COMPLETADO') return { vencido: false, texto: 'Completado' };
  if (dias === 0) return { vencido: false, texto: 'Entrega hoy' };
  return dias < 0
    ? { vencido: true, texto: `Retrasado ${Math.abs(dias)} días` }
    : { vencido: false, texto: `Faltan ${dias} días` };
};
