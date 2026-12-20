import { useState, useEffect } from 'react';
import { apiFetch, esErrorDeConexion, leerError } from '../helpers/apiFetch';
import { kvGuardar, kvLeer } from '../helpers/almacenOffline';
import { claveCaja } from '../helpers/session';
import { pendientesDeMiSesion } from '../helpers/colaVentas';
import { gavetaPorEvento } from '../helpers/gaveta';
import { confirmarApertura, confirmarMovimientoCaja } from '../helpers/confirmarDinero';
import Swal from 'sweetalert2';
import type { ResumenCaja } from '../types/ventas.types';

export const useCaja = () => {
  const [cargandoCaja, setCargandoCaja] = useState(true); 
  const [cajaAbierta, setCajaAbierta] = useState(false); 
  const [montoApertura, setMontoApertura] = useState('');

  const [showModalMovimiento, setShowModalMovimiento] = useState(false);
  const [tipoMovimiento, setTipoMovimiento] = useState<'ingreso' | 'retiro'>('retiro');
  const [montoMovimiento, setMontoMovimiento] = useState('');
  const [motivoMovimiento, setMotivoMovimiento] = useState('');

  const [showModalResumen, setShowModalResumen] = useState(false);
  const [datosResumen, setDatosResumen] = useState<ResumenCaja | null>(null);
  const [cargandoResumen, setCargandoResumen] = useState(false);

  const [showModalCierre, setShowModalCierre] = useState(false);
  const [efectivoFisicoDeclarado, setEfectivoFisicoDeclarado] = useState('');
  const [faseCierre, setFaseCierre] = useState<'declaracion' | 'resultado'>('declaracion');
  const [datosCierreCalculados, setDatosCierreCalculados] = useState<ResumenCaja | null>(null);
  const [cargandoCierre, setCargandoCierre] = useState(false);

  useEffect(() => {
    const verificarEstadoCaja = async () => {
      try {
        const response = await apiFetch(`${import.meta.env.VITE_API_URL}/caja/estado`);
        if (response.ok) {
          const data = await response.json();
          setCajaAbierta(data.abierta); 
          void kvGuardar(claveCaja(), { abierta: Boolean(data.abierta), guardadoEn: Date.now() });
        }
      } catch (error) {
        console.error("Error de conexión con el servidor:", error);
        if (esErrorDeConexion(error)) {
          // Sin conexión: se confía en el último estado conocido para no dejar la caja bloqueada
          const copia = await kvLeer<{ abierta: boolean }>(claveCaja());
          if (copia?.abierta) setCajaAbierta(true);
        }
      } finally {
        setCargandoCaja(false);
      }
    };
    verificarEstadoCaja();
  }, []); 

  useEffect(() => {
    const cierrePendienteStr = localStorage.getItem('cierrePendiente');
    if (cierrePendienteStr) {
      try {
        const cierrePendiente = JSON.parse(cierrePendienteStr);
        setEfectivoFisicoDeclarado(cierrePendiente.efectivoFisicoDeclarado);
        setDatosCierreCalculados(cierrePendiente.datosCierreCalculados);
        setFaseCierre(cierrePendiente.faseCierre);
        setShowModalCierre(true);
      } catch (error) {
        console.error("Error al leer el cierre pendiente", error);
      }
    }
  }, []);

  const handleAbrirCaja = async (e: React.FormEvent) => {
    e.preventDefault();
    if (montoApertura.trim() === '') return;
    const fondo = Number(montoApertura);
    if (!Number.isFinite(fondo) || fondo < 0) {
      Swal.fire('Monto inválido', 'Indica el efectivo inicial de la caja (puede ser 0).', 'warning');
      return;
    }
    if (!(await confirmarApertura(fondo))) return;

    setCargandoCaja(true);
    try {
      const response = await apiFetch(`${import.meta.env.VITE_API_URL}/caja/abrir`, {
        method: 'POST',
        body: JSON.stringify({ montoInicial: Number(montoApertura) })
      });
      if (!response.ok) throw new Error(await leerError(response, 'Error al procesar la apertura de caja'));
      setCajaAbierta(true);
      void kvGuardar(claveCaja(), { abierta: true, guardadoEn: Date.now() });
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Error desconocido';
      Swal.fire('Error', 'No fue posible abrir la caja: ' + errorMessage, 'error');
    } finally {
      setCargandoCaja(false);
    }
  };

  const handleCerrarCaja = async () => {
    // Las ventas guardadas sin conexión deben llegar al servidor ANTES del cierre, o el turno cuadraría mal
    const sinEnviar = await pendientesDeMiSesion();
    if (sinEnviar.length > 0) {
      Swal.fire(
        'Hay ventas sin enviar',
        `Tienes ${sinEnviar.length} venta(s) guardadas sin conexión que aún no llegan a KIPI. Espera a que se envíen (botón "Enviar ahora" en la barra superior) y luego cierra el turno.`,
        'warning',
      );
      return;
    }
    setCargandoCierre(true);
    try {
      const response = await apiFetch(`${import.meta.env.VITE_API_URL}/caja/resumen`);
      if (!response.ok) throw new Error(await leerError(response, "No fue posible obtener la información financiera para el cierre"));
      
      const data = await response.json();
      setDatosCierreCalculados(data);
      setEfectivoFisicoDeclarado('');
      setFaseCierre('declaracion');
      setShowModalCierre(true);
    } catch (error) {
      Swal.fire('Error', 'No se pudo iniciar el proceso de cierre de turno: ' + (error instanceof Error ? error.message : ''), 'error');
    } finally {
      setCargandoCierre(false);
    }
  };

  const handleRegistrarMovimiento = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!montoMovimiento || !motivoMovimiento) return;
    const montoMov = Number(montoMovimiento);
    if (!Number.isFinite(montoMov) || montoMov <= 0) {
      Swal.fire('Monto inválido', 'Indica un monto mayor que cero.', 'warning');
      return;
    }
    if (!(await confirmarMovimientoCaja({ tipo: tipoMovimiento, monto: montoMov, motivo: motivoMovimiento.trim() }))) return;

    try {
      const response = await apiFetch(`${import.meta.env.VITE_API_URL}/caja/movimiento`, {
        method: 'POST',
        body: JSON.stringify({ tipo: tipoMovimiento, monto: Number(montoMovimiento), motivo: motivoMovimiento })
      });

      if (!response.ok) throw new Error(await leerError(response, "Error en la comunicación al registrar el movimiento"));

      void gavetaPorEvento({ tipo: tipoMovimiento, monto: Number(montoMovimiento), motivo: motivoMovimiento }); // abre la gaveta (puente) o imprime el comprobante (por impresión)
      Swal.fire('Operación Registrada', `El ${tipoMovimiento === 'ingreso' ? 'ingreso' : 'retiro'} ha sido registrado correctamente en el sistema.`, 'success');
      setShowModalMovimiento(false);
      setMontoMovimiento('');
      setMotivoMovimiento('');
    } catch (error) {
      Swal.fire('Error', error instanceof Error ? error.message : "Error desconocido al procesar la solicitud", 'error');
    }
  };

  const handleVerResumen = async () => {
    setShowModalResumen(true);
    setCargandoResumen(true);
    try {
      const response = await apiFetch(`${import.meta.env.VITE_API_URL}/caja/resumen`);
      if (response.ok) {
        const data = await response.json();
        setDatosResumen(data);
      } else {
        throw new Error(await leerError(response, "No fue posible consultar el resumen financiero"));
      }
    } catch {
      // Nunca se muestran cifras inventadas: si falla, se cierra el modal y se avisa
      setDatosResumen(null);
      setShowModalResumen(false);
      Swal.fire('Error', 'No fue posible consultar el resumen de caja. Inténtalo nuevamente.', 'error');
    } finally {
      setCargandoResumen(false);
    }
  };

  const handleProcesarDeclaracion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (efectivoFisicoDeclarado.trim() === '' || Number(efectivoFisicoDeclarado) < 0) return;
    
    const confirmacion = await Swal.fire({
      title: '¿Confirmar declaración de caja?',
      html: `Ha declarado un monto físico en efectivo de <b>$${Number(efectivoFisicoDeclarado).toLocaleString('es-CL')}</b>.<br/><br/>Esta cifra no podrá ser editada posteriormente para efectos de auditoría.`,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonColor: '#1E293B',
      cancelButtonColor: '#64748B',
      confirmButtonText: 'Confirmar Monto',
      cancelButtonText: 'Revisar'
    });

    if (confirmacion.isConfirmed) {
      setFaseCierre('resultado');
      localStorage.setItem('cierrePendiente', JSON.stringify({
        faseCierre: 'resultado', efectivoFisicoDeclarado, datosCierreCalculados
      }));
    }
  };

  const handleConfirmarCierreFinal = async () => {
    if (!datosCierreCalculados) return;

    const confirmacion = await Swal.fire({
      title: '¿Finalizar y Cerrar Turno?',
      text: 'Al confirmar, se guardará el registro de cuadratura y se cerrará su sesión operativa de caja.',
      icon: 'question',
      showCancelButton: true,
      confirmButtonColor: '#1E293B',
      cancelButtonColor: '#64748B',
      confirmButtonText: 'Finalizar Turno',
      cancelButtonText: 'Cancelar'
    });

    if (!confirmacion.isConfirmed) return;

    const fisicoDeclarado = Number(efectivoFisicoDeclarado);

    setCargandoCaja(true);
    setShowModalCierre(false);

    try {
      const response = await apiFetch(`${import.meta.env.VITE_API_URL}/caja/cerrar`, {
        method: 'POST',
        // El servidor calcula el total esperado y la diferencia; el cajero solo declara el efectivo contado
        body: JSON.stringify({ totalRealFisico: fisicoDeclarado })
      });

      if (!response.ok) throw new Error(await leerError(response, 'Error en la respuesta del servidor'));
      
      setCajaAbierta(false);
      void kvGuardar(claveCaja(), { abierta: false, guardadoEn: Date.now() });
      setMontoApertura('');
      localStorage.removeItem('cierrePendiente');
      Swal.fire('Turno Finalizado', 'El cierre operativo y la respectiva cuadratura han sido almacenados correctamente. El resumen se enviará por correo a los administradores.', 'success');
    } catch (error) {
      Swal.fire('Error en Cierre Operativo', error instanceof Error ? error.message : 'Error desconocido al registrar el cierre', 'error');
      setShowModalCierre(true);
    } finally {
      setCargandoCaja(false);
    }
  };

  return {
    cargandoCaja, cajaAbierta, montoApertura, setMontoApertura,
    showModalMovimiento, setShowModalMovimiento, tipoMovimiento, setTipoMovimiento,
    montoMovimiento, setMontoMovimiento, motivoMovimiento, setMotivoMovimiento,
    showModalResumen, setShowModalResumen, datosResumen, cargandoResumen,
    showModalCierre, setShowModalCierre, efectivoFisicoDeclarado, setEfectivoFisicoDeclarado,
    faseCierre, setFaseCierre, datosCierreCalculados, cargandoCierre,
    handleAbrirCaja, handleCerrarCaja, handleRegistrarMovimiento, handleVerResumen,
    handleProcesarDeclaracion, handleConfirmarCierreFinal
  };
};