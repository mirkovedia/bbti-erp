-- AlterTable
ALTER TABLE "proyecto_documentos" ADD COLUMN     "publico" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "proyecto_enlaces" (
    "proyecto_id" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "ver_pagos" BOOLEAN NOT NULL DEFAULT false,
    "ver_documentos" BOOLEAN NOT NULL DEFAULT true,
    "ver_fotos" BOOLEAN NOT NULL DEFAULT true,
    "ver_contacto" BOOLEAN NOT NULL DEFAULT true,
    "creado_por" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "visitas" INTEGER NOT NULL DEFAULT 0,
    "ultima_visita" TIMESTAMPTZ(6),

    CONSTRAINT "proyecto_enlaces_pkey" PRIMARY KEY ("proyecto_id")
);

-- CreateIndex
CREATE UNIQUE INDEX "proyecto_enlaces_token_key" ON "proyecto_enlaces"("token");

-- AddForeignKey
ALTER TABLE "proyecto_enlaces" ADD CONSTRAINT "proyecto_enlaces_proyecto_id_fkey" FOREIGN KEY ("proyecto_id") REFERENCES "proyectos"("id") ON DELETE CASCADE ON UPDATE CASCADE;
