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
