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
