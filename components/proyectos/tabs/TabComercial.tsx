'use client';

import { useState, useRef } from 'react';
import { Calendar, DollarSign, FileText, MessageSquare, Save, FileSpreadsheet, Upload, X, Loader2, Paperclip, Download } from 'lucide-react';
import * as XLSX from 'xlsx';
import type { WorkBook } from 'xlsx';
import { Proyecto, Documento } from '@/types';
import { useAppStore } from '@/store/appStore';
import { can } from '@/lib/auth/permissions';
import { DOC_PREFIX } from '@/lib/constants';
import { subirDocumento } from '@/lib/utils/upload-documento';
import { nextSyncToken, applyIfFresh } from '@/lib/utils/proyecto-sync';
import { cn } from '@/lib/utils';
import { fm, fechaHora } from '@/lib/utils/format';
import { parseMetradoSheet, listSheetsWithMateriales, suggestSheet, type MaterialParsed, type SheetOption } from '@/lib/utils/parse-metrado';

const COMPROBANTE_PREFIX = DOC_PREFIX.comprobante;

// Días de plazo a partir de dos fechas (fecha de entrega menos fecha base). Nunca negativo.
const calcDias = (fecha: string, base: string): number => {
  if (!fecha || !base) return 0;
  const d = Math.ceil((new Date(fecha).getTime() - new Date(base).getTime()) / 86400000);
  return d > 0 ? d : 0;
};

interface Props {
  proyecto: Proyecto;
  onUpdate: (p: Proyecto) => void;
}

