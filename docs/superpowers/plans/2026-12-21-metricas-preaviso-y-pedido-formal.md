# Métricas: el preaviso y el pedido formal — Plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** que Métricas cuente desde el aviso que de verdad movió cada entrega: el pedido formal o, si la nota se entregó antes, el preaviso; y que una nota no deje de contar porque se corrigió el vencimiento.

**Architecture:** todo en `services/metricasReglas.js`, puro. `casoDelCiclo` elige el aviso que cuenta y suma dos claves al caso; `hechosDe` decide desde dónde empieza cada tramo; el modal, «Los casos», los PDF, el Ciclo de vida y la foto leen esos mismos hechos.

**Tech Stack:** Node.js 22, ES Modules, `node:test`.

**Spec:** `docs/superpowers/specs/2026-12-21-metricas-preaviso-y-pedido-formal-design.md`

## Global Constraints

- Repo público: ningún nombre, email ni cifra de producción en tests, comentarios, documentos o commits. Los ejemplos son inventados.
- Textos en español neutro: nunca «demora», «tardanza» ni «atraso».
- Reglas puras: sin pool ni `Date` local, fechas `'AAAA-MM-DD'`, ninguna tira. Lo que no se puede leer no está.
- Lo posterior a `al` todavía no pasó: toda fecha del caso se lee con `yaPaso`.
- `VERSION_DE_LA_FOTO` sigue en 1. Un caso sin las claves nuevas se lee como hoy.
- No cambian las consultas, `public/`, las Notas Digitales, el Seguimiento ni la base. `REFERENCIA_DE_LOS_PDF` y `tests/metricas-huellas.test.js` no se retoman: si fallan, el cambio está mal.
- Los documentos: hasta 61.440 bytes y 600 caracteres por renglón, un renglón por oración, sin historia.
- Los tests puros corren sin base: `node --test tests/metricas-reglas.test.js`. Los que usan la base esperan CONTENEDOR LIBRE de la coordinadora.

## Review Focus

1. **Una segunda Nota Digital del mismo vencimiento sin preaviso** (la primera salió en su fecha): cuenta la primera, como hoy. → Tarea 1.
2. **El preaviso o el pedido con estado `fallida` o `pendiente`:** no es un aviso, y cuenta el otro. → Tarea 1.
3. **La foto al 31/12 con el pedido formal en enero:** en la foto cuenta el preaviso, y la nota de diciembre está en ese año. → Tarea 2.
4. **Una nota posterior al pedido formal, con el vencimiento corregido después:** desde el pedido formal del vencimiento anterior, no desde su preaviso. → Tarea 2.
5. **Un caso de una foto sin las claves nuevas:** se lee sin tirar y sin textos con «null» o «undefined». → Tarea 2.

---

### Tarea 1: el aviso que cuenta

**Files:**
- Modify: `services/metricasReglas.js` (`casoDelCiclo`, el comentario de `casosDe`)
- Test: `tests/metricas-reglas.test.js` (`CLAVES`, el bloque «el aviso de la regla de un ciclo reprogramado…»)

**Interfaces:**
- Produces: `avisoQueCuenta(avisos, fechaRegla)` (interna) → `{ cuenta, preaviso }`, los dos un aviso de `avisosPorCiclo` o null. En el caso, al final y en este orden: `preaviso` y `aviso_anterior`, `'AAAA-MM-DD'` o null.

- [ ] **Paso 1: los tests que fallan.** `CLAVES` suma `'preaviso', 'aviso_anterior'` al final, y el literal del test «un ciclo externo completo…» (`:187`), `preaviso: null, aviso_anterior: null`. El test «con la nota adelantada y otra en su fecha, el aviso de la regla es el primero» se reemplaza por este bloque:

