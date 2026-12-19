import { useEffect, useState } from 'react';

interface Props {
  src: string;
  /** Tamaño de la miniatura en px (cuadrada). */
  tam?: number;
  alt?: string;
}

/** Variante más grande de una foto de Open Food Facts (…200.jpg → …400.jpg); si no existe, se usa la original. */
const ampliada = (url: string) => url.replace(/\.(100|200)\.(jpg|jpeg|png|webp)(\?.*)?$/i, '.400.$2$3');

/** Miniatura de producto; al hacer clic se ve más grande. Si la foto no carga, no ocupa lugar. */
export const MiniaturaProducto = ({ src, tam = 48, alt = '' }: Props) => {
  const [abierta, setAbierta] = useState(false);
  const [fallo, setFallo] = useState(false);
  const [srcGrande, setSrcGrande] = useState(ampliada(src));

  useEffect(() => { setFallo(false); setSrcGrande(ampliada(src)); }, [src]);

  useEffect(() => {
    if (!abierta) return;
    const alTeclear = (e: KeyboardEvent) => { if (e.key === 'Escape') setAbierta(false); };
    window.addEventListener('keydown', alTeclear);
    return () => window.removeEventListener('keydown', alTeclear);
  }, [abierta]);

  if (fallo) return <span className="text-slate-300 text-xs" style={{ width: tam }}>sin foto</span>;

  return (
    <>
      <button type="button" onClick={(e) => { e.stopPropagation(); setAbierta(true); }}
        className="shrink-0 rounded border border-slate-200 bg-white flex items-center justify-center overflow-hidden cursor-zoom-in"
        style={{ width: tam, height: tam }} title="Ver más grande">
        <img src={src} alt={alt} loading="lazy" referrerPolicy="no-referrer" className="max-w-full max-h-full object-contain"
          onError={() => setFallo(true)} />
      </button>
      {abierta && (
        <div className="fixed inset-0 z-[60] bg-black/70 flex items-center justify-center p-4" onClick={() => setAbierta(false)} role="dialog" aria-label="Foto del producto">
          <div className="relative bg-white rounded shadow-xl p-3 max-w-[92vw]" onClick={(e) => e.stopPropagation()}>
            <button type="button" onClick={() => setAbierta(false)} className="absolute -top-3 -right-3 w-8 h-8 rounded-full bg-slate-800 text-white text-lg leading-none">×</button>
            <img src={srcGrande} alt={alt} referrerPolicy="no-referrer" className="max-h-[75vh] max-w-full object-contain"
              onError={() => { if (srcGrande !== src) setSrcGrande(src); }} />
            {alt && <p className="text-sm text-slate-700 text-center mt-2 max-w-sm mx-auto">{alt}</p>}
            <p className="text-[10px] text-slate-400 text-center mt-1">Foto: contribuyentes de Open Food Facts (CC BY-SA)</p>
          </div>
        </div>
      )}
    </>
  );
};