// Versiones anteriores de un adjunto. Reemplazar una OC/especificación no borra
// la previa: sigue guardada, así que se lista para que cualquier área pueda
// descargarla (antes solo se veía la vigente y las otras eran inalcanzables).
const VersionesPrevias = ({
  docs,
  prefix,
  onDownload,
}: {
  docs: Documento[];
  prefix: string;
  onDownload: (storage_path: string | null | undefined) => void;
}) => {
  if (docs.length === 0) return null;
  return (
    <div className="mt-2 pt-2 border-t border-slate-700/60">
      <p className="text-[11px] text-slate-500 mb-1">Versiones anteriores ({docs.length})</p>
      <div className="space-y-1">
        {docs.map((d) => (
          <div key={d.id} className="flex items-center gap-2">
            <FileText className="w-3.5 h-3.5 text-slate-500 shrink-0" />
            <span className="flex-1 text-[11px] text-slate-400 truncate">
              {(d.nombre || '').replace(prefix, '')}
            </span>
            {d.created_at && (
              <span className="text-[10px] text-slate-500 shrink-0">{fechaHora(d.created_at)}</span>
            )}
            <button
              onClick={() => onDownload(d.storage_path)}
              title="Descargar"
              className="p-0.5 text-slate-400 hover:text-white shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
};

export const TabComercial = ({ proyecto, onUpdate }: Props) => {
  const { user, moneda } = useAppStore();
  const canEdit = can(user, 'canEditComercial');
  const comercial = proyecto.comercial;

  const [fechaEntrega, setFechaEntrega] = useState(comercial?.fecha_entrega || '');
  const [diasPlazo, setDiasPlazo] = useState(comercial?.dias_plazo || 0);
  const [adelanto, setAdelanto] = useState(comercial?.adelanto || 0);
  const [metrado, setMetrado] = useState(comercial?.metrado || '');
  const [saving, setSaving] = useState(false);
  const [nuevoComentario, setNuevoComentario] = useState('');
  const [enviando, setEnviando] = useState(false);

  // ---- Comprobante del adelanto (toggle + subida) ----
  // Se listan TODAS las versiones: los documentos llegan ordenados por fecha
  // descendente, así que la primera es la vigente y el resto son anteriores.
  // Antes se usaba .find() y las versiones previas quedaban inaccesibles
  // (seguían guardadas, pero sin forma de descargarlas desde la interfaz).
  const comprobantes = (proyecto.documentos || []).filter((d) => (d.nombre || '').startsWith(COMPROBANTE_PREFIX));
  const [comprobante, ...comprobantesPrevios] = comprobantes;
  const [mostrarComprobante, setMostrarComprobante] = useState(!!comprobante);
  const comprobanteInputRef = useRef<HTMLInputElement>(null);
  const [subiendoComp, setSubiendoComp] = useState(false);
  const [compError, setCompError] = useState('');

  // Muestra el comprobante automáticamente si aparece o cambia (ajuste en render)
  const compKey = `${proyecto.id}:${comprobante?.id ?? ''}`;
  const [prevCompKey, setPrevCompKey] = useState(compKey);
  if (compKey !== prevCompKey) {
    setPrevCompKey(compKey);
    setMostrarComprobante(!!comprobante);
  }

  // ---- Importar metrado (Excel) ----
  // El metrado es una tarea de Comercial; al importarlo se cargan los materiales de Logística.
  const canImport = canEdit;
  const metradoInputRef = useRef<HTMLInputElement>(null);
  const [workbook, setWorkbook] = useState<WorkBook | null>(null);
  const [sheetOptions, setSheetOptions] = useState<SheetOption[]>([]);
  const [selectedSheet, setSelectedSheet] = useState('');
  const [parsed, setParsed] = useState<MaterialParsed[] | null>(null);
  const [parseWarnings, setParseWarnings] = useState<string[]>([]);
  const [metradoFile, setMetradoFile] = useState('');
  const [importing, setImporting] = useState(false);
  const [importMsg, setImportMsg] = useState('');

  const parseSheet = (wb: WorkBook, sheet: string) => {
    const { materiales, warnings } = parseMetradoSheet(wb, sheet);
    setParsed(materiales);
    setParseWarnings(warnings);
    setSelectedSheet(sheet);
  };

  const handleMetradoFile = async (file: File) => {
    setImportMsg('');
    try {
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, { type: 'array' });
      const sheets = listSheetsWithMateriales(wb);
      setWorkbook(wb);
      setSheetOptions(sheets);
      setMetradoFile(file.name);
      if (sheets.length === 0) {
        setParsed([]);
        setParseWarnings(['No se encontró ninguna hoja con tabla de materiales.']);
        setSelectedSheet('');
      } else {
        parseSheet(wb, suggestSheet(sheets) ?? sheets[0].name);
      }
    } catch {
      setParsed([]);
      setParseWarnings(['No se pudo leer el archivo. ¿Es un Excel válido?']);
      setSheetOptions([]);
      setMetradoFile(file.name);
    } finally {
      if (metradoInputRef.current) metradoInputRef.current.value = '';
    }
  };

  const closeImport = () => {
    setParsed(null);
    setWorkbook(null);
    setSheetOptions([]);
    setSelectedSheet('');
  };

  const handleConfirmImport = async () => {
    if (!parsed?.length) return;
    setImporting(true);
    setImportMsg('');
    try {
      const token = nextSyncToken();
      const res = await fetch(`/api/proyectos/${proyecto.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ materiales: parsed, comercial: { metrado: metradoFile } }),
      });
      if (res.ok) {
        applyIfFresh(token, await res.json(), onUpdate);
        closeImport();
        setImportMsg(`${parsed.length} materiales importados a Logística.`);
      } else {
        const body = await res.json().catch(() => ({}));
        setImportMsg(body.error || 'Error al importar.');
      }
    } finally {
      setImporting(false);
    }
  };

  const totalParsed = parsed?.reduce((s, m) => s + m.cantidad * (m.precio_unitario || 0), 0) ?? 0;

  // Re-sincroniza los campos si cambia el proyecto mostrado, o cuando el
  // polling trae datos comerciales nuevos de OTRO usuario — solo si no hay
  // edición local en curso (ajuste en render).
  const comercialSnap = JSON.stringify([
    comercial?.fecha_entrega || '',
    comercial?.dias_plazo || 0,
    comercial?.adelanto || 0,
    comercial?.metrado || '',
  ]);
  const adoptarComercial = () => {
    setFechaEntrega(comercial?.fecha_entrega || '');
    setDiasPlazo(comercial?.dias_plazo || 0);
    setAdelanto(comercial?.adelanto || 0);
    setMetrado(comercial?.metrado || '');
  };
  const [prevProyectoId, setPrevProyectoId] = useState(proyecto.id);
  const [lastComercialSnap, setLastComercialSnap] = useState(comercialSnap);
  if (proyecto.id !== prevProyectoId) {
    setPrevProyectoId(proyecto.id);
    setLastComercialSnap(comercialSnap);
    adoptarComercial();
  } else if (comercialSnap !== lastComercialSnap) {
    const sinEdicionLocal =
      JSON.stringify([fechaEntrega, diasPlazo, adelanto, metrado]) === lastComercialSnap;
    setLastComercialSnap(comercialSnap);
    if (sinEdicionLocal) adoptarComercial();
  }

  // Subir comprobante del adelanto (reusa el helper de documentos)
  const handleComprobante = async (file: File) => {
    setCompError('');
    setSubiendoComp(true);
    try {
      await subirDocumento(proyecto.id, file, COMPROBANTE_PREFIX);
      await refetch();
    } catch (e) {
      setCompError(e instanceof Error ? e.message : 'Error al subir');
    } finally {
      setSubiendoComp(false);
      if (comprobanteInputRef.current) comprobanteInputRef.current.value = '';
    }
  };

  // ---- Adjuntos de Comercial: OC (Orden de Compra) y Especificaciones Técnicas ----
  const ocs = (proyecto.documentos || []).filter((d) => (d.nombre || '').startsWith(DOC_PREFIX.oc));
  const [oc, ...ocsPrevias] = ocs;
  const especificacionesTodas = (proyecto.documentos || []).filter((d) => (d.nombre || '').startsWith(DOC_PREFIX.especificaciones));
  const [especificaciones, ...especificacionesPrevias] = especificacionesTodas;
  const ocInputRef = useRef<HTMLInputElement>(null);
  const especInputRef = useRef<HTMLInputElement>(null);
  const [subiendoAdjunto, setSubiendoAdjunto] = useState<'oc' | 'espec' | null>(null);
  const [adjuntoError, setAdjuntoError] = useState('');

  const handleAdjunto = async (file: File, prefix: string, tipo: 'oc' | 'espec') => {
    setAdjuntoError('');
    setSubiendoAdjunto(tipo);
    try {
      await subirDocumento(proyecto.id, file, prefix);
      await refetch();
    } catch (e) {
      setAdjuntoError(e instanceof Error ? e.message : 'Error al subir');
    } finally {
      setSubiendoAdjunto(null);
      if (ocInputRef.current) ocInputRef.current.value = '';
      if (especInputRef.current) especInputRef.current.value = '';
    }
  };

  const handleDownloadDoc = async (storage_path: string | null | undefined) => {
    if (!storage_path) return;
    const res = await fetch('/api/documentos/download-url', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ storage_path }),
    });
    if (res.ok) { const { url } = await res.json(); window.open(url, '_blank'); }
  };

  const refetch = async () => {
    const token = nextSyncToken();
    const res = await fetch(`/api/proyectos/${proyecto.id}`);
    if (res.ok) applyIfFresh(token, await res.json(), onUpdate);
  };

  const handleComentario = async () => {
    const texto = nuevoComentario.trim();
    if (!texto) return;
    setEnviando(true);
    try {
      const token = nextSyncToken();
      const res = await fetch(`/api/proyectos/${proyecto.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ addComentario: { texto } }),
      });
      if (res.ok) {
        setNuevoComentario('');
        applyIfFresh(token, await res.json(), onUpdate);
      }
    } finally {
      setEnviando(false);
    }
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const token = nextSyncToken();
      const res = await fetch(`/api/proyectos/${proyecto.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          comercial: { fecha_entrega: fechaEntrega, dias_plazo: diasPlazo, adelanto, metrado },
        }),
      });
      if (res.ok) {
        applyIfFresh(token, {
          ...proyecto,
          comercial: { ...proyecto.comercial!, fecha_entrega: fechaEntrega, dias_plazo: diasPlazo, adelanto, adelanto_fijado: proyecto.comercial?.adelanto_fijado || false, metrado, alerta: proyecto.comercial?.alerta || '', comentarios: proyecto.comercial?.comentarios || [] },
        }, onUpdate);
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Info grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        <div>
          <label className="block text-sm font-medium text-slate-400 mb-1.5">
            <Calendar className="w-4 h-4 inline mr-1" />
            Fecha de Entrega
          </label>
          <input
            type="date"
            value={fechaEntrega}
            onChange={(e) => { setFechaEntrega(e.target.value); setDiasPlazo(calcDias(e.target.value, proyecto.fecha_creacion)); }}
            disabled={!canEdit}
            className="w-full px-3 py-2 bg-slate-800/50 border border-slate-700 rounded-lg text-white disabled:opacity-50 focus:ring-2 focus:ring-blue-500 focus:border-transparent"
          />
        </div>

        <div>
          <label className="block text-sm font-medium text-slate-400 mb-1.5">
            Días de Plazo <span className="text-slate-500">(automático)</span>
          </label>
          <input
            type="number"
            value={diasPlazo || ''}
            readOnly
            placeholder="0"
            title="Se calcula automáticamente a partir de la fecha de entrega"
            className="w-full px-3 py-2 bg-slate-800/30 border border-slate-700 rounded-lg text-slate-300 cursor-not-allowed focus:outline-none"
          />
        </div>

        <div>
          <label className="block text-sm font-medium text-slate-400 mb-1.5">
            <DollarSign className="w-4 h-4 inline mr-1" />
            Adelanto ({moneda || 'S/'})
          </label>
          <input
            type="number"
            value={adelanto || ''}
            onChange={(e) => setAdelanto(Number(e.target.value))}
            disabled={!canEdit}
            placeholder="0"
            className="w-full px-3 py-2 bg-slate-800/50 border border-slate-700 rounded-lg text-white disabled:opacity-50 focus:ring-2 focus:ring-blue-500 focus:border-transparent"
          />

          {/* Toggle: comprobante del adelanto */}
          {canEdit && (
            <label className="flex items-center gap-2 mt-2 cursor-pointer select-none">
              <button
                type="button"
                role="switch"
                aria-checked={mostrarComprobante}
                onClick={() => setMostrarComprobante((v) => !v)}
                className={cn(
                  'relative w-9 h-5 rounded-full transition-colors',
                  mostrarComprobante ? 'bg-blue-600' : 'bg-slate-700'
                )}
              >
                <span className={cn('absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-white transition-transform', mostrarComprobante && 'translate-x-4')} />
              </button>
              <span className="text-xs text-slate-400 flex items-center gap-1"><Paperclip className="w-3 h-3" /> Comprobante del adelanto</span>
            </label>
          )}

          {mostrarComprobante && (
            <div className="mt-2">
              {comprobante ? (
                <div className="flex items-center gap-2 p-2 rounded-lg bg-slate-800/50 border border-slate-700">
                  <Paperclip className="w-4 h-4 text-green-400 shrink-0" />
                  <span className="flex-1 text-xs text-white truncate">{comprobante.nombre.replace(COMPROBANTE_PREFIX, '')}</span>
                  <button onClick={() => handleDownloadDoc(comprobante.storage_path)} title="Descargar" className="p-1 text-slate-400 hover:text-white">
                    <Download className="w-4 h-4" />
                  </button>
                </div>
              ) : (
                <p className="text-xs text-slate-500 mb-1">Sin comprobante adjunto.</p>
              )}
              <VersionesPrevias
                docs={comprobantesPrevios}
                prefix={COMPROBANTE_PREFIX}
                onDownload={handleDownloadDoc}
              />
              {canEdit && (
                <>
                  <input
                    ref={comprobanteInputRef}
                    type="file"
                    className="hidden"
                    onChange={(e) => { const f = e.target.files?.[0]; if (f) handleComprobante(f); }}
                  />
                  <button
                    type="button"
                    onClick={() => comprobanteInputRef.current?.click()}
                    disabled={subiendoComp}
                    className="mt-1 flex items-center gap-2 px-3 py-1.5 bg-slate-800 border border-slate-700 hover:bg-slate-700 text-white text-xs rounded-lg transition-colors disabled:opacity-50"
                  >
                    {subiendoComp ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                    {subiendoComp ? 'Subiendo...' : comprobante ? 'Reemplazar comprobante' : 'Subir comprobante'}
                  </button>
                  {compError && <p className="text-xs text-red-400 mt-1">{compError}</p>}
                </>
              )}
            </div>
          )}
        </div>

        <div>
          <label className="block text-sm font-medium text-slate-400 mb-1.5">
            <FileText className="w-4 h-4 inline mr-1" />
            Metrado
          </label>
          <div className="space-y-2">
            <input
              type="text"
              value={metrado}
              onChange={(e) => setMetrado(e.target.value)}
              disabled={!canEdit}
              placeholder="Descripción o archivo del metrado..."
              className="w-full px-3 py-2 bg-slate-800/50 border border-slate-700 rounded-lg text-white disabled:opacity-50 focus:ring-2 focus:ring-blue-500 focus:border-transparent"
            />
            {canImport && (
              <>
                <input
                  ref={metradoInputRef}
                  type="file"
                  accept=".xlsx,.xls"
                  className="hidden"
                  onChange={(e) => { const f = e.target.files?.[0]; if (f) handleMetradoFile(f); }}
                />
                <button
                  type="button"
                  onClick={() => metradoInputRef.current?.click()}
                  title="Importar materiales desde un Excel de metrado"
                  className="flex items-center justify-center gap-2 w-full px-3 py-2 bg-green-600 hover:bg-green-500 text-white text-sm rounded-lg transition-colors"
                >
                  <FileSpreadsheet className="w-4 h-4" />
                  Importar metrado
                </button>
              </>
            )}
          </div>
          {importMsg && <p className="text-xs text-green-400 mt-1">{importMsg}</p>}
        </div>

      </div>

      {/* Save button */}
      {canEdit && (
        <button
          onClick={handleSave}
          disabled={saving}
          className="flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded-lg transition-colors disabled:opacity-50"
        >
          <Save className="w-4 h-4" />
          {saving ? 'Guardando...' : 'Guardar Cambios'}
        </button>
      )}

      {/* Documentos comerciales: OC y Especificaciones Técnicas (solo subir archivo) */}
      <div>
        <h3 className="text-lg font-semibold text-white mb-3 flex items-center gap-2">
          <FileText className="w-5 h-5 text-blue-400" />
          Documentos comerciales
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Orden de Compra (OC) */}
          <div className="p-4 bg-slate-800/40 rounded-lg border border-slate-700">
            <div className="flex items-center gap-2 mb-2">
              <Paperclip className="w-4 h-4 text-amber-400" />
              <span className="text-sm font-medium text-white">Orden de Compra (OC)</span>
            </div>
            {oc ? (
              <div className="flex items-center gap-2 p-2 rounded-lg bg-slate-800/60 border border-slate-700 mb-2">
                <FileText className="w-4 h-4 text-green-400 shrink-0" />
                <span className="flex-1 text-xs text-white truncate">{oc.nombre.replace(DOC_PREFIX.oc, '')}</span>
                <button onClick={() => handleDownloadDoc(oc.storage_path)} title="Descargar" className="p-1 text-slate-400 hover:text-white"><Download className="w-4 h-4" /></button>
              </div>
            ) : (
              <p className="text-xs text-slate-500 mb-2">Sin OC adjunta.</p>
            )}
            <VersionesPrevias docs={ocsPrevias} prefix={DOC_PREFIX.oc} onDownload={handleDownloadDoc} />
            {canEdit && (
              <>
                <input ref={ocInputRef} type="file" accept=".pdf" className="hidden"
                  onChange={(e) => { const f = e.target.files?.[0]; if (f) handleAdjunto(f, DOC_PREFIX.oc, 'oc'); }} />
                <button type="button" onClick={() => ocInputRef.current?.click()} disabled={subiendoAdjunto === 'oc'}
                  className="flex items-center gap-2 px-3 py-1.5 bg-slate-800 border border-slate-700 hover:bg-slate-700 text-white text-xs rounded-lg transition-colors disabled:opacity-50">
                  {subiendoAdjunto === 'oc' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                  {subiendoAdjunto === 'oc' ? 'Subiendo...' : oc ? 'Reemplazar OC' : 'Subir OC (PDF)'}
                </button>
              </>
            )}
          </div>

          {/* Especificaciones Técnicas */}
          <div className="p-4 bg-slate-800/40 rounded-lg border border-slate-700">
            <div className="flex items-center gap-2 mb-2">
              <FileText className="w-4 h-4 text-cyan-400" />
              <span className="text-sm font-medium text-white">Especificaciones Técnicas</span>
            </div>
            {especificaciones ? (
              <div className="flex items-center gap-2 p-2 rounded-lg bg-slate-800/60 border border-slate-700 mb-2">
                <FileText className="w-4 h-4 text-green-400 shrink-0" />
                <span className="flex-1 text-xs text-white truncate">{especificaciones.nombre.replace(DOC_PREFIX.especificaciones, '')}</span>
                <button onClick={() => handleDownloadDoc(especificaciones.storage_path)} title="Descargar" className="p-1 text-slate-400 hover:text-white"><Download className="w-4 h-4" /></button>
              </div>
            ) : (
              <p className="text-xs text-slate-500 mb-2">Sin especificaciones adjuntas.</p>
            )}
            <VersionesPrevias
              docs={especificacionesPrevias}
              prefix={DOC_PREFIX.especificaciones}
              onDownload={handleDownloadDoc}
            />
            {canEdit && (
              <>
                <input ref={especInputRef} type="file" accept=".pdf,.doc,.docx" className="hidden"
                  onChange={(e) => { const f = e.target.files?.[0]; if (f) handleAdjunto(f, DOC_PREFIX.especificaciones, 'espec'); }} />
                <button type="button" onClick={() => especInputRef.current?.click()} disabled={subiendoAdjunto === 'espec'}
                  className="flex items-center gap-2 px-3 py-1.5 bg-slate-800 border border-slate-700 hover:bg-slate-700 text-white text-xs rounded-lg transition-colors disabled:opacity-50">
                  {subiendoAdjunto === 'espec' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                  {subiendoAdjunto === 'espec' ? 'Subiendo...' : especificaciones ? 'Reemplazar' : 'Subir Word/PDF'}
                </button>
              </>
            )}
          </div>
        </div>
        {adjuntoError && <p className="text-xs text-red-400 mt-2">{adjuntoError}</p>}
      </div>

      {/* Comentarios */}
      <div>
        <h3 className="text-lg font-semibold text-white mb-3 flex items-center gap-2">
          <MessageSquare className="w-5 h-5 text-blue-400" />
          Comentarios
        </h3>

        <div className="space-y-3 max-h-64 overflow-y-auto mb-4">
          {comercial?.comentarios?.length ? (
            comercial.comentarios.map((c) => (
              <div key={c.id} className="p-3 bg-slate-800/50 rounded-lg border border-slate-700">
                <div className="flex items-center justify-between mb-1">
                  <span className="text-sm font-medium text-blue-300">{c.autor}</span>
                  <span className="text-xs text-slate-500">{c.fecha}</span>
                </div>
                <p className="text-sm text-slate-300">{c.texto}</p>
              </div>
            ))
          ) : (
            <p className="text-sm text-slate-500">No hay comentarios aún.</p>
          )}
        </div>

        {canEdit && (
          <div className="flex gap-2">
            <input
              type="text"
              value={nuevoComentario}
              onChange={(e) => setNuevoComentario(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') handleComentario(); }}
              placeholder="Agregar comentario..."
              className="flex-1 px-3 py-2 bg-slate-800/50 border border-slate-700 rounded-lg text-white focus:ring-2 focus:ring-blue-500 focus:border-transparent"
            />
            <button
              onClick={handleComentario}
              disabled={enviando || !nuevoComentario.trim()}
              className="px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded-lg transition-colors disabled:opacity-50"
            >
              {enviando ? 'Enviando...' : 'Enviar'}
            </button>
          </div>
        )}
      </div>

      {/* Modal vista previa del metrado importado */}
      {parsed !== null && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="bg-[var(--navy2)] rounded-xl border border-slate-700 w-full max-w-2xl max-h-[85vh] flex flex-col">
            <div className="flex items-center justify-between p-5 border-b border-slate-800">
              <h2 className="text-lg font-semibold text-white flex items-center gap-2">
                <FileSpreadsheet className="w-5 h-5 text-green-400" />
                Importar metrado
              </h2>
              <button onClick={closeImport} className="text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto">
              <p className="text-sm text-slate-300 mb-3">
                Archivo: <span className="text-white">{metradoFile}</span>
              </p>

              {sheetOptions.length > 0 && (
                <div className="mb-4">
                  <label className="block text-xs font-medium text-slate-400 uppercase mb-1.5">Hoja a importar</label>
                  <select
                    value={selectedSheet}
                    onChange={(e) => workbook && parseSheet(workbook, e.target.value)}
                    className="w-full px-3 py-2 bg-slate-800/50 border border-slate-700 rounded-lg text-white text-sm focus:ring-2 focus:ring-blue-500"
                  >
                    {sheetOptions.map((s) => (
                      <option key={s.name} value={s.name}>{s.name} — {s.count} materiales</option>
                    ))}
                  </select>
                </div>
              )}

              {parseWarnings.length > 0 && (
                <div className="mb-4 p-3 bg-amber-500/10 border border-amber-500/30 rounded-lg">
                  {parseWarnings.map((w, i) => (
                    <p key={i} className="text-sm text-amber-300">{w}</p>
                  ))}
                </div>
              )}

              {parsed.length > 0 ? (
                <>
                  <p className="text-sm text-slate-300 mb-4">
                    Se detectaron <span className="text-green-400 font-semibold">{parsed.length} materiales</span>
                    {' · '}Total metrado: <span className="text-white">{fm(totalParsed)}</span>
                  </p>
                  <div className="overflow-x-auto rounded-lg border border-slate-800">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b border-slate-700 bg-slate-800/50">
                          <th className="text-left py-2 px-3 text-xs font-medium text-slate-400 uppercase">Código</th>
                          <th className="text-left py-2 px-3 text-xs font-medium text-slate-400 uppercase">Material</th>
                          <th className="text-center py-2 px-3 text-xs font-medium text-slate-400 uppercase">Cant.</th>
                          <th className="text-right py-2 px-3 text-xs font-medium text-slate-400 uppercase">P. Unit.</th>
                        </tr>
                      </thead>
                      <tbody>
                        {parsed.slice(0, 10).map((m, i) => (
                          <tr key={i} className="border-b border-slate-800/50">
                            <td className="py-1.5 px-3 text-blue-400 font-mono">{m.codigo}</td>
                            <td className="py-1.5 px-3 text-white">{m.nombre}</td>
                            <td className="py-1.5 px-3 text-center text-slate-300">{m.cantidad}</td>
                            <td className="py-1.5 px-3 text-right text-slate-300">{fm(m.precio_unitario || 0)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {parsed.length > 10 && (
                    <p className="text-xs text-slate-500 mt-2">… y {parsed.length - 10} materiales más.</p>
                  )}
                </>
              ) : (
                <p className="text-sm text-slate-400">No se encontraron materiales en el Excel.</p>
              )}
            </div>

            <div className="flex items-center justify-end gap-3 p-5 border-t border-slate-800">
              <button
                onClick={closeImport}
                className="px-4 py-2 bg-slate-800 border border-slate-700 hover:bg-slate-700 text-white rounded-lg transition-colors"
              >
                Cancelar
              </button>
              <button
                onClick={handleConfirmImport}
                disabled={importing || parsed.length === 0}
                className="flex items-center gap-2 px-4 py-2 bg-green-600 hover:bg-green-500 text-white rounded-lg transition-colors disabled:opacity-50"
              >
                {importing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
                {importing ? 'Importando...' : 'Importar a Logística (reemplaza)'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
