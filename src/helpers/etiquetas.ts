import JsBarcode from 'jsbarcode';

export interface ItemEtiqueta { codigo: string; nombre: string; precio: number; copias: number }

/**
 * Cómo sale el papel de la impresora:
 * - etiqueta: etiquetera con separación entre etiquetas (cada etiqueta es una página de tamaño fijo).
 * - rollo: rollo continuo, como el de las boletas (58 u 80 mm de ancho); se imprimen filas de etiquetas y se corta.
 * - hoja: varias etiquetas por hoja A4 (impresora común).
 */
export type TipoPapel = 'etiqueta' | 'rollo' | 'hoja';

/** Medidas en milímetros. `papel` es el ancho del rollo (solo en "rollo"); `ancho`/`alto` son los de cada etiqueta. */
export interface FormatoEtiqueta {
  id: string; nombre: string; tipo: TipoPapel; ancho: number; alto: number; columnas: number; filas?: number; papel?: number;
}

export const FORMATOS: FormatoEtiqueta[] = [
  { id: 'termica50x30', nombre: 'Etiquetera 50 × 30 mm', tipo: 'etiqueta', ancho: 50, alto: 30, columnas: 1 },
  { id: 'termica40x25', nombre: 'Etiquetera 40 × 25 mm', tipo: 'etiqueta', ancho: 40, alto: 25, columnas: 1 },
  { id: 'rollo80', nombre: 'Impresora de boletas 80 mm · 1 por fila', tipo: 'rollo', papel: 80, ancho: 72, alto: 30, columnas: 1 },
  { id: 'rollo80x2', nombre: 'Impresora de boletas 80 mm · 2 por fila', tipo: 'rollo', papel: 80, ancho: 36, alto: 25, columnas: 2 },
  { id: 'rollo58', nombre: 'Impresora de boletas 58 mm', tipo: 'rollo', papel: 58, ancho: 50, alto: 30, columnas: 1 },
  { id: 'a4-3x8', nombre: 'Hoja A4 · 24 etiquetas (3 × 8)', tipo: 'hoja', ancho: 70, alto: 37, columnas: 3, filas: 8 },
];

export const ID_PERSONALIZADO = 'personalizado';

/** Medidas que escribe el usuario cuando su papel no está en la lista. */
export interface FormatoPersonalizado { tipo: 'etiqueta' | 'rollo'; papel: number; ancho: number; alto: number; columnas: number }

export interface OpcionesEtiqueta {
  conPrecio: boolean;
  conNombre: boolean;
  /** Tamaño del texto, en porcentaje (100 = normal). */
  textoPct: number;
  /** Espacio entre el borde de la etiqueta y su contenido, en mm. */
  margenMm: number;
  /** Rollo: cortar después de cada fila (si no, sale una tira continua con una línea punteada para cortar a mano). */
  cortarCadaFila: boolean;
}

export interface ConfigEtiquetas {
  formatoId: string;
  personalizado: FormatoPersonalizado;
  opciones: OpcionesEtiqueta;
}

export const CONFIG_INICIAL: ConfigEtiquetas = {
  formatoId: FORMATOS[0].id,
  personalizado: { tipo: 'rollo', papel: 80, ancho: 72, alto: 30, columnas: 1 },
  opciones: { conPrecio: true, conNombre: true, textoPct: 100, margenMm: 1.5, cortarCadaFila: true },
};

const CLAVE_CONFIG = 'kipi_etiquetas_config';

const entre = (v: unknown, min: number, max: number, defecto: number): number => {
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : defecto;
};

/** Configuración guardada en este equipo (cada caja suele tener su propia impresora). Valida lo leído. */
export const cargarConfig = (): ConfigEtiquetas => {
  try {
    const crudo = JSON.parse(localStorage.getItem(CLAVE_CONFIG) ?? 'null') as Partial<ConfigEtiquetas> | null;
    if (!crudo) return CONFIG_INICIAL;
    const p = (crudo.personalizado ?? {}) as Partial<FormatoPersonalizado>;
    const o = (crudo.opciones ?? {}) as Partial<OpcionesEtiqueta>;
    const base = CONFIG_INICIAL;
    const formatoValido = crudo.formatoId === ID_PERSONALIZADO || FORMATOS.some((f) => f.id === crudo.formatoId);
    return {
      formatoId: formatoValido ? (crudo.formatoId as string) : base.formatoId,
      personalizado: {
        tipo: p.tipo === 'etiqueta' ? 'etiqueta' : 'rollo',
        papel: entre(p.papel, 40, 120, base.personalizado.papel),
        ancho: entre(p.ancho, 20, 120, base.personalizado.ancho),
        alto: entre(p.alto, 10, 150, base.personalizado.alto),
        columnas: Math.round(entre(p.columnas, 1, 6, 1)),
      },
      opciones: {
        conPrecio: o.conPrecio !== false,
        conNombre: o.conNombre !== false,
        textoPct: entre(o.textoPct, 70, 150, 100),
        margenMm: entre(o.margenMm, 0, 6, 1.5),
        cortarCadaFila: o.cortarCadaFila !== false,
      },
    };
  } catch {
    return CONFIG_INICIAL;
  }
};