```js
  describe('el preaviso y el pedido formal (spec 2026-12-21-metricas-preaviso-y-pedido-formal, 4)', () => {
    const PREAVISO = notaDeAviso(905, '2026-07-15', '2026-08-31');
    const PEDIDO = notaDeAviso(906, '2026-07-22', '2026-08-31');
    const lo = (caso) => [caso.aviso_regla, caso.inicio_tramos, caso.preaviso, caso.primer_aviso, caso.reiteraciones_rpad];
    const conNotas = (notas, hoy = '2026-08-01') => casosDel(venceEnAgosto({ notas }), hoy)[0];

    it('con los dos, cuenta el pedido formal, y no es una reiteración', () => {
      assert.deepEqual(lo(conNotas([PREAVISO, PEDIDO])), ['2026-07-22', '2026-07-22', '2026-07-15', '2026-07-15', 0]);
      assert.equal(conNotas([PREAVISO, { ...PEDIDO, numero: 6 }]).aviso_que, 'Nota Digital 6/26');
      const [aviso] = vistaDe([conNotas([PREAVISO, PEDIDO])], { anio: 2026, al: '2026-08-01', dias: 'corridos' }).circuito.externa;
      assert.equal(aviso.cifra.valor, 40);
    });

    it('hasta que sale el pedido, cuenta el preaviso; y si es el único aviso, no es un preaviso', () => {
      assert.deepEqual(lo(conNotas([PREAVISO, PEDIDO], '2026-07-21')), ['2026-07-15', '2026-07-15', null, '2026-07-15', 0]);
      assert.deepEqual(lo(conNotas([PREAVISO])), ['2026-07-15', '2026-07-15', null, '2026-07-15', 0]);
    });

    it('uno que no se envió no es un aviso: cuenta el otro', () => {
      for (const estado of ['fallida', 'pendiente']) {
        assert.deepEqual(lo(conNotas([{ ...PREAVISO, estado, enviada: null }, PEDIDO])), ['2026-07-22', '2026-07-22', null, '2026-07-22', 0], estado);
        assert.deepEqual(lo(conNotas([PREAVISO, { ...PEDIDO, estado, enviada: null }])), ['2026-07-15', '2026-07-15', null, '2026-07-15', 0], estado);
      }
    });

    it('el pedido presentado un hábil antes de la fecha de la regla también es el pedido', () => {
      assert.deepEqual(lo(conNotas([PREAVISO, notaDeAviso(906, '2026-07-21', '2026-08-31')])), ['2026-07-21', '2026-07-21', '2026-07-15', '2026-07-15', 0]);
    });

    it('las reiteraciones se cuentan desde el pedido', () => {
      const reiteracion = nota({ id: 907, tipo: 'reiteracion', seccion: 'proximo', fecha: '2026-08-13', enviada: '2026-08-13 08:15:00', vencimiento: '2026-08-31' });
      assert.deepEqual(lo(conNotas([PREAVISO, PEDIDO, reiteracion], '2026-08-20')), ['2026-07-22', '2026-07-22', '2026-07-15', '2026-07-15', 1]);
    });

    it('dos notas del mismo día no son un preaviso y su pedido', () => {
      assert.deepEqual(lo(conNotas([PREAVISO, notaDeAviso(906, '2026-07-15', '2026-08-31')])), ['2026-07-15', '2026-07-15', null, '2026-07-15', 0]);
    });

    it('dos avisos sin preaviso (el primero salió en su fecha): cuenta el primero, como siempre', () => {
      assert.deepEqual(lo(conNotas([PEDIDO, notaDeAviso(908, '2026-07-29', '2026-08-31')])), ['2026-07-22', '2026-07-22', null, '2026-07-22', 1]);
    });

    it('en la interna, igual, con la regla de los 60 días', () => {
      const interna = (notas) => casosDel(solo({ id: 900, alta: '2026-01-05 09:00:00', proxima: '2026-08-31', ultima: '2025-12-31', tipo_gestion: 'interna' }, { notas }), '2026-08-01')[0];
      const notas = [notaDeAviso(905, '2026-06-24', '2026-08-31'), notaDeAviso(906, '2026-07-02', '2026-08-31')];
      assert.deepEqual(lo(interna(notas)), ['2026-07-02', '2026-07-02', '2026-06-24', '2026-06-24', 0]);
    });

    it('aviso_anterior: el que contaba con el vencimiento de antes de corregirlo', () => {
      const viejo = (id, dia) => notaDeAviso(id, dia, '2026-05-31');
      const de = (notas, hoy = '2026-08-01') => casosDel(reprogramado({ notas }), hoy)[0];
      // Con preaviso y pedido del anterior, el pedido; con uno solo, ese; el del vencimiento que rige no es anterior
      assert.deepEqual([de([viejo(905, '2026-04-14'), viejo(906, '2026-04-21')]).aviso_anterior, de([viejo(905, '2026-04-14')]).aviso_anterior], ['2026-04-21', '2026-04-14']);
      const conElNuevo = de([viejo(905, '2026-04-21'), notaDeAviso(907, '2026-07-22', '2026-08-31')]);
      assert.deepEqual([conElNuevo.aviso_regla, conElNuevo.preaviso, conElNuevo.aviso_anterior], ['2026-07-22', null, '2026-04-21']);
      assert.deepEqual([de([]).aviso_anterior, conNotas([PREAVISO, PEDIDO]).aviso_anterior], [null, null]);
      // Se mira con la fecha de la regla del vencimiento anterior: el del 21/04 salió en su fecha, y no es un preaviso
      assert.equal(de([viejo(905, '2026-04-21'), viejo(906, '2026-04-28')]).aviso_anterior, '2026-04-21');
      // Con dos vencimientos anteriores, el del último
      assert.equal(de([notaDeAviso(904, '2026-03-20', '2026-04-30'), viejo(905, '2026-04-21')]).aviso_anterior, '2026-04-21');
      // Los emails de antes no dicen de qué vencimiento son: siguen como estaban
      assert.equal(casosDel(reprogramado({ emails: [de40(901, '2026-04-21 08:00:00')] }), '2026-05-10')[0].aviso_anterior, null);
    });
  });
```

