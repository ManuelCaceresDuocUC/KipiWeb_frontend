import { useInventario, type Producto } from '../hooks/useInventario';
import { errorCantidad, errorMonto, errorTexto, filtrarCodigo, filtrarDecimal, limpiarTexto, soloDigitos } from '../helpers/validaciones';
import { useCallback, useEffect, useRef, useState } from 'react';
import Swal from 'sweetalert2';
import { LectorCamara } from '../components/LectorCamara';
import { useNavigate } from 'react-router-dom'; 
import { apiFetch, leerError } from '../helpers/apiFetch';
import { PanelStockSucursal } from '../components/PanelStockSucursal';
import { ModalImportarProductos } from '../components/ModalImportarProductos';
import { ModalEtiquetas } from '../components/ModalEtiquetas';
import { ModalCatalogo } from '../components/ModalCatalogo';
import { PanelAvisosProductos } from '../components/PanelAvisosProductos';
import { ATRIBUCION_CATALOGO, buscarCodigoCatalogo, urlImagenGuardada } from '../helpers/catalogo';
import { MiniaturaProducto } from '../components/MiniaturaProducto';

interface ItemRecetaLocal {
  insumoId: number;
  cantidad: number;
  descripcion?: string;
}

interface Categoria {
  id: number;
  nombre: string;
}

