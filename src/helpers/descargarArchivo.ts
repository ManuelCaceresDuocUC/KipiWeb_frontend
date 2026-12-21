/** Descarga un texto o un Blob como archivo desde el navegador. */
export const descargarTexto = (contenido: string | Blob, nombre: string, tipo = 'text/csv;charset=utf-8') => {
  const blob = contenido instanceof Blob ? contenido : new Blob([contenido], { type: tipo });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = nombre;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
};