- [ ] **Paso 2:** `node --test tests/metricas-reglas.test.js` → fallan los tests nuevos y los que miran `CLAVES`; ninguno más.
- [ ] **Paso 3: `avisoQueCuenta(avisos, fechaRegla)`**, arriba de `casoDelCiclo`. `avisos`: los de la regla que cuentan para un vencimiento, enviados y en orden (puede haber emails y, dentro de la ventana, una nota de otro vencimiento). Si el primero es de clase `'nota'` y su día es anterior a `fechaRegla`, el pedido es la siguiente de clase `'nota'`, del mismo `vencimiento` y de un día posterior: `{ cuenta: pedido, preaviso: primero }`. Si no, `{ cuenta: primero ?? null, preaviso: null }`.
- [ ] **Paso 4: `casoDelCiclo`** la usa con `enviados.filter(deLaRegla)`. `avisoRegla` y `avisoQueSeMuestra` salen de `cuenta`. `aviso_anterior`: con `venc` no null, de los enviados con `regla` (no `deLaRegla`, que mira el vencimiento que rige), clase `'nota'`, con `vencimiento` no null y distinto de `venc`, los del vencimiento del último; el día de su `avisoQueCuenta`, con la fecha de la regla de ese vencimiento. `avisoMostrado` pasa a dar el pedido formal en «Los casos», «Para completar» y las notas pendientes del modal. El comentario de `casosDe` dice las dos claves y que, con preaviso, el aviso de la regla es el pedido formal.
- [ ] **Paso 5:** `node --test tests/metricas-reglas.test.js tests/metricas-huellas.test.js` → todo pasa. Los tests de la spec del 17/12 siguen igual, sin tocarlos.
- [ ] **Paso 6: commit** `feat(metricas): con preaviso, el aviso que cuenta es el pedido formal`.

