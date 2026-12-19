// MAQUETA (18/12/2026), sin servidor: la sesión de «Persona de Ejemplo» (inventada) para la carcasa de la portada y de notas.html.
// Solo responde lo que pide la carcasa; el año del pie es el de la maqueta (2027).
(function () {
  const usuario = {
    id: 7, username: 'persona.ejemplo', nombre_completo: 'Persona de Ejemplo', nombre: 'Persona de Ejemplo', rol: 'lector',
    email: 'persona@ejemplo.test', cargo: 'Analista de datos', vinculo: 'planta_transitoria'
  };
  const payload = btoa(JSON.stringify({ userId: usuario.id, rol: usuario.rol, exp: 4102444800 })).replace(/=+$/, '');
  localStorage.setItem(CONFIG.TOKEN_KEY, `maqueta.${payload}.firma`);
  localStorage.setItem(CONFIG.USER_KEY, JSON.stringify(usuario));
  Utils.hoyEnArgentina = () => '2027-02-01';

  const respuesta = (data) => new Response(JSON.stringify({ success: true, data }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  const original = window.fetch.bind(window);
  window.fetch = async (url, opciones = {}) => {
    const u = new URL(url, location.href);
    if (!u.pathname.startsWith('/api/')) return original(url, opciones);
    if (u.pathname === '/api/auth/verify') return respuesta({ user: usuario });
    if (u.pathname.startsWith('/api/cambios-pendientes/contador')) return respuesta({ cantidad: 0 });
    console.warn('MAQUETA: sin respuesta guardada para', u.pathname);
    return respuesta(null);
  };
  document.addEventListener('DOMContentLoaded', () => {
    const anio = document.getElementById('footer-anio');
    if (anio) anio.textContent = '2027';
  });
})();
