import { prisma } from '@/lib/db';
import { armarSeguimientoPublico } from '@/lib/utils/seguimiento';
import type { SeguimientoPublico } from '@/types';

/**
 * Único punto de acceso a los datos del enlace público. Devuelve null en
 * todos los casos de "no disponible" (token inexistente, enlace revocado,
 * proyecto en papelera) para que la página responda siempre igual y no se
 * pueda distinguir "nunca existió" de "fue revocado".
 */
export const getSeguimientoPublico = async (token: string): Promise<SeguimientoPublico | null> => {
  const enlace = await prisma.proyecto_enlaces.findUnique({
    where: { token },
    include: {
      proyecto: {
        include: {
          comercial: { select: { fecha_entrega: true, adelanto: true } },
          confirmaciones: { select: { etapa: true, confirmada_at: true } },
          etapas: { select: { nombre: true, estado: true, completado_at: true } },
          pagos: { select: { monto: true } },
          documentos: {
            where: { publico: true },
            select: { id: true, nombre: true },
            orderBy: { created_at: 'desc' },
          },
        },
      },
    },
  });

  if (!enlace || !enlace.activo) return null;
  const p = enlace.proyecto;
  if (!p || p.activo === false) return null;

  const config = await prisma.company_config.findFirst({ select: { telefono: true } });

  return armarSeguimientoPublico(
    {
      orden: p.id,
      cliente: p.cliente,
      fechaEntrega: p.comercial?.fecha_entrega ?? null,
      confirmaciones: p.confirmaciones.map((c) => ({
        etapa: c.etapa,
        confirmada_at: c.confirmada_at.toISOString(),
      })),
      subEtapas: p.etapas.map((e) => ({
        nombre: e.nombre,
        estado: e.estado,
        completado_at: e.completado_at ? e.completado_at.toISOString() : null,
      })),
      monto: p.monto,
      adelanto: p.comercial?.adelanto ?? 0,
      pagos: p.pagos,
      documentosPublicos: p.documentos,
      responsable: p.usuario_nombre,
      telefonoEmpresa: config?.telefono ?? null,
      hoy: new Date().toISOString().split('T')[0],
    },
    {
      verPagos: enlace.ver_pagos,
      verDocumentos: enlace.ver_documentos,
      verContacto: enlace.ver_contacto,
    }
  );
};

/** Suma una visita. Nunca lanza: un fallo aquí no debe romper la página. */
export const registrarVisita = async (token: string): Promise<void> => {
  try {
    await prisma.proyecto_enlaces.update({
      where: { token },
      data: { visitas: { increment: 1 }, ultima_visita: new Date() },
    });
  } catch (err) {
    console.error('No se pudo registrar la visita del enlace:', err);
  }
};