### Tarea 2: desde dónde se cuenta la redacción y la producción, y qué se ve

**Files:**
- Modify: `services/metricasReglas.js` (`inicioDeLaNota`, `hechosDe`, `medir`, `DEL_MODAL.produccion`, `notaDeLaFila`, `LINEAS_DEL_MODAL`, `comoSeCuentaEnElModal`, `filaDe`)
- Test: `tests/metricas-reglas.test.js` (un `describe` nuevo al final)

**Interfaces:**
- Consumes: `caso.preaviso` y `caso.aviso_anterior` (Tarea 1).
- Produces: en los hechos, `preaviso`, `avisoAnterior`, `inicioNota` e `inicioProduccion`. `inicioDeLaEntrega(fechas, entrega)` reemplaza a `inicioDeLaNota`; `fechas`: `{ inicioTramos, primerAviso, preaviso, avisoAnterior }`.

La regla de `inicioDeLaEntrega`, en este orden:
1. sin entrega, o con la entrega en `inicioTramos` o después: `inicioTramos`;
2. `preaviso`, si no es posterior a la entrega;
3. `avisoAnterior`, si no es posterior a la entrega;
4. `primerAviso`, si no es posterior a la entrega y hay `inicioTramos` o `avisoAnterior`;
5. `inicioTramos`.

`inicioProduccion` usa la misma función con el recibido, solo si hay `preaviso` o `avisoAnterior`; si no, `inicioTramos` (la regla del 17/12 sigue sin alcanzar a la interna).
Las guardas `h.inicioTramos !== null` de `medir` y de `filaDe` pasan a mirar `inicioProduccion` en lo terminado: un interno con el vencimiento corregido y el relevamiento entregado cuenta aunque no haya salido el aviso nuevo.

Con un `al` entre el preaviso y el pedido, el pedido todavía no pasó: `avisoRegla` e `inicioTramos` son el preaviso, `preaviso` es null y `avisoMostrado` no dice qué fue (`que` es el del pedido). Así, un caso leído hasta `al` da los mismos días que `casosDe` con ese hoy, salvo con dos correcciones del vencimiento en el mismo ciclo (el caso guarda un solo `aviso_anterior`): la página y la foto llaman siempre con `hoy` igual a `al`.

Los textos, con `QUE` = `la nota` en la redacción y `el relevamiento` en la producción, y nada cuando el inicio es `inicioTramos`:

| Cuándo | Renglón del modal | «Los casos» |
|---|---|---|
| hay `avisoAnterior` y no empieza en el preaviso, sin `inicioTramos` | `aviso del vencimiento anterior: el del nuevo todavía no salió` | `desde el aviso del vencimiento anterior, del dd/mm/aaaa` |
| ídem, con `inicioTramos` | `aviso del vencimiento anterior: QUE es anterior al del dd/mm/aaaa` | ídem |
| empieza en `preaviso` | `preaviso: QUE es anterior al pedido del dd/mm/aaaa` | `desde el preaviso, del dd/mm/aaaa` |
| si no | `primer aviso: QUE es anterior al del dd/mm/aaaa` (el de hoy) | `desde el primer aviso, del dd/mm/aaaa` (el de hoy) |

La línea de «Cómo se cuenta», al final de las del tramo, por las filas que cuentan y empiezan en el preaviso:
- redacción: `1 nota se entregó antes del pedido formal: se cuenta desde el preaviso.` / `5 notas se entregaron antes del pedido formal: se cuentan desde el preaviso.`
- producción: `1 relevamiento se entregó antes del pedido formal: se cuenta desde el preaviso.` / `5 relevamientos se entregaron antes del pedido formal: se cuentan desde el preaviso.`

- [ ] **Paso 1: los tests que fallan**, con casos armados a mano (`caso`) y, donde dice «con las fuentes», con `casosDel`:

