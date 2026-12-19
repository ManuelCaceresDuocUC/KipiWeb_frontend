import { useEffect, useRef, useState } from 'react';
import Swal from 'sweetalert2';
import { ATRIBUCION_CATALOGO, ATRIBUCION_IMAGENES, agregarDesdeCatalogo, buscarEnCatalogo, type ItemCatalogo } from '../helpers/catalogo';
import { errorMonto, filtrarDecimal } from '../helpers/validaciones';

interface Props { abierto: boolean; onCerrar: () => void; onAgregado: () => void }

const clp = (n: number) => `$${Math.round(n).toLocaleString('es-CL')}`;

/** Busca en el catálogo compartido y agrega a MI inventario con MI precio. Lo que ya tengo se ve con su precio. */
export const ModalCatalogo = ({ abierto, onCerrar, onAgregado }: Props) => {
  const [q, setQ] = useState('');
  const [items, setItems] = useState<ItemCatalogo[]>([]);
  const [buscando, setBuscando] = useState(false);
  const [precios, setPrecios] = useState<Record<string, string>>({});
  const [agregando, setAgregando] = useState<string | null>(null);
  const temporizador = useRef<number | undefined>(undefined);

  useEffect(() => {
    window.clearTimeout(temporizador.current);
    if (!abierto || q.trim().length < 2) { setItems([]); return; }
    temporizador.current = window.setTimeout(async () => {
      setBuscando(true);
      try { setItems(await buscarEnCatalogo(q)); }
      catch (e) { Swal.fire('Catálogo', e instanceof Error ? e.message : 'No se pudo buscar.', 'error'); }
      finally { setBuscando(false); }
    }, 350);
    return () => window.clearTimeout(temporizador.current);
  }, [q, abierto]);

  if (!abierto) return null;

  const cerrar = () => { setQ(''); setItems([]); setPrecios({}); onCerrar(); };

  const agregar = async (it: ItemCatalogo) => {
    const texto = precios[it.codigo] ?? '';
    const error = errorMonto(texto, 'El precio');
    if (error || !texto.trim()) { Swal.fire('Precio', error ?? 'Indica el precio de venta.', 'warning'); return; }
    setAgregando(it.codigo);
    try {
      const r = await agregarDesdeCatalogo({ codigo: it.codigo, precio: Number(texto), descripcion: it.catalogo?.descripcionSugerida });
      setItems((prev) => prev.map((x) => (x.codigo === it.codigo
        ? { ...x, enMiInventario: true, producto: { id: x.producto?.id ?? 0, descripcion: x.catalogo?.descripcionSugerida ?? '', precio: Number(texto), activo: true } }
        : x)));
      onAgregado();
      Swal.mixin({ toast: true, position: 'top-end', showConfirmButton: false, timer: 1800 }).fire({ icon: 'success', title: r.estado === 'CREADO' ? 'Agregado a tu inventario' : 'Actualizado' });
    } catch (e) {
      Swal.fire('No se pudo agregar', e instanceof Error ? e.message : 'Error', 'error');
    } finally {
      setAgregando(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4" onClick={(e) => e.target === e.currentTarget && cerrar()}>
      <div className="bg-white rounded shadow-xl w-full max-w-2xl max-h-[92vh] overflow-y-auto p-6 space-y-4">
        <div className="flex justify-between items-start gap-3">
          <div>
            <h2 className="text-lg font-semibold text-slate-800">Catálogo de productos</h2>
            <p className="text-sm text-slate-500">Busca por nombre, marca o código. Tú pones el precio; el producto queda solo en tu inventario.</p>
          </div>
          <button onClick={cerrar} className="text-slate-400 hover:text-slate-700 text-xl leading-none">×</button>
        </div>

        <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} maxLength={60} placeholder="Ej: papas lays, coca cola 1,5, 7801610001234"
          className="w-full p-2.5 border border-slate-300 rounded focus:border-slate-500 outline-none" />

        {q.trim().length >= 2 && !buscando && items.length === 0 && (
          <p className="text-sm text-slate-500">No hay resultados. Si el producto no está, créalo con “Nuevo producto”; solo se guarda en tu inventario.</p>
        )}
        {buscando && <p className="text-sm text-slate-500">Buscando…</p>}

        <ul className="divide-y divide-slate-100">
          {items.map((it) => (
            <li key={it.codigo} className="py-3 flex flex-col sm:flex-row sm:items-center gap-2 justify-between">
              <div className="min-w-0 flex items-center gap-3">
                <div className="w-12 h-12 shrink-0 rounded border border-slate-200 bg-white flex items-center justify-center overflow-hidden">
                  {it.catalogo?.imagenUrl ? (
                    <img src={it.catalogo.imagenUrl} alt="" loading="lazy" referrerPolicy="no-referrer"
                      className="max-w-full max-h-full object-contain"
                      onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = 'none'; }} />
                  ) : (
                    <span className="text-slate-300 text-xs">sin foto</span>
                  )}
                </div>
                <div className="min-w-0">
                <div className="text-sm font-medium text-slate-800 truncate">{it.catalogo?.descripcionSugerida ?? it.codigo}</div>
                <div className="text-xs text-slate-500">{it.codigo}{it.catalogo?.categoria ? ` · ${it.catalogo.categoria.split(',')[0]}` : ''}</div>
                </div>
              </div>
              {it.enMiInventario && it.producto ? (
                <span className="text-xs bg-emerald-50 text-emerald-700 border border-emerald-200 rounded px-2 py-1 whitespace-nowrap">En tu inventario · {clp(it.producto.precio)}</span>
              ) : (
                <div className="flex gap-2 items-center">
                  <input inputMode="decimal" placeholder="Tu precio" value={precios[it.codigo] ?? ''} maxLength={11}
                    onChange={(e) => setPrecios((p) => ({ ...p, [it.codigo]: filtrarDecimal(e.target.value) }))}
                    className="w-28 p-2 border border-slate-300 rounded text-sm" />
                  <button onClick={() => agregar(it)} disabled={agregando === it.codigo}
                    className="px-3 py-2 text-sm rounded bg-slate-800 hover:bg-slate-900 text-white disabled:opacity-50">
                    {agregando === it.codigo ? '…' : 'Agregar'}
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>

        <p className="text-[11px] text-slate-400 border-t border-slate-100 pt-2">
          {ATRIBUCION_CATALOGO} {ATRIBUCION_IMAGENES} <a className="underline" href="https://world.openfoodfacts.org" target="_blank" rel="noreferrer">Open Food Facts</a> ·{' '}
          <a className="underline" href="https://opendatacommons.org/licenses/odbl/1.0/" target="_blank" rel="noreferrer">ODbL</a>
        </p>
      </div>
    </div>
  );
};
