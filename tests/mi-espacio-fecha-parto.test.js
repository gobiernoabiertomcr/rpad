// Quién nombra `fecha_parto` (spec 2026-12-18-mi-espacio-licencia-maternidad, 7.5 y 12.1, camino 11): la fecha probable de parto es
// un dato de salud de su dueña. En el servidor la nombran solo los cinco archivos de Mi espacio que la leen, la escriben o se la
// muestran a ella; en services/miEspacioDatos.js, solo la lectura de una licencia (COLUMNAS_LICENCIA_MIA y aLicencia): ninguna
// otra consulta de mi_espacio_licencias la pide. Nunca va en una ruta, y de la página la nombra solo mi-espacio.js. Lee los
// archivos como texto, desde la raíz del repositorio, como tests/calendario-unico.test.js.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CLAVE = 'fecha_parto';

// Los que la nombran en services/, controllers/ y middleware/ (spec, 14)
const LOS_CINCO = Object.freeze([
  'controllers/miEspacioController.js', 'services/miEspacioDatos.js', 'services/miEspacioNota.js', 'services/miEspacioReglas.js',
  'services/miEspacioResumen.js'
]);

// Cada .js de una carpeta, con su ruta desde la raíz ('services/x.js') y su texto
const archivosDe = (carpeta) => fs.readdirSync(path.join(RAIZ, carpeta))
  .filter((nombre) => nombre.endsWith('.js'))
  .map((nombre) => ({ archivo: `${carpeta}/${nombre}`, fuente: fs.readFileSync(path.join(RAIZ, carpeta, nombre), 'utf8') }));
const queLaNombran = (archivos) => archivos.filter(({ fuente }) => fuente.includes(CLAVE)).map(({ archivo }) => archivo).sort();

// El código sin sus comentarios: los de bloque y los de renglón (los que empiezan el renglón o van después de un espacio; un `//`
// pegado a otra cosa, como el de una URL, queda)
const sinComentarios = (fuente) => fuente.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/.*$/gm, '$1');

// Dónde aparece una palabra en un texto: todas sus posiciones
const posicionesDe = (texto, palabra) => {
  const posiciones = [];
  for (let i = texto.indexOf(palabra); i !== -1; i = texto.indexOf(palabra, i + 1)) posiciones.push(i);
  return posiciones;
};

describe('quién nombra fecha_parto (spec 2026-12-18-mi-espacio-licencia-maternidad, 12.1, camino 11)', () => {
  it('en services/, controllers/ y middleware/, exactamente los cinco archivos de Mi espacio', () => {
    const archivos = ['services', 'controllers', 'middleware'].flatMap(archivosDe);
    assert.deepEqual(queLaNombran(archivos), [...LOS_CINCO].sort());
  });

  it('en services/miEspacioDatos.js, sin los comentarios, solo de COLUMNAS_LICENCIA_MIA al final de aLicencia', () => {
    const codigo = sinComentarios(fs.readFileSync(path.join(RAIZ, 'services', 'miEspacioDatos.js'), 'utf8'));
    const inicio = codigo.indexOf('const COLUMNAS_LICENCIA_MIA');
    const aLicencia = codigo.indexOf('const aLicencia');
    assert.ok(inicio !== -1 && aLicencia > inicio, 'COLUMNAS_LICENCIA_MIA y después aLicencia');
    // aLicencia es una función flecha que devuelve un objeto: termina en el primer «});» después de su nombre
    const fin = codigo.indexOf('});', aLicencia) + '});'.length;
    assert.ok(fin > aLicencia, 'el final de aLicencia');
    const posiciones = posicionesDe(codigo, CLAVE);
    assert.ok(posiciones.length > 0, 'la lectura de la licencia la nombra');
    const afuera = posiciones.filter((posicion) => posicion < inicio || posicion >= fin)
      .map((posicion) => codigo.slice(Math.max(0, posicion - 60), posicion + 40));
    assert.deepEqual(afuera, [], `fecha_parto fuera de la lectura de la licencia: ${afuera.join(' | ')}`);
  });

  it('routes/index.js no la nombra, y de public/js/ solo mi-espacio.js', () => {
    assert.ok(!fs.readFileSync(path.join(RAIZ, 'routes', 'index.js'), 'utf8').includes(CLAVE));
    const dePublic = queLaNombran(archivosDe('public/js')).filter((archivo) => archivo !== 'public/js/mi-espacio.js');
    assert.deepEqual(dePublic, []);
  });

  it('sinComentarios saca los comentarios de bloque y de renglón, y deja el código', () => {
    const fuente = [
      '/**', ' * fecha_parto en la documentación', ' */',
      'const a = 1; // fecha_parto al final del renglón',
      '  // fecha_parto en un renglón propio',
      "const b = 'https://ejemplo.test/x'; /* fecha_parto en un bloque */ const c = 'fecha_parto';"
    ].join('\n');
    const codigo = sinComentarios(fuente);
    assert.deepEqual(posicionesDe(codigo, CLAVE).length, 1);
    assert.ok(codigo.includes('const a = 1;'));
    assert.ok(codigo.includes("const b = 'https://ejemplo.test/x';"));
    assert.ok(codigo.includes("const c = 'fecha_parto';"));
  });
});
