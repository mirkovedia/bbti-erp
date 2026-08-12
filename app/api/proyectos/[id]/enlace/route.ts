import { NextResponse } from 'next/server';
import { randomBytes } from 'node:crypto';
import { prisma } from '@/lib/db';
import { getSessionUser } from '@/lib/auth/session-user';
import { getRolePermissionsServer } from '@/lib/auth/permissions-server';
import { registrarActividad } from '@/lib/utils/actividad';
import type { Rol } from '@/types';

/** 192 bits de aleatoriedad: es lo único que protege el enlace sin contraseña. */
const nuevoToken = (): string => randomBytes(24).toString('base64url');

/** Solo Comercial y Admin deciden qué ve el cliente. */
const puedeGestionar = async (rol: Rol): Promise<boolean> => {
  const perms = await getRolePermissionsServer();
  return perms[rol]?.canEditComercial === true;
};

export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ error: 'No autenticado' }, { status: 401 });
    if (!(await puedeGestionar(user.rol as Rol))) {
      return NextResponse.json({ error: 'Sin permiso para gestionar el enlace' }, { status: 403 });
    }

    const proyecto = await prisma.proyectos.findUnique({ where: { id }, select: { cliente: true } });
    if (!proyecto) return NextResponse.json({ error: 'Proyecto no encontrado' }, { status: 404 });

    const token = nuevoToken();
    const enlace = await prisma.proyecto_enlaces.upsert({
      where: { proyecto_id: id },
      create: { proyecto_id: id, token, creado_por: user.nombre },
      // Regenerar: token nuevo, contador a cero y enlace reactivado.
      update: { token, activo: true, visitas: 0, ultima_visita: null, creado_por: user.nombre },
    });

    await registrarActividad({
      proyectoId: id,
      cliente: proyecto.cliente,
      usuario: user.nombre,
      rol: user.rol,
      accion: 'enlace_cliente',
      detalle: 'generó un enlace de seguimiento para el cliente',
    });

    return NextResponse.json(enlace, { status: 201 });
  } catch (err) {
    console.error('POST /api/proyectos/[id]/enlace error:', err);
    return NextResponse.json({ error: 'Error interno del servidor' }, { status: 500 });
  }
}

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ error: 'No autenticado' }, { status: 401 });
    if (!(await puedeGestionar(user.rol as Rol))) {
      return NextResponse.json({ error: 'Sin permiso para gestionar el enlace' }, { status: 403 });
    }

    const body: unknown = await request.json();
    const campos = ['activo', 'ver_pagos', 'ver_documentos', 'ver_fotos', 'ver_contacto'] as const;
    const data: Record<string, boolean> = {};
    for (const campo of campos) {
      const valor = (body as Record<string, unknown>)?.[campo];
      if (typeof valor === 'boolean') data[campo] = valor;
    }
    if (Object.keys(data).length === 0) {
      return NextResponse.json({ error: 'Nada que actualizar' }, { status: 400 });
    }

    try {
      const enlace = await prisma.proyecto_enlaces.update({ where: { proyecto_id: id }, data });
      return NextResponse.json(enlace);
    } catch (e: unknown) {
      if (typeof e === 'object' && e !== null && 'code' in e && (e as { code: string }).code === 'P2025') {
        return NextResponse.json({ error: 'Este proyecto no tiene enlace' }, { status: 404 });
      }
      throw e;
    }
  } catch (err) {
    console.error('PATCH /api/proyectos/[id]/enlace error:', err);
    return NextResponse.json({ error: 'Error interno del servidor' }, { status: 500 });
  }
}

export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ error: 'No autenticado' }, { status: 401 });
    if (!(await puedeGestionar(user.rol as Rol))) {
      return NextResponse.json({ error: 'Sin permiso para gestionar el enlace' }, { status: 403 });
    }

    try {
      await prisma.proyecto_enlaces.delete({ where: { proyecto_id: id } });
    } catch (e: unknown) {
      if (typeof e === 'object' && e !== null && 'code' in e && (e as { code: string }).code === 'P2025') {
        return NextResponse.json({ error: 'Este proyecto no tiene enlace' }, { status: 404 });
      }
      throw e;
    }

    await registrarActividad({
      proyectoId: id,
      usuario: user.nombre,
      rol: user.rol,
      accion: 'enlace_cliente',
      detalle: 'revocó el enlace de seguimiento del cliente',
    });

    return NextResponse.json({ success: true });
  } catch (err) {
    console.error('DELETE /api/proyectos/[id]/enlace error:', err);
    return NextResponse.json({ error: 'Error interno del servidor' }, { status: 500 });
  }
}
