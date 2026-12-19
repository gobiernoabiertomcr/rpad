// MAQUETA (18/12/2026), sin servidor: la sesión de una persona inventada, «Persona de Ejemplo» (lectora, planta transitoria), y
// las respuestas de la API de Mi espacio guardadas en datos.js (armadas con las funciones reales). Hoy es el lunes 01/02/2027.
// Lo único que cambia algo es «Guardar» en «Mis vacaciones y saldos»: las horas de franquicia de 2027 que se escriban (de 1 a 42)
// pasan al Resumen y al cálculo de «Cargar licencia» (también armados con las funciones reales, uno por cada número). Nada se
// guarda: al recargar la página, vuelve a 38.
(function () {
  const D = window.MAQUETA_DATOS;
  const HOY = D.hoy;
  const ANIO = Number(HOY.slice(0, 4));
  const MQ = window.MQ = { franquicia: 38 };

  // El hoy de la maqueta
  Utils.hoyEnArgentina = () => HOY;
  document.addEventListener('DOMContentLoaded', () => {
    const anio = document.getElementById('footer-anio');
    if (anio) anio.textContent = String(ANIO);
  });
  // Con ?abrir=saldos en la dirección, «Mis vacaciones y saldos» se abre solo, apenas el Resumen trae su enlace
  if (new URLSearchParams(location.search).get('abrir') === 'saldos') {
    document.addEventListener('DOMContentLoaded', () => {
      let intentos = 0;
      const buscar = setInterval(() => {
        const enlace = document.querySelector('[data-abrir="saldos"]');
        intentos += 1;
        if (enlace || intentos > 50) clearInterval(buscar);
        enlace?.click();
      }, 100);
    });
  }

  // La sesión (Auth solo mira que haya un token y lee el usuario guardado)
  const usuario = {
    id: 7, username: 'persona.ejemplo', nombre_completo: 'Persona de Ejemplo', nombre: 'Persona de Ejemplo', rol: 'lector',
    email: 'persona@ejemplo.test', cargo: 'Analista de datos', vinculo: 'planta_transitoria'
  };
  const payload = btoa(JSON.stringify({ userId: usuario.id, rol: usuario.rol, exp: 4102444800 })).replace(/=+$/, '');
  localStorage.setItem(CONFIG.TOKEN_KEY, `maqueta.${payload}.firma`);
  localStorage.setItem(CONFIG.USER_KEY, JSON.stringify(usuario));

  const PERSONAS = [
    { id: 3, nombre: 'Auditoría Ejemplo', iniciales: 'AE' },
    { id: 2, nombre: 'Coordinación Ejemplo', iniciales: 'CE' },
    { id: 1, nombre: 'Dirección Ejemplo', iniciales: 'DE' }
  ];
  const MENSAJE_HORAS_FRANQUICIA = 'Escribí un número entero de 1 a 42.';
  const NO_SE_GUARDA = 'Maqueta: una licencia nueva no se guarda. El cálculo de arriba es el que daría el RPAD; la nota de una '
    + 'licencia ya cargada se ve con «Editar» y «Guardar», o con «Word» en la lista de Licencias.';

  const espera = (ms) => new Promise((resolver) => { setTimeout(resolver, ms); });
  const respuesta = (status, json) => new Response(JSON.stringify(json), { status, headers: { 'Content-Type': 'application/json' } });
  const ok = (data, extra = {}) => respuesta(200, { success: true, data, ...extra });
  const copia = (x) => JSON.parse(JSON.stringify(x));
  const guardada = (clave) => (Object.hasOwn(D.respuestas, clave) ? copia(D.respuestas[clave]) : null);

  // Un rango de la agenda que no está guardado (un día suelto): lo del mes guardado que lo cubre, recortado al rango
  function eventosDelRango(desde, hasta) {
    const mes = Object.entries(D.respuestas).find(([clave, { json }]) => clave.startsWith('GET /mi-espacio/eventos?')
      && clave.includes('&mes=') && json.data.desde <= desde && json.data.hasta >= hasta);
    if (!mes) return null;
    const datos = copia(mes[1].json.data);
    const adentro = (fecha) => fecha >= desde && fecha <= hasta;
    return {
      ...datos, desde, hasta,
      eventos: datos.eventos.filter((evento) => adentro(evento.fecha)),
      licencias: datos.licencias.filter((licencia) => licencia.desde <= hasta && licencia.hasta >= desde)
        .map((licencia) => ({ ...licencia, dias: licencia.dias.filter(adentro) })),
      feriados: datos.feriados.filter((feriado) => adentro(feriado.fecha)),
      ausentes: [], companeros_por_dia: [], frase_del_mes: null, dato_quincena: []
    };
  }

  // El cálculo de «Cargar licencia»: el guardado de esa carga; en una franquicia, con las horas del año que se escribieron
  function calculoDe(cuerpo) {
    const horas = cuerpo.horas === undefined || cuerpo.horas === null ? '' : String(cuerpo.horas);
    // Al corregir una licencia, la clave suma su id (están armadas solo con las fechas que ya tiene)
    const corregida = cuerpo.id === undefined || cuerpo.id === null ? '' : `|${cuerpo.id}`;
    const indice = D.calculos.claves[`${cuerpo.tipo}|${cuerpo.desde}|${cuerpo.hasta}|${horas}${corregida}`];
    if (indice === undefined && corregida) {
      return {
        error: { campo: 'desde', mensaje: 'Maqueta: al corregir, el cálculo está armado solo con las fechas que ya tiene la licencia.' },
        vista: null, paso: null
      };
    }
    if (indice === undefined) {
      return {
        error: {
          campo: 'desde',
          mensaje: 'Maqueta: este cálculo no está armado. Probá con un día de febrero o marzo de 2027 (franquicia, '
            + 'vacaciones de hasta 15 días corridos, atención médica o grupo familiar).'
        },
        vista: null, paso: null
      };
    }
    const base = copia(D.calculos.tabla[indice]);
    if (corregida || cuerpo.tipo !== 'franquicia' || base.error !== null || MQ.franquicia === 38) return base;
    const variante = D.variantes[MQ.franquicia]?.franquicias?.[horas];
    if (typeof variante === 'string') return { ...base, vista: { ...base.vista, queda_texto: variante } };
    return variante ? copia(variante) : base;
  }

  async function responderGet(ruta) {
    if (ruta === '/auth/verify') return ok({ user: usuario });
    if (ruta.startsWith('/cambios-pendientes/contador')) return ok({ cantidad: 0 });
    if (ruta === '/mi-espacio/resumen') {
      const base = guardada('GET /mi-espacio/resumen').json.data;
      return ok({ ...base, ...copia(D.variantes[MQ.franquicia]?.resumen ?? {}) });
    }
    if (ruta === `/mi-espacio/anio/${ANIO}`) {
      const base = guardada(`GET ${ruta}`).json.data;
      return ok({ ...base, horas_franquicia: MQ.franquicia });
    }
    const exacta = guardada(`GET ${ruta}`);
    if (exacta) return respuesta(exacta.status, exacta.json);
    // El Word de una licencia: el que armó renderNotaDocx (word/), con su nombre
    const word = ruta.match(/^\/mi-espacio\/licencias\/(\d+)\/word$/);
    if (word && D.respuestas[`WORD ${word[1]}`]) {
      const archivo = await original(`word/nota-licencia-${word[1]}.docx`);
      const nombre = D.respuestas[`WORD ${word[1]}`].nombre;
      return new Response(await archivo.blob(), {
        status: 200,
        headers: {
          'Content-Type': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          'Content-Disposition': `attachment; filename="nota.docx"; filename*=UTF-8''${encodeURIComponent(nombre)}`
        }
      });
    }
    if (ruta.startsWith('/mi-espacio/eventos?')) {
      const consulta = new URLSearchParams(ruta.split('?')[1]);
      const datos = eventosDelRango(consulta.get('desde'), consulta.get('hasta'));
      if (datos) return ok(datos);
    }
    if (ruta.startsWith('/mi-espacio/eventos/aviso-de-la-cadena')) return ok({ texto: '', llega: null });
    if (ruta.startsWith('/mi-espacio/eventos/aviso')) return ok({ momento: null, texto: 'Maqueta: el aviso lo calcula el RPAD.' });
    if (ruta.startsWith('/mi-espacio/personas/publico')) {
      return ok(PERSONAS.map((persona) => ({ ...persona, es_superior: false, nombre_corto: persona.nombre.split(' ')[0] })));
    }
    if (ruta.startsWith('/mi-espacio/personas')) return ok(PERSONAS);
    console.warn('MAQUETA: sin respuesta guardada para GET', ruta);
    return ok(null);
  }

  async function responderCambio(metodo, ruta, cuerpo) {
    if (metodo === 'POST' && ruta === '/mi-espacio/licencias/calculo') return ok(calculoDe(cuerpo));
    if (metodo === 'PUT' && ruta.startsWith('/mi-espacio/anio/')) {
      const anio = Number(ruta.split('/').pop());
      if (cuerpo.horas_franquicia !== undefined) {
        const horas = cuerpo.horas_franquicia;
        if (!Number.isInteger(horas) || horas < 1 || horas > 42) {
          return respuesta(400, { success: false, error: MENSAJE_HORAS_FRANQUICIA, campo: 'horas_franquicia' });
        }
        if (anio === ANIO) MQ.franquicia = horas;
      }
      return ok({ anio, dias_vacaciones: cuerpo.dias_vacaciones, estudios: cuerpo.estudios ?? null }, { message: 'Días del año guardados.' });
    }
    if (metodo === 'PUT' && ruta === '/mi-espacio/saldo-inicial') {
      return ok({ arranque: '2026-11-10' }, { message: 'Saldo inicial guardado.' });
    }
    // Corregir una licencia ya cargada: no se guarda, pero pasa al segundo paso con la nota de esa licencia (la de datos.js)
    const corregida = ruta.match(/^\/mi-espacio\/licencias\/(\d+)$/);
    if (metodo === 'PUT' && corregida && D.respuestas[`GET /mi-espacio/licencias/${corregida[1]}/nota`]) {
      return ok({ id: Number(corregida[1]) }, { message: 'Maqueta: no se guardó nada.', avisos: [] });
    }
    if (/^\/mi-espacio\/licencias(\/\d+)?$/.test(ruta) && (metodo === 'POST' || metodo === 'PUT')) {
      return respuesta(400, { success: false, error: NO_SE_GUARDA });
    }
    return ok({}, { message: 'Maqueta: no se guardó nada.' });
  }

  const original = window.fetch.bind(window);
  window.fetch = async (url, opciones = {}) => {
    const u = new URL(url, location.href);
    if (!u.pathname.startsWith('/api/')) return original(url, opciones);
    u.searchParams.delete('_t');
    const ruta = u.pathname.slice(4) + (u.searchParams.toString() ? `?${u.searchParams.toString()}` : '');
    const metodo = (opciones.method || 'GET').toUpperCase();
    await espera(metodo === 'GET' ? 60 : 150);
    if (metodo === 'GET') return responderGet(ruta);
    let cuerpo = {};
    try { cuerpo = opciones.body ? JSON.parse(opciones.body) : {}; } catch { cuerpo = {}; }
    return responderCambio(metodo, ruta, cuerpo);
  };
})();
