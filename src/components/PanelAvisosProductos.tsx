import { useCallback, useEffect, useState } from 'react';
import Swal from 'sweetalert2';
import { descartarAvisoProducto, listarAvisosProductos, type AvisoProducto } from '../helpers/montoLibre';

interface Props {
  /** Abre el formulario de producto nuevo con ese código (y el nombre sugerido del catálogo). */
  onRegistrar: (codigo: string) => void;
  /** Cambia cuando se guarda un producto, para que los avisos ya resueltos desaparezcan. */
  refrescarCon: unknown;
}

const clp = (n: number) => `$${Math.round(n).toLocaleString('es-CL')}`;
const fecha = (iso: string) => new Date(iso).toLocaleString('es-CL', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

/** Códigos escaneados en caja que no estaban registrados y se cobraron solo por monto. */
export const PanelAvisosProductos = ({ onRegistrar, refrescarCon }: Props) => {
  const [avisos, setAvisos] = useState<AvisoProducto[]>([]);
  const [abierto, setAbierto] = useState(true);

  const cargar = useCallback(async () => {
    try { setAvisos(await listarAvisosProductos()); } catch { /* sin conexión: se reintenta después */ }
  }, []);

  useEffect(() => { void cargar(); }, [cargar, refrescarCon]);

  const descartar = async (id: number) => {
    try {
      await descartarAvisoProducto(id);
      setAvisos((prev) => prev.filter((a) => a.id !== id));
    } catch (e) {
      Swal.fire('No se pudo descartar', e instanceof Error ? e.message : 'Error', 'error');
    }
  };

  if (avisos.length === 0) return null;

  return (
    <div className="mb-4 rounded border border-amber-300 bg-amber-50 p-3">
      <button type="button" onClick={() => setAbierto((v) => !v)} className="w-full flex items-center justify-between text-left">
        <span className="text-sm font-semibold text-amber-900">
          {avisos.length === 1 ? '1 producto escaneado en caja no está registrado' : `${avisos.length} productos escaneados en caja no están registrados`}
        </span>
        <span className="text-xs text-amber-800 underline">{abierto ? 'Ocultar' : 'Ver'}</span>
      </button>
      {abierto && (
        <ul className="mt-2 divide-y divide-amber-200">
          {avisos.map((a) => (
            <li key={a.id} className="py-2 flex flex-col sm:flex-row sm:items-center gap-2 justify-between">
              <div className="min-w-0 text-sm text-amber-950">
                <div className="font-medium truncate">{a.sugerencia ?? 'Sin nombre en el catálogo'}</div>
                <div className="text-xs text-amber-800">Código {a.codigo} · cobrado {clp(a.monto)} · {a.cajero ?? 'cajero'} · {fecha(a.creadoEn)}</div>
              </div>
              <div className="flex gap-2">
                <button type="button" onClick={() => onRegistrar(a.codigo)} className="px-3 py-1.5 text-xs rounded bg-slate-800 hover:bg-slate-900 text-white">Registrar producto</button>
                <button type="button" onClick={() => void descartar(a.id)} className="px-3 py-1.5 text-xs rounded border border-amber-300 bg-white text-amber-900 hover:bg-amber-100">Descartar</button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};
