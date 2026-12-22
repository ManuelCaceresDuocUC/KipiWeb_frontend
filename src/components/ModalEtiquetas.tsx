import { useEffect, useMemo, useState } from 'react';
import Swal from 'sweetalert2';
import type { Producto } from '../hooks/useInventario';
import {
  FORMATOS, ID_PERSONALIZADO, cargarConfig, formatoPesos, guardarConfig, htmlVistaPrevia, imprimirEtiquetas,
  medidasVistaPrevia, problemaFormato, resolverFormato,
  type ConfigEtiquetas, type FormatoPersonalizado, type OpcionesEtiqueta,
} from '../helpers/etiquetas';

interface Props { abierto: boolean; productos: Producto[]; onCerrar: () => void }

/** Elegir productos y cuántas etiquetas de cada uno, ajustar el papel de la impresora y mandarlas a imprimir. */
export const ModalEtiquetas = ({ abierto, productos, onCerrar }: Props) => {
  const [copias, setCopias] = useState<Record<number, number>>({});
  const [busqueda, setBusqueda] = useState('');
  const [config, setConfig] = useState<ConfigEtiquetas>(cargarConfig);
  const [ajustes, setAjustes] = useState(false);

  useEffect(() => { guardarConfig(config); }, [config]);

  const formato = useMemo(() => resolverFormato(config), [config]);
  const problema = problemaFormato(formato);
  const o = config.opciones;
  const cambiarOpciones = (parcial: Partial<OpcionesEtiqueta>) => setConfig((c) => ({ ...c, opciones: { ...c.opciones, ...parcial } }));
  const cambiarPersonalizado = (parcial: Partial<FormatoPersonalizado>) => setConfig((c) => ({ ...c, personalizado: { ...c.personalizado, ...parcial } }));

  const lista = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    return productos.filter((p) => !p.esInsumo && (!q || p.descripcion.toLowerCase().includes(q) || (p.codigoBarras ?? '').includes(q)));
  }, [productos, busqueda]);

  const total = Object.values(copias).reduce<number>((a, b) => a + b, 0);
  const poner = (id: number, n: number) => setCopias((c) => ({ ...c, [id]: Math.max(0, Math.min(500, Math.floor(n) || 0)) }));

  const imprimir = () => {
    if (problema) { Swal.fire('Revisa las medidas', problema, 'warning'); return; }
    const items = productos
      .filter((p) => (copias[p.id] ?? 0) > 0)
      .map((p) => ({ codigo: p.codigoBarras ?? '', nombre: p.descripcion, precio: p.precio, copias: copias[p.id] }));
    const sinCodigo = items.filter((i) => !i.codigo);
    if (sinCodigo.length) {
      Swal.fire('Productos sin código', `Estos productos no tienen código y no se pueden etiquetar: ${sinCodigo.map((i) => i.nombre).join(', ')}. Usa "Asignar códigos" en Inventario.`, 'warning');
      return;
    }
    if (!imprimirEtiquetas(items, formato, o)) Swal.fire('Nada que imprimir', 'Indica cuántas etiquetas quieres de al menos un producto.', 'info');
  };

  const itemMuestra = useMemo(() => {
    const elegido = productos.find((p) => (copias[p.id] ?? 0) > 0 && !p.esInsumo) ?? lista[0];
    return elegido
      ? { codigo: elegido.codigoBarras ?? '', nombre: elegido.descripcion, precio: elegido.precio, copias: 1 }
      : { codigo: '7801234567895', nombre: 'Producto de ejemplo', precio: 1990, copias: 1 };
  }, [productos, copias, lista]);
  const vista = useMemo(() => (abierto && !problema ? htmlVistaPrevia(itemMuestra, formato, o) : ''), [abierto, problema, itemMuestra, formato, o]);
  const medidas = medidasVistaPrevia(formato);
  const zoom = Math.max(0.8, Math.min(2, 300 / (medidas.ancho * 3.78)));

  if (!abierto) return null;
  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4" onClick={(e) => e.target === e.currentTarget && onCerrar()}>
      <div className="bg-white rounded shadow-xl w-full max-w-2xl max-h-[92vh] flex flex-col p-6 gap-4">
        <div className="flex justify-between items-start">
          <div>
            <h2 className="text-lg font-semibold text-slate-800">Imprimir etiquetas</h2>
            <p className="text-sm text-slate-500">Código de barras, nombre y precio. Ideal para productos de elaboración propia.</p>
          </div>
          <button onClick={onCerrar} className="text-slate-400 hover:text-slate-700 text-xl leading-none">×</button>
        </div>

        <div className="space-y-3">
          <label className="block text-sm text-slate-700">
            <span className="text-xs font-semibold uppercase text-slate-600">Papel de la impresora</span>
            <select value={config.formatoId} onChange={(e) => setConfig((c) => ({ ...c, formatoId: e.target.value }))} className="mt-1 w-full p-2 border border-slate-300 rounded text-sm bg-white">
              {FORMATOS.map((f) => <option key={f.id} value={f.id}>{f.nombre}</option>)}
              <option value={ID_PERSONALIZADO}>Otro tamaño (personalizado)…</option>
            </select>
          </label>

          {config.formatoId === ID_PERSONALIZADO && (
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded p-3">
              <label className="col-span-2 sm:col-span-5">Tipo de impresora
                <select value={config.personalizado.tipo} onChange={(e) => cambiarPersonalizado({ tipo: e.target.value as FormatoPersonalizado['tipo'] })} className="mt-1 w-full p-1.5 border border-slate-300 rounded bg-white text-sm">
                  <option value="rollo">Rollo continuo (como la de boletas)</option>
                  <option value="etiqueta">Etiquetera con separación entre etiquetas</option>
                </select>
              </label>
              {config.personalizado.tipo === 'rollo' && (
                <label>Ancho del papel (mm)
                  <input type="number" min={40} max={120} value={config.personalizado.papel} onChange={(e) => cambiarPersonalizado({ papel: Number(e.target.value) })} className="mt-1 w-full p-1.5 border border-slate-300 rounded text-sm" />
                </label>
              )}
              <label>Ancho etiqueta (mm)
                <input type="number" min={20} max={120} value={config.personalizado.ancho} onChange={(e) => cambiarPersonalizado({ ancho: Number(e.target.value) })} className="mt-1 w-full p-1.5 border border-slate-300 rounded text-sm" />
              </label>
              <label>Alto etiqueta (mm)
                <input type="number" min={10} max={150} value={config.personalizado.alto} onChange={(e) => cambiarPersonalizado({ alto: Number(e.target.value) })} className="mt-1 w-full p-1.5 border border-slate-300 rounded text-sm" />
              </label>
              {config.personalizado.tipo === 'rollo' && (
                <label>Etiquetas por fila
                  <input type="number" min={1} max={6} value={config.personalizado.columnas} onChange={(e) => cambiarPersonalizado({ columnas: Math.round(Number(e.target.value)) || 1 })} className="mt-1 w-full p-1.5 border border-slate-300 rounded text-sm" />
                </label>
              )}
            </div>
          )}

          {problema && <p className="text-xs text-red-600">{problema}</p>}

          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-slate-700">
            <label className="flex items-center gap-2"><input type="checkbox" checked={o.conNombre} onChange={(e) => cambiarOpciones({ conNombre: e.target.checked })} /> Mostrar nombre</label>
            <label className="flex items-center gap-2"><input type="checkbox" checked={o.conPrecio} onChange={(e) => cambiarOpciones({ conPrecio: e.target.checked })} /> Mostrar precio</label>
            <button type="button" onClick={() => setAjustes((v) => !v)} className="text-blue-700 underline text-sm">{ajustes ? 'Ocultar ajustes' : 'Más ajustes'}</button>
          </div>

          {ajustes && (
            <div className="grid sm:grid-cols-2 gap-3 text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded p-3">
              <label>Tamaño del texto: {o.textoPct}%
                <input type="range" min={70} max={150} step={5} value={o.textoPct} onChange={(e) => cambiarOpciones({ textoPct: Number(e.target.value) })} className="w-full" />
              </label>
              <label>Margen interno: {o.margenMm} mm
                <input type="range" min={0} max={6} step={0.5} value={o.margenMm} onChange={(e) => cambiarOpciones({ margenMm: Number(e.target.value) })} className="w-full" />
              </label>
              {formato.tipo === 'rollo' && (
                <label className="sm:col-span-2 flex items-start gap-2 text-sm text-slate-700">
                  <input type="checkbox" className="mt-1" checked={o.cortarCadaFila} onChange={(e) => cambiarOpciones({ cortarCadaFila: e.target.checked })} />
                  <span>Cortar después de cada fila de etiquetas. Si lo desmarcas sale una tira continua con una línea punteada para cortar a mano.</span>
                </label>
              )}
              <button type="button" onClick={() => setConfig((c) => ({ ...c, opciones: { ...c.opciones, textoPct: 100, margenMm: 1.5, cortarCadaFila: true } }))} className="text-blue-700 underline text-left sm:col-span-2">Restablecer ajustes</button>
            </div>
          )}

          {vista && (
            <div className="flex flex-col items-center gap-1 bg-slate-100 border border-slate-200 rounded p-3">
              <span className="text-[11px] uppercase font-semibold text-slate-500 self-start">Vista previa ({formato.tipo === 'rollo' ? `fila de ${formato.columnas}` : '1 etiqueta'}, tamaño aproximado)</span>
              <div style={{ width: `${medidas.ancho * zoom}mm`, height: `${medidas.alto * zoom}mm` }} className="bg-white shadow-sm overflow-hidden">
                <iframe title="Vista previa de la etiqueta" srcDoc={vista} scrolling="no"
                  style={{ width: `${medidas.ancho}mm`, height: `${medidas.alto}mm`, border: 0, transform: `scale(${zoom})`, transformOrigin: 'top left' }} />
              </div>
            </div>
          )}

          <p className="text-xs text-slate-500">
            Al imprimir, elige tu impresora en el cuadro del navegador y deja los márgenes en "Ninguno" y la escala en 100 %. La configuración queda guardada en este equipo.
          </p>
        </div>

        <input value={busqueda} onChange={(e) => setBusqueda(e.target.value)} placeholder="Buscar por nombre o código…" className="p-2 border border-slate-300 rounded text-sm" />

        <div className="flex-1 overflow-y-auto border border-slate-200 rounded divide-y divide-slate-100 min-h-[160px]">
          {lista.length === 0 && <p className="p-4 text-sm text-slate-500">No hay productos para mostrar.</p>}
          {lista.slice(0, 300).map((p) => (
            <div key={p.id} className="flex items-center justify-between gap-3 p-2.5 text-sm">
              <div className="min-w-0">
                <p className="truncate font-medium text-slate-800">{p.descripcion}</p>
                <p className="text-xs text-slate-500">{p.codigoBarras || 'Sin código'} · {formatoPesos(p.precio)}</p>
              </div>
              <input type="number" min={0} max={500} value={copias[p.id] ?? 0} onChange={(e) => poner(p.id, Number(e.target.value))}
                className="w-20 p-1.5 border border-slate-300 rounded text-right" aria-label={`Etiquetas de ${p.descripcion}`} />
            </div>
          ))}
        </div>
        {lista.length > 300 && <p className="text-xs text-slate-500">Se muestran 300 de {lista.length}. Usa el buscador para acotar.</p>}

        <div className="flex justify-between items-center gap-3">
          <span className="text-sm text-slate-600">{total} etiquetas</span>
          <div className="flex gap-2">
            <button onClick={() => setCopias({})} className="px-3 py-2 text-sm text-slate-600 hover:text-slate-900">Limpiar</button>
            <button onClick={imprimir} disabled={total === 0 || !!problema} className="px-4 py-2 text-sm rounded bg-slate-800 hover:bg-slate-900 text-white disabled:opacity-50">Imprimir</button>
          </div>
        </div>
      </div>
    </div>
  );
};