export const guardarConfig = (c: ConfigEtiquetas) => {
  try {
    localStorage.setItem(CLAVE_CONFIG, JSON.stringify(c));
  } catch {
    // sin almacenamiento: se usa la configuración inicial la próxima vez
  }
};

/** El formato elegido (de la lista o el personalizado) ya como medidas. */
export const resolverFormato = (c: ConfigEtiquetas): FormatoEtiqueta => {
  if (c.formatoId === ID_PERSONALIZADO) {
    const p = c.personalizado;
    return { id: ID_PERSONALIZADO, nombre: 'Personalizado', tipo: p.tipo, ancho: p.ancho, alto: p.alto, columnas: p.tipo === 'rollo' ? p.columnas : 1, papel: p.tipo === 'rollo' ? p.papel : p.ancho };
  }
  return FORMATOS.find((f) => f.id === c.formatoId) ?? FORMATOS[0];
};

/** Problema de medidas que impediría imprimir bien, o null. */
export const problemaFormato = (f: FormatoEtiqueta): string | null => {
  if (f.tipo === 'rollo' && f.papel && f.columnas * f.ancho > f.papel + 0.01) {
    return `No caben ${f.columnas} etiquetas de ${f.ancho} mm en un papel de ${f.papel} mm. Reduce el ancho o las etiquetas por fila.`;
  }
  return null;
};

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
export const formatoPesos = (n: number) => '$' + Math.round(n).toLocaleString('es-CL');

/** EAN-13 válido (13 dígitos con dígito verificador correcto). */
const esEan13 = (c: string) => {
  if (!/^\d{13}$/.test(c)) return false;
  let suma = 0;
  for (let i = 0; i < 12; i++) suma += Number(c[i]) * (i % 2 === 0 ? 1 : 3);
  return (10 - (suma % 10)) % 10 === Number(c[12]);
};

/** SVG del código de barras (EAN-13 si corresponde, si no CODE128), o null si el código no se puede dibujar. */
export const svgCodigo = (codigo: string, altoBarras: number): string | null => {
  const limpio = codigo.trim();
  if (!limpio) return null;
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  try {
    JsBarcode(svg, limpio, {
      format: esEan13(limpio) ? 'EAN13' : 'CODE128',
      displayValue: true, fontSize: 12, height: altoBarras, margin: 0, width: 2, textMargin: 1,
    });
  } catch {
    return null;
  }
  svg.setAttribute('style', 'width:100%;height:auto;max-height:100%');
  svg.removeAttribute('width');
  svg.removeAttribute('height');
  return svg.outerHTML;
};

const htmlEtiqueta = (it: ItemEtiqueta, f: FormatoEtiqueta, o: OpcionesEtiqueta) => {
  const barras = svgCodigo(it.codigo, f.alto >= 30 ? 40 : 30);
  return '<div class="et">' +
    (o.conNombre ? `<div class="nom">${esc(it.nombre)}</div>` : '') +
    `<div class="bar">${barras ?? `<span class="sin">${esc(it.codigo || 'Sin código')}</span>`}</div>` +
    (o.conPrecio ? `<div class="pre">${formatoPesos(it.precio)}</div>` : '') + '</div>';
};

/** Páginas (HTML) con las etiquetas ya repartidas según el tipo de papel. */
const armarCuerpo = (etiquetas: string[], f: FormatoEtiqueta): string => {
  if (f.tipo === 'hoja') {
    const porPagina = f.columnas * (f.filas ?? 1);
    const paginas: string[] = [];
    for (let i = 0; i < etiquetas.length; i += porPagina) paginas.push(`<div class="hoja">${etiquetas.slice(i, i + porPagina).join('')}</div>`);
    return paginas.join('');
  }
  if (f.tipo === 'rollo') {
    const filas: string[] = [];
    for (let i = 0; i < etiquetas.length; i += f.columnas) filas.push(`<div class="fila">${etiquetas.slice(i, i + f.columnas).join('')}</div>`);
    return filas.join('');
  }
  return etiquetas.join('');
};

