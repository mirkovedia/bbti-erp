'use client';

import { useState } from 'react';
import { KeyRound, LogOut, Menu, ChevronDown, Mail } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useAppStore } from '@/store/appStore';
import { NotificacionesBell } from '@/components/layout/NotificacionesBell';
import { CambiarPasswordModal } from '@/components/layout/CambiarPasswordModal';
import { RoleBadge } from '@/components/shared/RoleBadge';
import { cn } from '@/lib/utils';

// Iniciales para el avatar: primeras letras de los dos primeros nombres.
const iniciales = (nombre: string): string => {
  const letras = nombre
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0])
    .join('')
    .toUpperCase();
  return letras || '?';
};

export const Topbar = () => {
  const router = useRouter();
  const { user, setUser, sidebarCollapsed, mobileSidebarOpen, setMobileSidebarOpen } = useAppStore();
  const [showPassword, setShowPassword] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  const handleLogout = async () => {
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
    } catch (err) {
      // Aunque falle la red, el logout local procede (cookie expira sola)
      console.error('Error al cerrar sesión:', err);
    }
    setUser(null);
    router.push('/login');
  };

  return (
    <header
      className={cn(
        'fixed top-0 right-0 h-[62px] bg-[var(--navy2)] border-b border-slate-800 flex items-center justify-between px-4 md:px-6 z-30 transition-all duration-300 left-0',
        sidebarCollapsed ? 'md:left-[68px]' : 'md:left-[248px]'
      )}
    >
      <div className="flex items-center gap-3">
        <button
          onClick={() => setMobileSidebarOpen(!mobileSidebarOpen)}
          className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 focus:outline-none md:hidden shrink-0"
          title="Abrir menú"
        >
          <Menu className="w-5 h-5" />
        </button>
        <h2 className="text-xs sm:text-sm font-medium text-slate-400 truncate max-w-[160px] sm:max-w-none">
          Sistema de Gestión de Proyectos
        </h2>
      </div>

      <div className="flex items-center gap-2 sm:gap-4">
        {/* Notifications bell */}
        <NotificacionesBell />

        {/* Menú de perfil: al abrirlo muestra nombre completo, rol y correo.
            El botón solo lleva avatar + nombre corto para no romper la barra. */}
        {user && (
          <div className="relative">
            <button
              onClick={() => setMenuOpen((o) => !o)}
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              title="Mi perfil"
              className={cn(
                'flex items-center gap-2 p-1 sm:pr-2 rounded-lg border border-transparent hover:bg-slate-800 transition-colors',
                menuOpen && 'bg-slate-800 border-slate-700'
              )}
            >
              <span className="w-8 h-8 shrink-0 rounded-full bg-[var(--brand-amber)] flex items-center justify-center text-xs font-bold text-[#1a1206]">
                {iniciales(user.nombre)}
              </span>
              <span className="hidden sm:block text-sm font-medium text-white truncate max-w-[120px] text-left">
                {user.nombre}
              </span>
              <ChevronDown
                className={cn(
                  'hidden sm:block w-4 h-4 text-slate-400 transition-transform',
                  menuOpen && 'rotate-180'
                )}
              />
            </button>

            {menuOpen && (
              <>
                {/* backdrop para cerrar al hacer click afuera (mismo patrón que la campanita) */}
                <div className="fixed inset-0 z-40" onClick={() => setMenuOpen(false)} />
                <div
                  role="menu"
                  className="absolute right-0 mt-2 w-72 bg-[var(--navy2)] border border-slate-800 rounded-xl shadow-xl z-50 overflow-hidden"
                >
                  {/* Identidad: nombre completo (sin truncar), rol y correo */}
                  <div className="flex items-start gap-3 px-4 py-4 border-b border-slate-800">
                    <span className="w-10 h-10 shrink-0 rounded-full bg-[var(--brand-amber)] flex items-center justify-center text-sm font-bold text-[#1a1206]">
                      {iniciales(user.nombre)}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-white break-words leading-snug">
                        {user.nombre}
                      </p>
                      <div className="mt-1.5">
                        <RoleBadge rol={user.rol} />
                      </div>
                      <p className="mt-2 text-xs text-slate-400 flex items-start gap-1.5">
                        <Mail className="w-3.5 h-3.5 mt-px shrink-0" />
                        <span className="break-all">{user.email}</span>
                      </p>
                      {/* El área solo se muestra si aporta algo distinto del rol */}
                      {user.area && user.area !== user.rol && (
                        <p className="mt-1 text-xs text-slate-500">Área: {user.area}</p>
                      )}
                    </div>
                  </div>

                  {/* Acciones de la cuenta */}
                  <button
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false);
                      setShowPassword(true);
                    }}
                    className="w-full flex items-center gap-3 px-4 py-2.5 text-sm text-slate-300 hover:bg-slate-800 hover:text-white transition-colors"
                  >
                    <KeyRound className="w-4 h-4 text-slate-400" />
                    Cambiar mi contraseña
                  </button>
                  <button
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false);
                      handleLogout();
                    }}
                    className="w-full flex items-center gap-3 px-4 py-2.5 text-sm text-slate-300 hover:bg-red-500/10 hover:text-red-400 transition-colors"
                  >
                    <LogOut className="w-4 h-4 text-slate-400" />
                    Cerrar sesión
                  </button>
                </div>
              </>
            )}
          </div>
        )}
      </div>

      <CambiarPasswordModal open={showPassword} onClose={() => setShowPassword(false)} />
    </header>
  );
};
