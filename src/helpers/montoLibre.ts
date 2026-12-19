import Swal from 'sweetalert2';
import { apiFetch, leerError } from './apiFetch';
import { getSesion } from './session';

const API_URL = import.meta.env.VITE_API_URL as string;

const claveCache = () => `kipi_monto_libre_${getSesion()?.empresa.id ?? 0}`;

/**
 * Id del producto interno "Venta sin registrar" de la empresa. Se guarda en el equipo para poder cobrar
 * un código no registrado aunque falle la conexión (la venta se envía después).
 */
export const idProductoMontoLibre = async (): Promise<number> => {
  try {
    const guardado = Number(localStorage.getItem(claveCache()));
    if (Number.isInteger(guardado) && guardado > 0) return guardado;
  } catch { /* sin almacenamiento: se pide al servidor */ }
  const res = await apiFetch(`${API_URL}/pagos/monto-libre`, { method: 'POST' });
  if (!res.ok) throw new Error(await leerError(res, 'No se pudo preparar el cobro por monto.'));
  const id = Number((await res.json()).productoId);
  if (!Number.isInteger(id) || id <= 0) throw new Error('Respuesta inválida del servidor.');
  try { localStorage.setItem(claveCache(), String(id)); } catch { /* ignorar */ }
  return id;
};

/** Pregunta el monto a cobrar de un código no registrado. Devuelve null si cancela. */
export const pedirMontoNoRegistrado = async (codigo: string): Promise<number | null> => {
  const r = await Swal.fire({
    title: 'Producto no registrado',
    html:
      `<p style="font-size:13px;color:#64748B">Código: <b>${codigo.replace(/[<>&"']/g, '')}</b></p>` +
      `<p style="font-size:13px;color:#64748B;margin-top:6px">Cobra solo el monto. El administrador recibirá un aviso para registrar el producto.</p>`,
    input: 'text',
    inputLabel: 'Monto a cobrar ($)',
    inputAttributes: { inputmode: 'numeric', autocomplete: 'off', autofocus: 'true', maxlength: '9' },
    showCancelButton: true,
    confirmButtonText: 'Agregar al cobro',
    cancelButtonText: 'Cancelar',
    confirmButtonColor: '#0F172A',
    preConfirm: (v: string) => {
      const n = Number(String(v).replace(/[^\d]/g, ''));
      if (!Number.isInteger(n) || n < 1 || n > 99_999_999) {
        Swal.showValidationMessage('Indica un monto entre $1 y $99.999.999.');
        return false;
      }
      return n;
    },
  });
  return r.isConfirmed && typeof r.value === 'number' ? r.value : null;
};

export interface AvisoProducto {
  id: number;
  codigo: string;
  monto: number;
  cajero?: string | null;
  ventaId?: number | null;
  creadoEn: string;
  sugerencia?: string | null;
}

export const listarAvisosProductos = async (): Promise<AvisoProducto[]> => {
  const res = await apiFetch(`${API_URL}/avisos-productos`);
  if (!res.ok) return [];
  return (await res.json()) as AvisoProducto[];
};

export const descartarAvisoProducto = async (id: number): Promise<void> => {
  const res = await apiFetch(`${API_URL}/avisos-productos/${id}/descartar`, { method: 'POST' });
  if (!res.ok) throw new Error(await leerError(res, 'No se pudo descartar el aviso.'));
};