const armarCss = (f: FormatoEtiqueta, o: OpcionesEtiqueta, vistaPrevia: boolean): string => {
  const k = o.textoPct / 100;
  const m = o.margenMm;
  let pagina = '';
  if (f.tipo === 'hoja') {
    pagina = `${vistaPrevia ? '' : '@page{size:A4;margin:10mm 0}'}.hoja{display:grid;grid-template-columns:repeat(${f.columnas},${f.ancho}mm);grid-auto-rows:${f.alto}mm;justify-content:center;page-break-after:always}`;
  } else if (f.tipo === 'rollo') {
    const papel = f.papel ?? f.ancho * f.columnas;
    pagina = `${vistaPrevia ? '' : `@page{size:${papel}mm auto;margin:0}`}` +
      `.fila{width:${papel}mm;display:grid;grid-template-columns:repeat(${f.columnas},${f.ancho}mm);justify-content:center}` +
      (o.cortarCadaFila ? '.fila{page-break-after:always}.fila:last-child{page-break-after:auto}' : '.fila{border-bottom:.2mm dashed #888}');
  } else {
    pagina = `${vistaPrevia ? '' : `@page{size:${f.ancho}mm ${f.alto}mm;margin:0}`}.et{page-break-after:always}.et:last-child{page-break-after:auto}`;
  }
  return `${pagina}
    *{box-sizing:border-box}body{margin:0;font-family:Arial,sans-serif;color:#000${vistaPrevia ? ';overflow:hidden' : ''}}
    .et{width:${f.ancho}mm;height:${f.alto}mm;padding:${m}mm ${m + 0.5}mm;overflow:hidden;display:flex;flex-direction:column;align-items:center;justify-content:space-between;text-align:center}
    .nom{font-size:${(8 * k).toFixed(1)}pt;font-weight:bold;line-height:1.1;max-height:2.3em;overflow:hidden;width:100%}
    .bar{flex:1;min-height:0;width:100%;display:flex;align-items:center;justify-content:center;padding:.5mm 0}
    .bar svg{max-height:100%}.sin{font-size:${(9 * k).toFixed(1)}pt}.pre{font-size:${(12 * k).toFixed(1)}pt;font-weight:bold}`;
};

const documento = (items: ItemEtiqueta[], f: FormatoEtiqueta, o: OpcionesEtiqueta, vistaPrevia: boolean): { html: string; cantidad: number } => {
  const etiquetas: string[] = [];
  for (const it of items) for (let i = 0; i < Math.max(1, Math.min(500, it.copias)); i++) etiquetas.push(htmlEtiqueta(it, f, o));
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>Etiquetas</title><style>${armarCss(f, o, vistaPrevia)}</style></head><body>${armarCuerpo(etiquetas, f)}</body></html>`;
  return { html, cantidad: etiquetas.length };
};

/** Medidas (mm) del recuadro que ocupa la vista previa: una fila de etiquetas. */
export const medidasVistaPrevia = (f: FormatoEtiqueta): { ancho: number; alto: number } =>
  f.tipo === 'rollo' ? { ancho: f.papel ?? f.ancho * f.columnas, alto: f.alto } : { ancho: f.ancho, alto: f.alto };

/** HTML de una sola fila de etiquetas (sin reglas de página) para mostrar cómo quedará. */
export const htmlVistaPrevia = (item: ItemEtiqueta, f: FormatoEtiqueta, o: OpcionesEtiqueta): string => {
  const copias = f.tipo === 'rollo' ? f.columnas : 1;
  return documento([{ ...item, copias }], f, o, true).html;
};

/** Abre el cuadro de impresión con las etiquetas. Devuelve cuántas se generaron. */
export const imprimirEtiquetas = (items: ItemEtiqueta[], f: FormatoEtiqueta, o: OpcionesEtiqueta): number => {
  const { html, cantidad } = documento(items, f, o, false);
  if (!cantidad) return 0;

  const iframe = document.createElement('iframe');
  iframe.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0';
  document.body.appendChild(iframe);
  const doc = iframe.contentDocument;
  if (!doc || !iframe.contentWindow) { iframe.remove(); return 0; }
  doc.open(); doc.write(html); doc.close();
  setTimeout(() => {
    iframe.contentWindow?.focus();
    iframe.contentWindow?.print();
    setTimeout(() => iframe.remove(), 60_000);
  }, 300);
  return cantidad;
};
