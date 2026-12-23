// Tests unitarios del dinero cobrado que muestran Inicio y Reportes.
import { finanzasResumen } from '../lib/utils/reportes';
import type { Proyecto } from '../types';

let pass = 0, fail = 0;
const eq = (got: unknown, exp: unknown, msg: string) => {
  const isEqual = JSON.stringify(got) === JSON.stringify(exp);
  console.log((isEqual ? '✅ ' : `❌ (got ${JSON.stringify(got)}) `) + msg);
  if (isEqual) pass++;
  else fail++;
};

// Con la forma que devuelve GET /api/proyectos
const orden = (monto: number, adelanto: number, pagos: number[]) =>
  ({ monto, comercial: { adelanto }, finanzas: { pagos: pagos.map((m) => ({ monto: m })) } }) as unknown as Proyecto;

const resumen = finanzasResumen([orden(10000, 4000, [1000, 500]), orden(5000, 0, [])]);
eq(resumen.cobrado, 5500, 'cobrado = adelanto comercial + pagos');
eq(resumen.pendiente, 9500, 'pendiente = monto - cobrado');
eq(finanzasResumen([orden(1000, 400, [])]).cobrado, 400, 'orden sin pagos → cuenta el adelanto');

// El adelanto de `finanzas` queda congelado al crear la orden: no se usa
const editada = { monto: 1000, comercial: { adelanto: 300 }, finanzas: { adelanto: 100, pagos: [] } } as unknown as Proyecto;
eq(finanzasResumen([editada]).cobrado, 300, 'adelanto editado después → vale el comercial');

console.log(`\n===== ${pass} OK / ${fail} fallos =====`);
process.exit(fail ? 1 : 0);
