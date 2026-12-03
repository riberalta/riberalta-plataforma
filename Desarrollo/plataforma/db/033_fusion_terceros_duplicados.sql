-- =============================================================================
-- 033 · Fusión de terceros duplicados (DML, no DDL) — task 032 §1
-- =============================================================================
-- No crea ni borra ninguna columna ni tabla. Reasigna el FK `terceros.id` en
-- las nueve tablas que cuelgan de él y borra la fila duplicada de
-- `canonico.terceros`. El riesgo es el mismo que el de un cambio de esquema
-- (dinero real de personas reales), así que sigue el mismo protocolo: número
-- reservado, rollback escrito, probado serie completa + ciclo aplicar →
-- revertir → aplicar contra una desechable.
--
-- 🚨 NUNCA aplicada a producción por esta sesión — task 032 §1.3, paso 5: se
-- presenta a Alex con el hallazgo de Jorge Arozarena Meldahl (ver abajo) antes
-- de tocar producción. Solo probada contra una copia desechable real.
--
-- ---------------------------------------------------------------------------
-- Los seis pares — verificados contra producción el 5-sep-2026
-- ---------------------------------------------------------------------------
-- Para cada par, la fila "oficial" es la que ya tiene fila en
-- `canonico.inversionistas` (la identidad del cap table); la "duplicada" es la
-- que no tiene inversionista y sostiene dinero que hoy `lectura.v_capital` no
-- puede mostrar porque el join es por `tercero_id`.
--
--   Oficial                          Duplicado             Movimientos reasignados
--   --------------------------------  --------------------  ------------------------------
--   AHE                               Desarrolladora AHE    4 aportacion,  $15,597,600.00
--   Josef Schatz Rapaport             Josef Schatz          1 retorno_capital, $3,907,929.42
--   Carlos Schatz Zaga                Carlos Schatz         1 retorno_capital, $1,563,171.77
--   Marcos Schatz Zaga                Marcos Schatz         1 retorno_capital, $1,563,171.77
--   Edher Acevedo Olivera             Edher Acevedo         1 retorno_capital, $1,000,000.00
--   Santiago de la Selva Hierro       Santiago de la Selva  2 retorno_capital, $2,553,571.43
--
-- Verificado además, fila por fila, que estos seis duplicados NO tienen
-- ninguna fila en las otras ocho tablas (`plan_pagos`, `gastos`,
-- `pagos_recibidos`, `traspasos_internos`, `inversionistas`, `unidades_venta`,
-- `contratos_obra`, `prestamos`) — solo en `movimientos_capital`. El script
-- reasigna las nueve de todos modos, por si esto cambia en otra copia de la
-- base o en una carga posterior, y porque es la promesa del task 032 §1.2: un
-- duplicado de cliente o proveedor en cualquiera de las otras siete tablas
-- queda igual de roto si no se corrige aquí.
--
-- ⚠️ **Corrección al hallazgo original del task 032 §1.2 sobre Jorge Arozarena
-- Meldahl, medida en desechable al escribir este archivo.** El task doc
-- asumía que los $5,950,000.00 del duplicado "Jorge Arozarena Meldahl" eran
-- `aportacion` mal tipada. Verificado contra los datos reales: las dos filas
-- (`egresos:419` $2,750,000.00 y `egresos:449` $3,200,000.00) son
-- `retorno_capital` con concepto "Retorno de inversion", no `aportacion`. Si
-- se fusionara, `v_capital.distribuido` de "Jorge Manuel Arozarena Meldahl"
-- subiría de $0 a $5,950,000.00 (MOIC 0.85), no `aportado` — el socio ya
-- comprometió sus $7,000,000.00 (3 movimientos `aportacion` que ya cuadran
-- exacto con `capital_comprometido`) y ya recibió el 85% de vuelta, que es un
-- MOIC parcial normal, no la anomalía de "aportó 85% más de lo comprometido"
-- que describía el hallazgo original. **Este par SIGUE sin incluirse en esta
-- migración** — la razón para excluirlo cambia (ya no hay nada raro que
-- decidir, el retorno de capital es un hecho normal), pero la decisión de no
-- tocarlo en este task no cambia: no estaba aprobado por Alex y no es de los
-- seis pares confirmados. Que se corrija en un task aparte, con este dato ya
-- correcto.
--
-- ⚠️ El par `Ernesto Mariscal` / `Ernesto Mariscal Gorozpe` tampoco se incluye
-- — sus movimientos suman $0.00 (task 032 §1.2), cero beneficio y cero riesgo
-- de fusionarlo hoy.
-- =============================================================================

