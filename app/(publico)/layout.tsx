// Layout del portal del cliente: tema CLARO y sin barra lateral. El <html>
// raíz lleva class="dark", por eso aquí no se usan variantes dark: sino
// clases claras explícitas.
export default function PublicoLayout({ children }: { children: React.ReactNode }) {
  return <div className="min-h-screen bg-[#f6f7f9]">{children}</div>;
}