```js
describe('desde dónde se cuenta, con preaviso o con el vencimiento corregido (spec 2026-12-21-metricas-preaviso-y-pedido-formal)', () => {
  const AL_01_10 = '2026-10-01';
  const enCorridos = (casos, opciones = {}) => vista(casos, { dias: 'corridos', al: AL_01_10, ...opciones });
  const conPreaviso = (datos = {}) => caso({
    dataset_id: 940, titulo: 'Dataset inventado', venc: '2026-08-31', aviso_regla: '2026-07-22', primer_aviso: '2026-07-15', inicio_tramos: '2026-07-22',
    fecha_regla: '2026-07-22', avisos_rpad: ['2026-07-15', '2026-07-22'], emails_rpad: [], aviso_que: 'Nota Digital 6/26',
    preaviso: '2026-07-15', aviso_anterior: null, ...datos
  });
  const conNota = (recibida, datos = {}) => conPreaviso({ nota_dgmit: notaDe(recibida, { numero: '90/26' }), ...datos });
  const interno = (recibido, datos = {}) => conPreaviso({
    gestion: 'interna', requiere_nota: null, aviso_regla: '2026-07-02', inicio_tramos: '2026-07-02', fecha_regla: '2026-07-02', primer_aviso: '2026-06-24',
    preaviso: '2026-06-24', avisos_rpad: ['2026-06-24', '2026-07-02'], cierre: '2026-08-03', como: 'actualizacion', abierto: false,
    aprobado: '2026-08-03 10:00:00', recibido, carga: '2026-08-03', cambio_id: 500, ...datos
  });
  const filas = (v, gestion, clave) => tramoDe(v, gestion, clave).modal.ciclos.map((c) => [c.desde, c.hasta, c.dias_texto, c.nota]);
  const DEL_PREAVISO = 'preaviso: la nota es anterior al pedido del 22/07/2026';

  it('la nota entre el preaviso y el pedido se cuenta desde el preaviso; después, desde el pedido', () => {
    const de = (recibida) => filas(enCorridos([conNota(recibida)]), 'externa', 'tramite')[0];
    assert.deepEqual(de('2026-07-15'), ['2026-07-15', '2026-07-15', 'En el día', DEL_PREAVISO]);
    assert.deepEqual(de('2026-07-17'), ['2026-07-15', '2026-07-17', '2 días corridos (2 hábiles)', DEL_PREAVISO]);
    assert.deepEqual(de('2026-07-21'), ['2026-07-15', '2026-07-21', '6 días corridos (4 hábiles)', DEL_PREAVISO]);
    assert.deepEqual(de('2026-07-22'), ['2026-07-22', '2026-07-22', 'En el día', '']);
    assert.deepEqual(de('2026-07-30'), ['2026-07-22', '2026-07-30', '8 días corridos (6 hábiles)', '']);
    // Anterior a todo aviso: el piso de 0, desde el pedido
    assert.deepEqual(de('2026-07-10'), ['2026-07-22', '2026-07-10', 'En el día', '']);
  });

  it('«Los casos», «Cómo se cuenta» y la respuesta del área', () => {
    const v = enCorridos([conNota('2026-07-17')]);
    assert.deepEqual(v.casos[0].aviso, { fecha: '2026-07-22', texto: '40 días corridos (28 hábiles) antes del vencimiento', que: 'Nota Digital 6/26' });
    assert.equal(v.casos[0].nota.texto, '2 días corridos (2 hábiles) desde el preaviso, del 15/07/2026');
    assert.deepEqual(tramoDe(v, 'externa', 'tramite').modal.como_se_cuenta, ['1 nota se entregó antes del pedido formal: se cuenta desde el preaviso.']);
    const dos = enCorridos([conNota('2026-07-17'), conNota('2026-07-20', { dataset_id: 941 }), conNota('2026-07-30', { dataset_id: 942 })]);
    assert.deepEqual(tramoDe(dos, 'externa', 'tramite').modal.como_se_cuenta, ['2 notas se entregaron antes del pedido formal: se cuentan desde el preaviso.']);
    // La respuesta sigue desde la entrega de la nota (17/07), y el pedido formal no es una reiteración
    assert.equal(tramoDe(v, 'externa', 'respuesta').en_curso.valor, duracion('2026-07-17', AL_01_10, 'corridos'));
    assert.deepEqual(v.resultados.reiteraciones.rpad, { ninguna: 1, una: 0, dos_o_mas: 0, total: 1 });
  });

  it('el relevamiento interno entre el preaviso y el pedido se cuenta desde el preaviso', () => {
    const v = enCorridos([interno('2026-06-30')]);
    assert.deepEqual(filas(v, 'interna', 'produccion'), [['2026-06-24', '2026-06-30', '6 días corridos (4 hábiles)', 'preaviso: el relevamiento es anterior al pedido del 02/07/2026']]);
    assert.deepEqual(tramoDe(v, 'interna', 'produccion').modal.como_se_cuenta, ['1 relevamiento se entregó antes del pedido formal: se cuenta desde el preaviso.']);
    assert.equal(v.casos[0].recibido.texto, '6 días corridos (4 hábiles) desde el preaviso, del 24/06/2026');
    assert.deepEqual(filas(enCorridos([interno('2026-07-13')]), 'interna', 'produccion').map((f) => [f[0], f[3]]), [['2026-07-02', '']]);
    // Sin preaviso ni aviso anterior (los emails de antes), la producción no mira el primer aviso
    assert.deepEqual(filas(enCorridos([interno('2026-06-30', { preaviso: null })]), 'interna', 'produccion'), [['2026-07-02', '2026-06-30', 'En el día', '']]);
  });

  it('en curso, el relevamiento interno va desde el pedido', () => {
    const abierto = interno(null, { cierre: null, como: null, abierto: true, aprobado: null, carga: null, cambio_id: null });
    assert.equal(tramoDe(enCorridos([abierto]), 'interna', 'produccion').en_curso.valor, duracion('2026-07-02', AL_01_10, 'corridos'));
  });

  it('con el vencimiento corregido, la nota sigue contando antes y después del aviso nuevo (con las fuentes)', () => {
    const viejo = (id, dia) => notaDeAviso(id, dia, '2026-05-31');
    const de = (notas, recibida, hoy) => {
      const v = vista(casosDel(reprogramado({ notas, notasDgmit: [notaDgmit({ id: 5, numero: '90/26', recibida })] }), hoy), { al: hoy, dias: 'corridos' });
      return [...filas(v, 'externa', 'tramite')[0], v.casos[0].nota.texto];
    };
    const PENDIENTE = 'aviso del vencimiento anterior: el del nuevo todavía no salió';
    const DESDE = 'desde el aviso del vencimiento anterior, del 21/04/2026';
    assert.deepEqual(de([viejo(905, '2026-04-21')], '2026-05-02', '2026-05-10'),
      ['2026-04-21', '2026-05-02', '11 días corridos (7 hábiles)', PENDIENTE, `11 días corridos (7 hábiles) ${DESDE}`]);
    assert.deepEqual(de([viejo(905, '2026-04-21'), notaDeAviso(907, '2026-07-22', '2026-08-31')], '2026-05-02', '2026-08-01'),
      ['2026-04-21', '2026-05-02', '11 días corridos (7 hábiles)', 'aviso del vencimiento anterior: la nota es anterior al del 22/07/2026', `11 días corridos (7 hábiles) ${DESDE}`]);
    // Con preaviso y pedido del vencimiento anterior: después del pedido, desde el pedido; antes, desde el preaviso
    const losDos = [viejo(905, '2026-04-14'), viejo(906, '2026-04-21')];
    assert.equal(de(losDos, '2026-05-02', '2026-05-10')[0], '2026-04-21');
    assert.deepEqual([de(losDos, '2026-04-16', '2026-05-10')[0], de(losDos, '2026-04-16', '2026-05-10')[3]], ['2026-04-14', PENDIENTE]);
    // Una nota anterior a todo aviso no tiene desde dónde contar
    const anterior = vista(casosDel(reprogramado({ notas: [viejo(905, '2026-04-21')], notasDgmit: [notaDgmit({ id: 5, recibida: '2026-04-10' })] }), '2026-05-10'), { al: '2026-05-10', dias: 'corridos' });
    assert.equal(cifraDel(anterior, 'externa', 'tramite'), null);
  });
```

