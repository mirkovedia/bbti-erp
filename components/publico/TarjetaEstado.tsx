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