export const Inventario = () => {
  const navigate = useNavigate(); 
  const usuarioRol = (localStorage.getItem('usuarioRol') || 'vendedor').toLowerCase().trim(); 

  useEffect(() => {
    if (usuarioRol !== 'admin') {
      Swal.fire({
        icon: 'info',
        title: 'Acceso Restringido',
        text: 'Esta sección contiene información confidencial y es de acceso exclusivo para administradores. Será redirigido al panel principal.',
        confirmButtonColor: '#1E293B',
        confirmButtonText: 'Entendido',
        allowOutsideClick: false,
        allowEscapeKey: false
      }).then(() => {
        navigate('/home'); 
      });
    }
  }, [usuarioRol, navigate]);

  const { 
    productos,
    eliminarProducto,
    agregarProducto,
    editarProducto,
    obtenerStockVisual,
    productosFiltrados,
    busqueda,
    setBusqueda,
    sucursalId,
    setSucursalId,
    cargarProductos,
  } = useInventario();

  const productosRef = useRef<Producto[]>([]);

  // Refs para capturar el lector de código de barras físico
  const bufferRef = useRef<string>('');
  const lastKeyTimeRef = useRef<number>(0);

  useEffect(() => {
    productosRef.current = productos;
  }, [productos]);

  const [categorias, setCategorias] = useState<Categoria[]>([]);
  
  useEffect(() => {
    if (usuarioRol !== 'admin') return; 

    const cargarCategorias = async () => {
      try {
        const response = await apiFetch(`${import.meta.env.VITE_API_URL}/categorias`);
        
        if (response.ok) {
          const data = await response.json();
          const listaCategorias = Array.isArray(data) ? data : (data.content || []);
          setCategorias(listaCategorias);
        }
      } catch (error) {
        console.error("Error al cargar las categorías:", error);
      }
    };

    cargarCategorias();
  }, [usuarioRol]);

  const [showModalProducto, setShowModalProducto] = useState(false);
  const [showImportar, setShowImportar] = useState(false);
  const [showCatalogo, setShowCatalogo] = useState(false);
  const [sugeridoCatalogo, setSugeridoCatalogo] = useState(false);
  const [showEtiquetas, setShowEtiquetas] = useState(false);
  const [editandoId, setEditandoId] = useState<number | null>(null);
  const [guardando, setGuardando] = useState(false);
  
  const [mostrarCamaraBusqueda, setMostrarCamaraBusqueda] = useState(false);
  const [mostrarCamaraFormulario, setMostrarCamaraFormulario] = useState(false);
  
  const [form, setForm] = useState({
    codigoBarras: '',
    descripcion: '',
    precio: '',
    stock: '',
    costo: '',
    stockCritico: '',
    esInsumo: false,
    unidadMedida: 'UN',
    pesable: false,
    categoriaId: '' as number | '' 
  });

  const [listaIngredientesSeleccionados, setListaIngredientesSeleccionados] = useState<ItemRecetaLocal[]>([]);
  const [nuevoIngrediente, setNuevoIngrediente] = useState({ insumoId: 0, cantidad: 0, descripcion: '' });

  const [filtroTipo, setFiltroTipo] = useState<'todos' | 'venta' | 'insumos'>('todos');
  const [soloCritico, setSoloCritico] = useState(false);
  const [filtroCategoria, setFiltroCategoria] = useState<number | 'todas'>('todas');

  const productosFinales = productosFiltrados.filter(producto => {
    if (filtroTipo === 'venta' && producto.esInsumo) return false;
    if (filtroTipo === 'insumos' && !producto.esInsumo) return false;
    if (soloCritico) {
      const stockVisual = obtenerStockVisual(producto);
      if (stockVisual > producto.stockCritico) return false;
    }
    if (filtroCategoria !== 'todas') {
      if (producto.categoria?.id !== filtroCategoria) return false;
    }
    return true;
  });

  // 1. Manejo de stock declarado ANTES de ser referenciado
  const manejarEntradaStock = useCallback(async (producto: Producto) => {
    const { value: datos } = await Swal.fire<{ tipo: string; cantidad: number; motivo: string }>({
      title: `Stock: ${producto.descripcion}`,
      html:
        `<p style="font-size:13px;color:#64748B;margin-bottom:8px">Stock actual en esta sucursal: <b>${producto.stock} ${producto.unidadMedida}</b></p>` +
        `<select id="sw-tipo" class="swal2-select" style="width:90%;margin:6px auto">` +
        `<option value="ENTRADA">Entrada (compra / reposición)</option>` +
        `<option value="MERMA">Merma (pérdida, vencimiento)</option>` +
        `<option value="AJUSTE">Conteo físico (fijar stock real)</option>` +
        `</select>` +
        `<input id="sw-cant" type="number" step="0.01" min="0" class="swal2-input" placeholder="Cantidad (${producto.unidadMedida})">` +
        `<input id="sw-motivo" class="swal2-input" placeholder="Motivo (obligatorio en merma y conteo)">`,
      focusConfirm: false,
      showCancelButton: true,
      confirmButtonColor: '#1E293B',
      cancelButtonColor: '#64748B',
      confirmButtonText: 'Aplicar',
      cancelButtonText: 'Cancelar',
      preConfirm: () => {
        const tipo = (document.getElementById('sw-tipo') as HTMLSelectElement).value;
        const cantidadTxt = (document.getElementById('sw-cant') as HTMLInputElement).value;
        const motivo = (document.getElementById('sw-motivo') as HTMLInputElement).value.trim();
        const cantidad = Number(cantidadTxt);
        if (cantidadTxt === '' || isNaN(cantidad) || cantidad < 0 || (tipo !== 'AJUSTE' && cantidad === 0)) {
          Swal.showValidationMessage('Ingresa una cantidad válida.');
          return undefined;
        }
        if ((tipo === 'MERMA' || tipo === 'AJUSTE') && motivo === '') {
          Swal.showValidationMessage('El motivo es obligatorio para mermas y conteos físicos.');
          return undefined;
        }
        return { tipo, cantidad, motivo };
      },
    });

    if (!datos) return;

    try {
      const res = await apiFetch(`${import.meta.env.VITE_API_URL}/inventario/movimientos`, {
        method: 'POST',
        body: JSON.stringify({
          productoId: producto.id,
          tipo: datos.tipo,
          cantidad: datos.cantidad,
          motivo: datos.motivo || null,
          sucursalId: sucursalId,
        }),
      });
      if (!res.ok) throw new Error(await leerError(res, 'No se pudo registrar el movimiento'));
      const r = await res.json();
      await cargarProductos(sucursalId);
      Swal.fire('Registrado', `Nuevo stock de ${producto.descripcion}: ${r.stock} ${producto.unidadMedida}.`, 'success');
    } catch (err) {
      Swal.fire('Error', err instanceof Error ? err.message : 'No se pudo registrar el movimiento.', 'error');
    }
  }, [sucursalId, cargarProductos]);

  /** Si el código está en el catálogo compartido y el nombre está vacío, lo sugiere (el usuario puede cambiarlo). */
  const sugerirDesdeCatalogo = useCallback(async (codigo: string) => {
    const r = await buscarCodigoCatalogo(codigo);
    if (!r?.catalogo) return;
    setForm((f) => (f.codigoBarras.trim() === codigo.trim() && !f.descripcion.trim()
      ? { ...f, descripcion: r.catalogo!.descripcionSugerida }
      : f));
    setSugeridoCatalogo(true);
  }, []);

  // 2. Procesador envuelto en useCallback para mantener la referencia estable
  const procesarCodigoEscaneadoBusqueda = useCallback((codigo: string) => {
    setMostrarCamaraBusqueda(false);
    setBusqueda(''); 

    const productoEncontrado = productosRef.current.find(
      p => p.codigoBarras === codigo || p.id.toString() === codigo
    );
    
    if (productoEncontrado) {
      manejarEntradaStock(productoEncontrado);
    } else {
      setEditandoId(null);
      setListaIngredientesSeleccionados([]);

      setForm({
        codigoBarras: codigo,
        descripcion: '',
        precio: '',
        stock: '',
        costo: '',
        stockCritico: '',
        esInsumo: false,
        unidadMedida: 'UN',
        pesable: false,
        categoriaId: ''
      });

      setSugeridoCatalogo(false);
      setShowModalProducto(true);
      void sugerirDesdeCatalogo(codigo);

      const Toast = Swal.mixin({ toast: true, position: 'top-end', showConfirmButton: false, timer: 2000 });
      Toast.fire({ icon: 'info', title: 'Código no registrado: Abriendo nuevo producto' });
    }
  }, [manejarEntradaStock, setBusqueda, sugerirDesdeCatalogo]);

  // 3. Listener global con sus dependencias completas
  useEffect(() => {
    const manejarEscaneoGlobal = (e: KeyboardEvent) => {
      if (showModalProducto || mostrarCamaraBusqueda || mostrarCamaraFormulario) return;

      const target = e.target as HTMLElement;
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) {
        return;
      }

      const ahora = Date.now();
      if (ahora - lastKeyTimeRef.current > 100) {
        bufferRef.current = '';
      }
      lastKeyTimeRef.current = ahora;

      if (e.key === 'Enter') {
        if (bufferRef.current.trim().length > 0) {
          e.preventDefault();
          procesarCodigoEscaneadoBusqueda(bufferRef.current.trim());
          bufferRef.current = '';
        }
      } else if (e.key.length === 1) {
        bufferRef.current += e.key;
      }
    };

    window.addEventListener('keydown', manejarEscaneoGlobal);
    return () => window.removeEventListener('keydown', manejarEscaneoGlobal);
  }, [showModalProducto, mostrarCamaraBusqueda, mostrarCamaraFormulario, procesarCodigoEscaneadoBusqueda]);

  const procesarCodigoEscaneadoFormulario = (codigo: string) => {
    setMostrarCamaraFormulario(false);
    setForm(prev => ({ ...prev, codigoBarras: codigo }));
    if (!editandoId) void sugerirDesdeCatalogo(codigo);
    
    const Toast = Swal.mixin({ toast: true, position: 'top-end', showConfirmButton: false, timer: 1200 });
    Toast.fire({ icon: 'success', title: 'Código capturado correctamente' });
  };

  const agregarIngredienteALista = () => {
    if (nuevoIngrediente.insumoId === 0 || nuevoIngrediente.cantidad <= 0) {
      return Swal.fire("Atención", "Debe seleccionar un insumo e ingresar una cantidad válida.", "warning");
    }
    setListaIngredientesSeleccionados(prev => [...prev, { ...nuevoIngrediente }]);
    setNuevoIngrediente({ insumoId: 0, cantidad: 0, descripcion: '' });
  };

  const quitarIngredienteDeLista = (id: number) => {
    setListaIngredientesSeleccionados(prev => prev.filter(item => item.insumoId !== id));
  };

  const abrirEdicion = (producto: Producto) => {
    setForm({
      codigoBarras: producto.codigoBarras || '',
      descripcion: producto.descripcion,
      precio: producto.precio.toString(),
      stock: producto.stock.toString(),
      costo: producto.costo != null ? producto.costo.toString() : '',
      stockCritico: producto.stockCritico.toString(),
      esInsumo: producto.esInsumo ?? true,
      unidadMedida: producto.unidadMedida,
      pesable: Boolean(producto.pesable),
      categoriaId: producto.categoria?.id || ''
    });
    
    if (producto.receta) {
      setListaIngredientesSeleccionados(producto.receta.map(r => ({
        insumoId: r.insumo.id,
        cantidad: r.cantidadUsada,
        descripcion: r.insumo.descripcion
      })));
    }
    setEditandoId(producto.id);
    setShowModalProducto(true);
  };

  const cerrarModal = () => {
    setShowModalProducto(false);
    setEditandoId(null);
    setListaIngredientesSeleccionados([]);
    setForm({ 
      codigoBarras: '', descripcion: '', precio: '', stock: '', costo: '',
      stockCritico: '', esInsumo: false, unidadMedida: 'UN', pesable: false, categoriaId: ''
    });
  };

  // Escape cierra el formulario
  useEffect(() => {
    if (!showModalProducto) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') cerrarModal(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [showModalProducto]);

  // Sin código: el servidor asigna un código interno propio (EAN-13, rango de uso en tienda)
  const asignarCodigosInternos = async () => {
    const prov = productos.filter((p) => (p.codigoBarras ?? '').startsWith('PROV-')).length;
    const sin = productos.filter((p) => !(p.codigoBarras ?? '').trim()).length;
    const r = await Swal.fire({
      icon: 'question', title: 'Asignar códigos internos',
      html: `<div style="text-align:left;font-size:14px">Se les creará un código de barras propio (EAN-13) a los productos que no tienen uno (${sin}).` +
        (prov ? `<br><br><label><input type="checkbox" id="chk-prov"> También reemplazar los ${prov} códigos provisionales antiguos (PROV-…)</label>` : '') +
        '<br><br>Después puedes imprimir las etiquetas.</div>',
      showCancelButton: true, confirmButtonText: 'Asignar', cancelButtonText: 'Cancelar',
      preConfirm: () => (document.getElementById('chk-prov') as HTMLInputElement | null)?.checked ?? false,
    });
    if (!r.isConfirmed) return;
    try {
      const res = await apiFetch(`${import.meta.env.VITE_API_URL}/productos/asignar-codigos`, { method: 'POST', body: JSON.stringify({ incluirProvisionales: r.value === true }) });
      if (!res.ok) throw new Error(await leerError(res, 'No se pudieron asignar los códigos.'));
      const d = await res.json();
      await cargarProductos(sucursalId);
      Swal.fire('Listo', `Se asignaron ${d.asignados} códigos.`, 'success');
    } catch (e) {
      Swal.fire('Error', e instanceof Error ? e.message : 'No se pudieron asignar los códigos.', 'error');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (guardando) return;
    const admiteDecimales = form.pesable || form.unidadMedida !== 'UN';
    const problema =
      errorTexto(form.descripcion, 'El nombre', 2, 150) ??
      (form.precio === '' ? 'El precio es obligatorio.' : null) ??
      errorMonto(form.precio, 'El precio') ??
      (editandoId ? null : errorCantidad(form.stock, 'El stock', admiteDecimales)) ??
      (form.stockCritico === '' ? 'El límite de stock crítico es obligatorio.' : null) ??
      errorCantidad(form.stockCritico, 'El stock crítico', true) ??
      errorMonto(form.costo, 'El costo', false) ??
      (form.codigoBarras.trim() && !/^[A-Za-z0-9._\-/]{1,50}$/.test(form.codigoBarras.trim()) ? 'El código solo puede tener letras, números y . _ - /' : null);
    if (problema) return Swal.fire('Revisa el formulario', problema, 'warning');

    const codigoFinal = form.codigoBarras.trim();

    const categoriaSeleccionada = form.categoriaId 
      ? categorias.find(c => Number(c.id) === Number(form.categoriaId))
      : null;

    const datosProducto = {
      descripcion: limpiarTexto(form.descripcion),
      precio: Math.round(Number(form.precio)),
      stock: Number(form.stock),
      costo: form.costo === '' ? null : Number(form.costo),
      stockCritico: Number(form.stockCritico),
      esInsumo: form.esInsumo,
      unidadMedida: form.unidadMedida,
      pesable: !form.esInsumo && form.pesable,
      codigoBarras: codigoFinal,
      categoria: categoriaSeleccionada ? { id: categoriaSeleccionada.id, nombre: categoriaSeleccionada.nombre } : undefined
    };

    setGuardando(true);
    try {
      if (editandoId) {
        await editarProducto(editandoId, datosProducto);
      } else {
        const ingredientesParaEnviar = !form.esInsumo 
          ? listaIngredientesSeleccionados.map(i => ({ insumoId: i.insumoId, cantidad: i.cantidad })) 
          : [];
        await agregarProducto(datosProducto, ingredientesParaEnviar);
      }
      cerrarModal();
    } finally {
      setGuardando(false);
    }
  };

  if (usuarioRol !== 'admin') return null;

  return (
    <div className='flex flex-col items-center font-sans text-slate-800'>
      <div className="w-full max-w-6xl mb-8 border-b border-slate-200 pb-4">
        <h1 className='text-3xl font-semibold text-slate-900 tracking-tight'>Gestión de Inventario</h1>
        <p className="text-slate-500 text-sm mt-1">Control de stock, insumos y productos para venta.</p>
      </div>

      <PanelStockSucursal sucursalId={sucursalId} onCambiarSucursal={setSucursalId} />

      <div className='w-full max-w-6xl mb-6 space-y-4'>
        <div className="flex flex-col sm:flex-row gap-3">
          <input 
            type="text"
            aria-label="Buscar producto"
            placeholder='Buscar por código o descripción...'
            className='w-full p-2.5 rounded border border-slate-300 shadow-sm outline-none text-sm focus:border-slate-500 bg-white'
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                if (busqueda.trim() !== '') procesarCodigoEscaneadoBusqueda(busqueda.trim());
              }
            }}
          />
          
          <button 
            onClick={() => setMostrarCamaraBusqueda(true)}
            className="bg-slate-800 hover:bg-slate-900 text-white px-5 rounded font-medium text-sm transition-colors whitespace-nowrap shadow-sm"
          >
             Escanear
          </button>
          
          <select 
            className="w-full sm:w-64 p-2.5 rounded border border-slate-300 shadow-sm outline-none text-sm focus:border-slate-500 bg-white cursor-pointer"
            value={filtroCategoria}
            onChange={(e) => setFiltroCategoria(e.target.value === 'todas' ? 'todas' : Number(e.target.value))}
          >
            <option value="todas">Todas las Categorías</option>
            {categorias.map(c => (
              <option key={c.id} value={c.id}>{c.nombre}</option>
            ))}
          </select>
        </div>
        
        <div className='flex flex-col md:flex-row justify-between items-center bg-white p-2.5 rounded shadow-sm border border-slate-200'>
          <div className="flex bg-slate-100 p-1 rounded w-full md:w-auto text-sm">
            <button onClick={() => setFiltroTipo('todos')} className={`flex-1 md:flex-none px-5 py-1.5 rounded font-medium transition-all ${filtroTipo === 'todos' ? 'bg-white shadow-sm text-slate-900' : 'text-slate-600 hover:text-slate-900'}`}>Todos</button>
            <button onClick={() => setFiltroTipo('venta')} className={`flex-1 md:flex-none px-5 py-1.5 rounded font-medium transition-all ${filtroTipo === 'venta' ? 'bg-white shadow-sm text-slate-900' : 'text-slate-600 hover:text-slate-900'}`}>Productos</button>
            <button onClick={() => setFiltroTipo('insumos')} className={`flex-1 md:flex-none px-5 py-1.5 rounded font-medium transition-all ${filtroTipo === 'insumos' ? 'bg-white shadow-sm text-slate-900' : 'text-slate-600 hover:text-slate-900'}`}>Insumos</button>
          </div>

          <button
            onClick={() => setSoloCritico(!soloCritico)}
            className={`mt-3 md:mt-0 flex items-center justify-center gap-2 px-4 py-1.5 w-full md:w-auto rounded text-sm font-medium border transition-all ${soloCritico ? 'bg-red-50 border-red-300 text-red-700 font-semibold shadow-sm' : 'bg-white border-slate-300 text-slate-600 hover:bg-slate-50'}`}
          >
            <span className={`w-2.5 h-2.5 rounded-full ${soloCritico ? 'bg-red-600' : 'bg-slate-300'}`}></span>
            Stock Crítico
          </button>
        </div>
      </div>
      
      <div className='w-full max-w-6xl'>
        <PanelAvisosProductos onRegistrar={procesarCodigoEscaneadoBusqueda} refrescarCon={productos.length} />
      </div>

      <div className='w-full max-w-6xl bg-white rounded shadow-sm border border-slate-200 overflow-hidden'>
        <div className='p-4 border-b border-slate-200 bg-slate-50 flex justify-between items-center'>
          <h2 className='text-sm font-semibold text-slate-700 uppercase tracking-wide'>Registros ({productosFinales.length})</h2>
          <div className="flex flex-wrap gap-2 justify-end">
            <button onClick={() => setShowCatalogo(true)} className="bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 font-medium py-1.5 px-3 rounded text-sm">Catálogo de productos</button>
            <button onClick={() => setShowImportar(true)} className="bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 font-medium py-1.5 px-3 rounded text-sm">Importar Excel/CSV</button>
            <button onClick={asignarCodigosInternos} className="bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 font-medium py-1.5 px-3 rounded text-sm">Asignar códigos</button>
            <button onClick={() => setShowEtiquetas(true)} className="bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 font-medium py-1.5 px-3 rounded text-sm">Etiquetas</button>
            <button onClick={() => setShowModalProducto(true)} className="bg-slate-800 hover:bg-slate-900 transition-colors text-white font-medium py-1.5 px-4 rounded text-sm shadow-sm">
              Nuevo Registro
            </button>
          </div>
        </div>
        
        <div className="overflow-x-auto">
        <table className='w-full min-w-[720px] text-left text-sm'>
          <thead className='bg-slate-100 uppercase text-xs font-semibold text-slate-600 border-b border-slate-200'>
            <tr>
              <th className='px-6 py-3'>ID</th>
              <th className='px-6 py-3'>Descripción</th>
              <th className='px-6 py-3'>Categoría</th>
              <th className='px-6 py-3'>Precio</th>
              <th className='px-6 py-3'>Stock (Real/Virtual)</th>
              <th className='px-6 py-3 text-center'>Acciones</th>
            </tr>
          </thead>
          <tbody className='divide-y divide-slate-100'>
            {productosFinales.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-6 py-10 text-center text-slate-400 font-medium">No se encontraron productos que coincidan con los filtros aplicados.</td>
              </tr>
            ) : (
              productosFinales.map((producto) => {
                const stockVisual = obtenerStockVisual(producto);
                const esCritico = stockVisual <= producto.stockCritico;
                return (
                  <tr key={producto.id} className={`hover:bg-slate-50 transition-colors ${esCritico ? 'bg-red-50/40' : ''}`}>
                    <td className='px-6 py-3.5 text-slate-500 font-mono'>#{producto.id}</td>
                    <td className='px-6 py-3.5 font-medium text-slate-800'>
                      {producto.imagenCatalogo && producto.codigoBarras && (
                        <span className="inline-flex align-middle mr-3">
                          <MiniaturaProducto src={urlImagenGuardada(producto.codigoBarras)} tam={40} alt={producto.descripcion} />
                        </span>
                      )}
                      {producto.descripcion}
                      {!producto.esInsumo && (producto.receta?.length || 0) > 0 && <span className="ml-2 bg-slate-200 text-slate-700 px-1.5 py-0.5 rounded text-[10px] font-semibold tracking-wider">RECETA</span>}
                      {producto.esInsumo && <span className="ml-2 bg-slate-200 text-slate-700 px-1.5 py-0.5 rounded text-[10px] font-semibold tracking-wider">INSUMO</span>}
                    </td>
                    <td className='px-6 py-3.5 text-slate-600'>{producto.categoria?.nombre || <span className="italic text-slate-400">Sin categoría</span>}</td>
                    <td className='px-6 py-3.5 font-medium text-slate-900'>${producto.precio.toLocaleString('es-CL')}</td>
                    <td className={`px-6 py-3.5 font-semibold ${esCritico ? 'text-red-600' : 'text-slate-800'}`}>
                      {stockVisual} <span className='text-xs font-normal text-slate-500'>{producto.unidadMedida}</span>
                    </td>
                    <td className='px-6 py-3.5'><div className="flex justify-center gap-2 whitespace-nowrap">
                      <button onClick={() => manejarEntradaStock(producto)} className="bg-slate-100 hover:bg-slate-200 text-slate-700 px-2.5 py-1 rounded font-medium text-xs transition-colors border border-slate-300" title="Ingresar Stock">Ajustar Stock</button>
                      <button onClick={() => abrirEdicion(producto)} className="bg-slate-100 hover:bg-slate-200 text-slate-700 px-2.5 py-1 rounded font-medium text-xs transition-colors border border-slate-300">Editar</button>
                      <button onClick={() => eliminarProducto(producto.id)} className="text-red-600 hover:text-red-800 px-2 py-1 font-medium text-xs transition-colors underline">Eliminar</button>
                    </div></td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
        </div>
      </div>

      {showModalProducto && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-50 flex items-center justify-center p-4" onClick={(e) => { if (e.target === e.currentTarget) cerrarModal(); }}>
          <div role="dialog" aria-modal="true" aria-label={editandoId ? 'Modificar registro' : 'Nuevo registro'} className='w-full max-w-md bg-white p-6 rounded shadow-lg border border-slate-200 max-h-[90vh] overflow-y-auto text-sm'>
            <h2 className='text-lg font-semibold mb-4 text-slate-900 border-b border-slate-100 pb-2'>{editandoId ? 'Modificar Registro' : 'Nuevo Registro'}</h2>
            
            <form className='flex flex-col gap-3' onSubmit={handleSubmit}>
              <div className="flex gap-2 p-1 bg-slate-100 rounded">
                <button type="button" onClick={() => setForm({...form, esInsumo: true})} className={`flex-1 py-1.5 rounded text-xs font-semibold uppercase tracking-wider transition-colors ${form.esInsumo ? 'bg-slate-800 text-white shadow-sm' : 'bg-transparent text-slate-600'}`}>Insumo</button>
                <button type="button" onClick={() => setForm({...form, esInsumo: false})} className={`flex-1 py-1.5 rounded text-xs font-semibold uppercase tracking-wider transition-colors ${!form.esInsumo ? 'bg-slate-800 text-white shadow-sm' : 'bg-transparent text-slate-600'}`}>Producto para Venta</button>
              </div>
              <p className="text-xs text-slate-500 -mt-1">
                {form.esInsumo ? 'Insumo: materia prima que se usa en recetas; no se vende directo en caja.' : 'Producto para venta: aparece en caja con su precio. Si es un ingrediente, cámbialo a Insumo.'}
              </p>

              <div className="flex gap-2">
                <input 
                  type="text" 
                  placeholder="Código de barras (si lo dejas vacío, se crea uno interno)" 
                  className='flex-1 p-2.5 border border-slate-300 rounded focus:border-slate-500 outline-none' 
                  maxLength={50} autoComplete="off"
                  value={form.codigoBarras} 
                  onChange={(e) => setForm({...form, codigoBarras: filtrarCodigo(e.target.value)})} 
                  onBlur={() => { if (!editandoId && form.codigoBarras.trim() && !form.descripcion.trim()) void sugerirDesdeCatalogo(form.codigoBarras); }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault(); 
                    }
                  }}
                />
                <button
                  type="button"
                  onClick={() => setMostrarCamaraFormulario(true)}
                  className="bg-slate-100 border border-slate-300 hover:bg-slate-200 px-3 rounded font-medium text-xs text-slate-700 transition-colors"
                  title="Escanear con Cámara"
                >
                  Escanear
                </button>
              </div>

              <input type="text" maxLength={150} placeholder="Descripción / Nombre del ítem" className='p-2.5 border border-slate-300 rounded focus:border-slate-500 outline-none' value={form.descripcion} onChange={(e) => { setSugeridoCatalogo(false); setForm({...form, descripcion: e.target.value}); }} onBlur={() => setForm((f) => ({ ...f, descripcion: limpiarTexto(f.descripcion) }))} />
              {sugeridoCatalogo && form.descripcion.trim() && (
                <p className="text-[11px] text-slate-400 -mt-1">Nombre sugerido desde el catálogo; puedes cambiarlo. {ATRIBUCION_CATALOGO}</p>
              )}
              
              <select 
                className='p-2.5 border border-slate-300 rounded focus:border-slate-500 outline-none bg-white'
                value={form.categoriaId}
                onChange={(e) => setForm({...form, categoriaId: e.target.value === '' ? '' : Number(e.target.value)})}
              >
                <option value="">Seleccionar categoría...</option>
                {categorias.map(c => <option key={c.id} value={c.id}>{c.nombre}</option>)}
              </select>

              <div className='grid grid-cols-2 gap-2'>
                <div className='flex border border-slate-300 rounded overflow-hidden focus-within:border-slate-500'>
                  <input type="text" inputMode="decimal" className={`w-full p-2.5 outline-none ${editandoId ? 'bg-slate-100 text-slate-500 cursor-not-allowed' : ''}`} placeholder="Stock Inicial" title={editandoId ? 'Para cambiar el stock usa "Ajustar Stock"' : 'Stock inicial en tu sucursal'} value={form.stock} readOnly={!!editandoId} onChange={(e)=> setForm({...form, stock: form.pesable || form.unidadMedida !== 'UN' ? filtrarDecimal(e.target.value, 3) : soloDigitos(e.target.value, 7)})} />
                  <select className='bg-slate-100 px-2 text-xs font-semibold outline-none cursor-pointer border-l border-slate-300 text-slate-700' value={form.unidadMedida || ""} onChange={(e) => setForm({ ...form, unidadMedida: e.target.value })}>
                    <option value="UN">UN</option>
                    <option value="KG">KG</option>
                    <option value="GR">GR</option>
                    <option value="LT">LT</option>
                  </select>
                </div>
                <input type="text" inputMode="numeric" placeholder="Precio ($)" className='p-2.5 border border-slate-300 rounded focus:border-slate-500 outline-none' value={form.precio} onChange={(e)=> setForm({...form, precio: soloDigitos(e.target.value, 8)})} />
              </div>

              {!form.esInsumo && (
                <label className="flex items-start gap-2 p-3 bg-slate-50 rounded border border-slate-200 text-sm text-slate-700 cursor-pointer">
                  <input type="checkbox" className="mt-0.5" checked={form.pesable}
                    onChange={(e) => setForm({ ...form, pesable: e.target.checked })} />
                  <span>
                    <b>Se vende por peso o medida (granel)</b>
                    <span className="block text-xs text-slate-500 mt-0.5">
                      En caja se pedirá la cantidad con decimales (ej: 0,350 kg). El precio es por {form.unidadMedida === 'UN' ? 'unidad de medida (elige KG, GR o LT)' : form.unidadMedida}.
                    </span>
                  </span>
                </label>
              )}

              <input type="text" inputMode="decimal" placeholder="Costo unitario ($, opcional)" className='p-2.5 border border-slate-300 rounded focus:border-slate-500 outline-none' value={form.costo} onChange={(e)=> setForm({...form, costo: filtrarDecimal(e.target.value, 2)})} />

              <input type="text" inputMode="decimal" placeholder="Límite de Stock Crítico" className='p-2.5 border border-slate-300 rounded focus:border-slate-500 outline-none' value={form.stockCritico} onChange={(e)=> setForm({...form, stockCritico: filtrarDecimal(e.target.value, 3)})} />

              {!form.esInsumo && (
                <div className="p-3 bg-slate-50 rounded border border-slate-200">
                  <p className="text-xs font-semibold text-slate-700 mb-2 uppercase tracking-wide">Composición de Receta / Ingredientes</p>
                  <div className="flex flex-col gap-2">
                    <select 
                      className="p-2 border border-slate-300 rounded text-sm outline-none focus:border-slate-500 bg-white"
                      value={nuevoIngrediente.insumoId}
                      onChange={(e) => {
                        const insumo = productos.find(p => p.id === Number(e.target.value));
                        setNuevoIngrediente({...nuevoIngrediente, insumoId: Number(e.target.value), descripcion: insumo?.descripcion || ''});
                      }}
                    >
                      <option value={0}>Seleccionar insumo...</option>
                      {productos.filter(p => p.esInsumo).map(i => <option key={i.id} value={i.id}>{i.descripcion}</option>)}
                    </select>
                    <div className="flex gap-2">
                      <input type="number" step="0.001" placeholder="Cantidad" className="w-24 p-2 text-sm border border-slate-300 rounded outline-none focus:border-slate-500" value={nuevoIngrediente.cantidad || ''} onChange={(e)=>setNuevoIngrediente({...nuevoIngrediente, cantidad: Number(e.target.value)})} />
                      <button type="button" onClick={agregarIngredienteALista} className="flex-1 bg-slate-800 hover:bg-slate-900 transition-colors text-white rounded font-medium text-xs">Añadir Insumo</button>
                    </div>
                  </div>
                  
                  {listaIngredientesSeleccionados.length > 0 && (
                    <div className="mt-3 space-y-1.5">
                      {listaIngredientesSeleccionados.map(item => (
                        <div key={item.insumoId} className="flex justify-between items-center bg-white p-2 rounded border border-slate-200 text-xs">
                          <span className="font-medium text-slate-700">{item.descripcion}</span>
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-slate-900 bg-slate-100 px-1.5 py-0.5 rounded">{item.cantidad}</span>
                            <button type="button" onClick={() => quitarIngredienteDeLista(item.insumoId)} className="text-red-600 font-mono font-bold hover:underline">X</button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              <button type='submit' disabled={guardando} className="bg-slate-800 hover:bg-slate-900 transition-colors text-white font-medium py-2.5 rounded shadow-sm mt-2 text-sm disabled:opacity-60">
                {guardando ? 'Guardando…' : editandoId ? 'Guardar Cambios' : 'Confirmar Registro'}
              </button>
              <button type="button" onClick={cerrarModal} className="text-slate-500 hover:text-slate-800 transition-colors text-xs font-medium py-1 text-center">Cancelar</button>
            </form>
          </div>
        </div>
      )}

      {mostrarCamaraBusqueda && (
        <LectorCamara 
          onScan={procesarCodigoEscaneadoBusqueda} 
          onClose={() => setMostrarCamaraBusqueda(false)} 
        />
      )}

      {mostrarCamaraFormulario && (
        <LectorCamara 
          onScan={procesarCodigoEscaneadoFormulario} 
          onClose={() => setMostrarCamaraFormulario(false)} 
        />
      )}
      <ModalCatalogo abierto={showCatalogo} onCerrar={() => setShowCatalogo(false)} onAgregado={() => cargarProductos(sucursalId)} />
      <ModalImportarProductos abierto={showImportar} onCerrar={() => setShowImportar(false)} onTerminado={() => cargarProductos(sucursalId)} />
      <ModalEtiquetas abierto={showEtiquetas} productos={productos} onCerrar={() => setShowEtiquetas(false)} />
    </div>
  );
};