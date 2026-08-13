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
