// MAQUETA (18/12/2026), sin servidor: la pestaña Usuarios de Configuración con personas inventadas, vista por una administradora
// inventada. Las dos personas que pasan de contrato a planta transitoria ya tienen el vínculo nuevo, cargado hoy (lunes
// 01/02/2027). «Guardar cambios» responde que se guardó, sin guardar nada. Con ?ver=7 en la dirección, se abre la ficha de
// «Persona de Ejemplo».
(function () {
  const yo = {
    id: 2, username: 'coordinacion', nombre_completo: 'Coordinación Ejemplo', nombre: 'Coordinación Ejemplo', rol: 'admin',
    email: 'coordinacion@ejemplo.test', cargo: 'Coordinación de datos', vinculo: 'planta_permanente'
  };
  const payload = btoa(JSON.stringify({ userId: yo.id, rol: yo.rol, exp: 4102444800 })).replace(/=+$/, '');
  localStorage.setItem(CONFIG.TOKEN_KEY, `maqueta.${payload}.firma`);
  localStorage.setItem(CONFIG.USER_KEY, JSON.stringify(yo));
  Utils.hoyEnArgentina = () => '2027-02-01';

  const persona = (id, nombre, username, rol, cargo, vinculo, ingreso, extra = {}) => ({
    id, username, nombre_completo: nombre, email: `${username}@ejemplo.test`, email_valido: true, rol, cargo, vinculo,
    depende_de: id === 1 ? null : 1, depende_de_nombre: id === 1 ? null : 'Dirección Ejemplo', no_elegibles: [id],
    estado: 'activo', ultimo_ingreso: ingreso, invitacion_vence: null, cambios_pendientes_propuestos: 0,
    created_at: '2026-03-02T12:00:00.000Z', licencia: null, ...extra
  });
  const USUARIOS = [
    persona(1, 'Dirección Ejemplo', 'direccion', 'superadmin', 'Titular de la Dirección', 'planta_politica', '2027-02-01T11:40:00.000Z'),
    persona(2, 'Coordinación Ejemplo', 'coordinacion', 'admin', 'Coordinación de datos', 'planta_permanente', '2027-02-01T11:02:00.000Z'),
    persona(3, 'Auditoría Ejemplo', 'auditoria', 'admin', 'Auditoría de datos', 'planta_permanente', '2027-02-01T12:15:00.000Z'),
    persona(4, 'Edición Ejemplo', 'edicion', 'editor', 'Edición de datasets', 'contrato', '2027-02-01T12:31:00.000Z'),
    persona(5, 'Colaboración Ejemplo', 'colaboracion', 'colaborador', 'Personal de la DGMIT', null, '2027-02-01T13:20:00.000Z'),
    persona(7, 'Persona de Ejemplo', 'persona.ejemplo', 'lector', 'Analista de datos', 'planta_transitoria', '2027-02-01T12:05:00.000Z',
      { email: 'persona@ejemplo.test' }),
    persona(8, 'Segunda Persona de Ejemplo', 'segunda.persona', 'lector', 'Analista de datos', 'planta_transitoria', '2027-02-01T12:48:00.000Z'),
    persona(9, 'Tercera Persona de Ejemplo', 'tercera.persona', 'lector', 'Asistente de datos', 'contrato', '2027-02-01T13:02:00.000Z')
  ];
  const quien = { actor_id: 2, actor_nombre: 'Coordinación Ejemplo', actor_username: 'coordinacion' };
  const historialDe = (u) => [
    ...(u.vinculo === 'planta_transitoria' ? [{
      accion: 'edicion', ...quien, created_at: '2027-02-01T11:05:00.000Z',
      detalle: { campos: { vinculo: { antes: 'contrato', despues: 'planta_transitoria' } } }
    }] : []),
    { accion: 'alta', ...quien, created_at: '2026-03-02T12:00:00.000Z', detalle: { rol: u.rol } }
  ];

  const respuesta = (status, json) => new Response(JSON.stringify(json), { status, headers: { 'Content-Type': 'application/json' } });
  const ok = (data, extra = {}) => respuesta(200, { success: true, data, ...extra });
  const original = window.fetch.bind(window);
  window.fetch = async (url, opciones = {}) => {
    const u = new URL(url, location.href);
    if (!u.pathname.startsWith('/api/')) return original(url, opciones);
    const ruta = u.pathname.slice(4);
    const metodo = (opciones.method || 'GET').toUpperCase();
    await new Promise((resolver) => { setTimeout(resolver, metodo === 'GET' ? 60 : 150); });
    if (metodo !== 'GET') return ok({}, { message: 'Maqueta: no se guardó nada.' });
    if (ruta === '/auth/verify') return ok({ user: yo });
    if (ruta.startsWith('/cambios-pendientes/contador')) return ok({ cantidad: 0 });
    if (ruta === '/usuarios') return ok({ usuarios: USUARIOS, resumen: { aprobadores_activos: 3, minimo: 2 } });
    const id = ruta.match(/^\/usuarios\/(\d+)$/);
    if (id) {
      const usuario = USUARIOS.find((una) => una.id === Number(id[1]));
      return usuario ? ok({ ...usuario, historial: historialDe(usuario) }) : respuesta(404, { success: false, error: 'Usuario no encontrado' });
    }
    if (ruta.startsWith('/usuarios/licencias/sin-auditor')) return ok({ periodos: [] });
    if (ruta.startsWith('/usuarios/licencias') || ruta.startsWith('/licencias')) {
      return ok({ hoy: '2027-02-01', firmante_titular_id: 1, soy_titular: false, licencias: [], usuarios: [], autorizables: [] });
    }
    console.warn('MAQUETA: sin respuesta guardada para', metodo, ruta);
    return ok(null);
  };

  // ?ver=7: la ficha abierta, cuando ya llegó la lista
  const ver = Number(new URLSearchParams(location.search).get('ver'));
  if (Number.isInteger(ver) && ver > 0) {
    document.addEventListener('DOMContentLoaded', () => {
      setTimeout(() => { verUsuario(ver); }, 400);
    });
  }
  document.addEventListener('DOMContentLoaded', () => {
    const anio = document.getElementById('footer-anio');
    if (anio) anio.textContent = '2027';
  });
})();