begin;

do $$
declare
  v_organizacion_id uuid;
  v_oficial_id       uuid;
  v_duplicado_id     uuid;
  r                  record;
  v_movidos          bigint;
begin
  select id into v_organizacion_id
  from canonico.organizaciones
  where slug = 'riberalta';

  if v_organizacion_id is null then
    -- No es un error: esta migración corre en la fase de esquema de
    -- `aplicar.sh`, ANTES de que `--cargar` siembre `organizaciones.csv`. Una
    -- base recién creada (o cualquier instalación futura sin este tenant)
    -- no tiene nada que fusionar todavía. Se sale del bloque entero sin
    -- tronar; cuando la organización exista (con datos de capital o sin
    -- ellos), el resto de la lógica decide qué hacer par por par.
    raise notice 'No existe la organización "riberalta" en esta base — nada que fusionar, se sale.';
    return;
  end if;

  for r in
    select * from (values
      ('AHE',                        'Desarrolladora AHE'),
      ('Josef Schatz Rapaport',      'Josef Schatz'),
      ('Carlos Schatz Zaga',         'Carlos Schatz'),
      ('Marcos Schatz Zaga',         'Marcos Schatz'),
      ('Edher Acevedo Olivera',      'Edher Acevedo'),
      ('Santiago de la Selva Hierro','Santiago de la Selva')
    ) as pares(oficial, duplicado)
  loop
    select id into v_oficial_id
    from canonico.terceros
    where organizacion_id = v_organizacion_id and nombre = r.oficial;

    select id into v_duplicado_id
    from canonico.terceros
    where organizacion_id = v_organizacion_id and nombre = r.duplicado;

    if v_oficial_id is null and v_duplicado_id is null then
      -- Ninguno de los dos existe: una base sin datos de capital sembrados
      -- (la desechable de `db/desechable.sh` no carga `inversionistas` ni
      -- `movimientos_capital` — `salida/carga.sql` no los trae). No es un
      -- error: es "aquí no hay nada que fusionar todavía". Se salta para que
      -- la serie completa desde cero (protocolo del task_template §7) no
      -- truene contra una base que no tiene esta organización con datos
      -- reales de capital.
      raise notice 'Par "%"/"%": ninguno de los dos existe en esta base, se salta.', r.oficial, r.duplicado;
      continue;
    end if;

    if v_duplicado_id is null then
      -- Idempotente: si ya se corrió esta migración (o alguien fusionó el par
      -- a mano), el duplicado ya no existe. Se salta en vez de tronar, para
      -- que reaplicar la serie completa desde cero no falle en un re-run.
      raise notice 'Par "%"/"%": el duplicado ya no existe, se salta.', r.oficial, r.duplicado;
      continue;
    end if;

    if v_oficial_id is null then
      -- Este SÍ es un error real: hay dinero colgado del duplicado y nadie a
      -- quien reasignárselo porque el nombre "oficial" no calza. Truena en
      -- vez de perder el dinero en silencio.
      raise exception
        'Existe el duplicado "%" pero no el oficial "%" en la organización riberalta — revisa el nombre exacto antes de continuar.',
        r.duplicado, r.oficial;
    end if;

    update canonico.plan_pagos        set cliente_id      = v_oficial_id where cliente_id      = v_duplicado_id;
    update canonico.gastos            set beneficiario_id = v_oficial_id where beneficiario_id = v_duplicado_id;
    update canonico.pagos_recibidos   set cliente_id      = v_oficial_id where cliente_id      = v_duplicado_id;
    update canonico.traspasos_internos set beneficiario_id = v_oficial_id where beneficiario_id = v_duplicado_id;
    update canonico.inversionistas    set tercero_id      = v_oficial_id where tercero_id      = v_duplicado_id;

    update canonico.movimientos_capital set tercero_id = v_oficial_id where tercero_id = v_duplicado_id;
    get diagnostics v_movidos = row_count;

    update canonico.unidades_venta    set cliente_id      = v_oficial_id where cliente_id      = v_duplicado_id;
    update canonico.contratos_obra    set tercero_id      = v_oficial_id where tercero_id      = v_duplicado_id;
    update canonico.prestamos         set acreedor_id     = v_oficial_id where acreedor_id     = v_duplicado_id;

    delete from canonico.terceros where id = v_duplicado_id;

    raise notice 'Fusionado: "%" (duplicado, %) -> "%" (oficial, %). % movimiento(s) de capital reasignado(s).',
      r.duplicado, v_duplicado_id, r.oficial, v_oficial_id, v_movidos;
  end loop;
end $$;

commit;
