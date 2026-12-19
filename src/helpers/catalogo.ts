import { apiFetch, leerError } from './apiFetch';

const API_URL = import.meta.env.VITE_API_URL as string;

export const ATRIBUCION_CATALOGO = 'Contiene datos de Open Food Facts, disponibles bajo la Open Database License.';
export const ATRIBUCION_IMAGENES = 'Fotos: contribuyentes de Open Food Facts, licencia CC BY-SA.';

/** Foto guardada en KIPI para un código de barras (se pide sin sesión; el navegador la guarda en caché). */
export const urlImagenGuardada = (codigo: string) => `${API_URL}/catalogo/imagen/${encodeURIComponent(codigo)}`;

export interface ItemCatalogo {
  codigo: string;
  catalogo: { nombre: string; marca?: string | null; cantidad?: string | null; categoria?: string | null; imagenUrl?: string | null; fuente: string; descripcionSugerida: string } | null;
  producto: { id: number; descripcion: string; precio: number; costo?: number | null; activo: boolean } | null;
  enMiInventario: boolean;
}

/** Datos del catálogo + producto de mi empresa para un código. Devuelve null si no hay conexión o falla. */
export const buscarCodigoCatalogo = async (codigo: string): Promise<ItemCatalogo | null> => {
  const c = codigo.trim();
  if (!/^\d{8}$|^\d{12,14}$/.test(c)) return null;
  try {
    const res = await apiFetch(`${API_URL}/catalogo/codigo/${encodeURIComponent(c)}`);
    return res.ok ? ((await res.json()) as ItemCatalogo) : null;
  } catch {
    return null;
  }
};

export const buscarEnCatalogo = async (q: string): Promise<ItemCatalogo[]> => {
  const res = await apiFetch(`${API_URL}/catalogo/buscar?q=${encodeURIComponent(q.trim())}`);
  if (!res.ok) throw new Error(await leerError(res, 'No se pudo buscar en el catálogo.'));
  return (await res.json()) as ItemCatalogo[];
};

/** Agrega a mi inventario un producto del catálogo, con mi precio. */
export const agregarDesdeCatalogo = async (datos: { codigo: string; precio: number; descripcion?: string; costo?: number; stock?: number }) => {
  const res = await apiFetch(`${API_URL}/catalogo/agregar`, { method: 'POST', body: JSON.stringify(datos) });
  if (!res.ok) throw new Error(await leerError(res, 'No se pudo agregar el producto.'));
  return (await res.json()) as { estado: string; mensaje: string; codigo: string };
};