Y estos, en el mismo `describe`:
  - «con el vencimiento corregido y preaviso del nuevo, manda el preaviso». `reprogramado` con avisos del 21/04 (vence 31/05), 15/07 y 22/07 (vence 31/08). Nota del 17/07: `['2026-07-15', '2026-07-17', '2 días corridos (2 hábiles)', 'preaviso: la nota es anterior al pedido del 22/07/2026']`. Nota del 02/05: desde el 21/04, `aviso del vencimiento anterior: la nota es anterior al del 22/07/2026`.
  - «un interno con el vencimiento corregido»: con `aviso_anterior` y sin aviso nuevo, la producción cuenta desde ese aviso, con su renglón y su frase; con uno en curso, no hay días hasta que sale el aviso nuevo.
  - «`al` entre el preaviso y el pedido»: un caso armado con los dos, leído al 20/07: anticipación 47, reiteraciones `ninguna: 1`, la nota del 17/07 con 2 días y sin renglón, y `como_se_cuenta` vacío. El caso de `casosDel` con hoy 01/08, leído al 20/07, da los mismos días que con hoy 20/07.
  - «el año siguiente no repite la línea»: `conNota` con preaviso, pedido y nota de diciembre de 2026 y la vista de 2027 al 10/01/2027: `como_se_cuenta` es `[]`, y «Los casos» dice `desde el preaviso, del 30/12/2026`.
  - «la foto y el Ciclo de vida»: `vistaDe` con `casosQueTocanElAnio` da lo mismo que con todos, y la etapa de la redacción de `etapasDe`, 2 días corridos y 2 hábiles.
  - «el vencimiento corregido al año siguiente: la nota cuenta en la foto del año en que se entregó». Un dataset con la próxima del 28/02/2027 corregida al 31/05/2027 el 05/01/2027, el aviso del 19/01 adelantado al 15/12/2026 y la nota el 17/12/2026. `casosDe` con `hoy: '2026-12-31'` y `vistaDe` de 2026: `cifra.valor` 2, `cifra.ciclos` 1. Con el aviso nuevo del 21/04/2027 y la vista de 2027 al 01/05/2027: `cifra` null (contó en 2026) y la fila de «Los casos», `2 días corridos (2 hábiles) desde el aviso del vencimiento anterior, del 15/12/2026`.
  - «el pedido formal en enero: en la foto del año, la nota de diciembre cuenta desde el preaviso, sin renglón». Un caso armado a mano, con el pedido de enero: vence el 14/02/2027 (regla, 05/01/2027), preaviso el 30/12/2026, pedido el 05/01/2027 y nota el 31/12/2026. Al 31/12/2026: `[desde, dias_texto, nota]` = `['2026-12-30', '1 día corrido (1 hábil)', '']`.
  - «un caso sin las claves nuevas se lee como antes». `conNota('2026-07-17')` sin `preaviso` ni `aviso_anterior`: la fila es la del 17/12, `primer aviso: la nota es anterior al del 22/07/2026`; y ningún texto de la vista dice null ni undefined (con el control que ya usa el archivo para eso).

