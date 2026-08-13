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
