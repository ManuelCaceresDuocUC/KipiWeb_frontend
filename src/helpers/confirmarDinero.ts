import Swal from 'sweetalert2';

export type MetodoDinero = 'EFECTIVO' | 'TARJETA' | 'TRANSFERENCIA';

const clp = (n: number) => `$${Math.round(n).toLocaleString('es-CL')}`;
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));

const MONTO = 'font-size:1.25rem;font-weight:700;margin:6px 0 10px';
const TEXTO = 'color:#64748b;font-size:14px';

/**
 * Confirmación de un cobro (abono, pago de cuenta, etc.) según el método: el cajero debe verificar que el dinero
 * realmente entró antes de registrarlo. Devuelve true solo si confirma.
 */
export const confirmarCobro = async (o: { titulo: string; monto: number; metodo: MetodoDinero; detalle?: string }): Promise<boolean> => {
  const detalle = o.detalle ? `<p style="${TEXTO};margin-bottom:8px">${esc(o.detalle)}</p>` : '';
  const base = { icon: 'info' as const, showCancelButton: true, allowOutsideClick: false, confirmButtonColor: '#10B981', cancelButtonColor: '#EF4444' };

  if (o.metodo === 'TARJETA') {
    const r = await Swal.fire({
      ...base, title: o.titulo,
      html: `${detalle}<p style="${MONTO}">Monto a cobrar: ${clp(o.monto)}</p>
        <p style="${TEXTO}">Pase la tarjeta en la máquina física. Cuando la pantalla de la máquina indique <b>APROBADO</b>, confirme la operación aquí abajo.</p>`,
      confirmButtonText: '✓ Pago Aprobado en Máquina', cancelButtonText: '✕ Cancelar / Rechazado',
    });
    return r.isConfirmed;
  }
  if (o.metodo === 'TRANSFERENCIA') {
    const r = await Swal.fire({
      ...base, title: o.titulo,
      html: `${detalle}<p style="${MONTO}">Transferencia por ${clp(o.monto)}</p>
        <p style="${TEXTO}">Revisa la cuenta del negocio y confirma que la transferencia <b>ya llegó</b>. No la registres solo con el comprobante que muestra el cliente.</p>`,
      confirmButtonText: '✓ La transferencia ya llegó', cancelButtonText: 'Cancelar',
    });
    return r.isConfirmed;
  }
  const r = await Swal.fire({
    ...base, title: o.titulo,
    html: `${detalle}<p style="${MONTO}">Recibir ${clp(o.monto)} en efectivo</p>
      <p style="${TEXTO}">Confirma que ya tienes el dinero en la mano.</p>`,
    confirmButtonText: '✓ Efectivo recibido', cancelButtonText: 'Cancelar',
  });
  return r.isConfirmed;
};

/** Confirmación de un ingreso o retiro de efectivo de la caja. */
export const confirmarMovimientoCaja = async (o: { tipo: string; monto: number; motivo: string }): Promise<boolean> => {
  const retiro = o.tipo !== 'ingreso';
  const r = await Swal.fire({
    title: retiro ? 'Confirmar retiro de caja' : 'Confirmar ingreso a caja',
    icon: retiro ? 'warning' : 'info',
    html: `<p style="${MONTO}">${retiro ? 'Sale' : 'Entra'} ${clp(o.monto)} ${retiro ? 'de' : 'a'} la caja</p>
      <p style="${TEXTO}">Motivo: <b>${esc(o.motivo)}</b></p>
      <p style="${TEXTO};margin-top:8px">${retiro ? 'Saca el dinero de la caja solo después de confirmar.' : 'Pon el dinero en la caja después de confirmar.'}</p>`,
    showCancelButton: true, allowOutsideClick: false,
    confirmButtonText: retiro ? '✓ Registrar retiro' : '✓ Registrar ingreso', cancelButtonText: 'Cancelar',
    confirmButtonColor: retiro ? '#DC2626' : '#10B981', cancelButtonColor: '#64748B',
  });
  return r.isConfirmed;
};

/** Confirmación del fondo inicial al abrir la caja. */
export const confirmarApertura = async (monto: number): Promise<boolean> => {
  const r = await Swal.fire({
    title: 'Abrir caja', icon: 'question',
    html: `<p style="${MONTO}">Fondo inicial: ${clp(monto)}</p>
      <p style="${TEXTO}">Confirma que contaste el efectivo que hay en la caja y que es este monto.</p>`,
    showCancelButton: true, allowOutsideClick: false,
    confirmButtonText: '✓ Abrir caja', cancelButtonText: 'Corregir monto',
    confirmButtonColor: '#10B981', cancelButtonColor: '#64748B',
  });
  return r.isConfirmed;
};