Los hábiles de cada `assert` se comprueban con `duracion` antes de darlos por buenos.

- [ ] **Paso 2:** `node --test tests/metricas-reglas.test.js` → fallan solo los nuevos. Dos pasan desde antes y quedan de guarda: el relevamiento en curso y el caso sin las claves nuevas.
- [ ] **Paso 3: implementar** `inicioDeLaEntrega`, los hechos nuevos y los textos, con una sola función que diga el renglón y la frase de cada inicio, para que el modal y «Los casos» no se separen. `medir`, `DEL_MODAL.produccion` y `filaDe` usan `inicioProduccion` en lo terminado; en curso, `inicioTramos`.
- [ ] **Paso 4:** `node --test tests/metricas-reglas.test.js tests/metricas-huellas.test.js tests/metricas-cinta.test.js tests/metricas-grafico.test.js tests/reportes-pdf.test.js tests/reportes-frontend.test.js` → todo pasa, con `REFERENCIA_DE_LOS_PDF` sin retomar, y los tests de la spec del 17/12, sin tocarlos.
- [ ] **Paso 4 bis:** `tests/reportes-pdf.test.js:1026` cuida que la frase del 17/12 entre entera en «Los casos destildados»: se suma la del vencimiento anterior, que es más larga.
- [ ] **Paso 5: mutaciones.** Sacar de a una las líneas 2, 3 y 4 de la regla, y el pedido de `avisoQueCuenta`: cada una hace fallar al menos un test. Se deshacen.
- [ ] **Paso 6: commit** `feat(metricas): la redacción y el relevamiento, desde el preaviso o el aviso del vencimiento anterior`.

### Tarea 3: los documentos

**Files:**
- Create: `docs/temas/metricas-pdf.md`
- Modify: `docs/temas/metricas-y-reportes.md`, `docs/temas/metricas-modal.md`, `docs/temas/despliegue.md`, `CLAUDE.md` (solo «El mapa»)

- [ ] **Paso 1:** la sección «El PDF apaisado» pasa entera a `metricas-pdf.md`, con su encabezado, la spec de la que sale y sus tests. En `metricas-y-reportes.md` queda un renglón que manda ahí, y las menciones a «El PDF apaisado» apuntan al documento nuevo.
- [ ] **Paso 2:** `metricas-y-reportes.md`, en «Reglas»: qué aviso cuenta con preaviso y pedido, `preaviso` y `aviso_anterior`, desde dónde empiezan la redacción y la producción, el salto entre una nota del día anterior al pedido y una del mismo día, y los dos límites de la sección 8 de la spec. Se corrigen los renglones que hoy dicen otra cosa.
- [ ] **Paso 3:** `metricas-modal.md`: los renglones y las líneas nuevas. `despliegue.md`: el pendiente «Antes de las 8:05 del 10/01/2027», con lo que pasa si no se despliega. `CLAUDE.md`: la fila `| Métricas: el PDF apaisado y el Informe anual | metricas-pdf.md |`, con el nombre entre comillas invertidas como las demás.
- [ ] **Paso 4:** `node --test tests/documentos.test.js` → pasa. `.claude/rules/metricas-y-reportes.md` es ruta protegida: su línea nueva queda como pendiente del usuario.
- [ ] **Paso 5: commit** `docs(metricas): el preaviso y el pedido formal, y el PDF en su documento`.

### Tarea 4: comprobar y entregar (la sesión, no un subagente)

- [ ] Con la base local en solo lectura, fuera del repo: antes y después, ciclo por ciclo. Sin los pedidos formales no cambia nada. Con los pedidos formales sumados en memoria cambian solo los ciclos con preaviso, y las cifras son las que vio el usuario.
- [ ] Revisión de la rama con Fable 5.2 y esfuerzo alto; se arregla lo que encuentre.
- [ ] Con CONTENEDOR LIBRE, `npm test` completo antes (main) y después (la rama).
- [ ] Merge en main (squash) y push, si todo da bien.
- [ ] Kit `RPAD-deploy-notas-antes-del-aviso` contra 0d7f3d9: `services/metricasReglas.js`, sin SQL, con Restart, su vuelta atrás y su `PASOS.txt`.
