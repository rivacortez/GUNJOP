# Metodología

## Datos

| Ítem                   | Detalle                                                                                                                                               |
| ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| Fuente                 | Base de datos de solo lectura provista por el reto, vía un túnel SSH que abre el autor (análisis offline y modo live de la API)                                                      |
| Tablas                 | 2: `ciclos` (8,747 filas) y `telemetria` (~2.26 M filas)                                                                                              |
| Periodo                | 2026-08-15 a 2026-09-14; 6 volquetes, 2 guardias (A/B), 9 palas                                                                                       |
| Salida                 | Agregados en `data/derived/` (CSV) y JSON de la app; sin filas crudas ni nombres                                                                      |
| Alcance de la consulta | Características por ciclo calculadas en el servidor con un join por rango sobre un índice (camión, fecha_hora); no se descargó la telemetría completa |

## Joins y limpieza

| Problema                                                     | Tratamiento                                                                                          |
| ------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------- |
| IDs de camión: `CA01` en `ciclos` vs `CA-01` en `telemetria` | Normalizar antes de cualquier join                                                                   |
| `combustible` no es nivel de tanque                          | Es un contador acumulado con saltos; se usa la diferencia por tramo, en unidades de contador         |
| Frecuencia de muestreo desigual                              | De 3.3 s (CA-13) a 46.3 s (CA-03); se exige telemetría suficiente por ciclo (5,352 usables)          |
| Dos conteos de «usables»                                     | 5,352 = ciclos con telemetría suficiente para el análisis de combustible (criterio estricto). La app muestra 7,199 «con telemetría utilizable» (criterio más amplio); no son comparables |
| Filas sin registro o con balanza = 0                         | Comparaciones sobre los 8,664 ciclos con ambos valores; el promedio comparable de balanza es 234.4 t |
| Variantes de `frente`                                        | Normalizadas; 33 vacías                                                                              |
| Mineral vs estéril                                           | Por nombre de destino (CHANCADORA/STK = mineral; BOT/DIQ = estéril): **supuesto**                    |

## Pruebas estadísticas

| Prueba                   | Para qué                                              | Cómo                                                                                                     |
| ------------------------ | ----------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| Registro vs balanza      | Mostrar la relación negativa                          | OLS, deciles de carga, Spearman excluyendo balanza < 150 t                                               |
| Rankings                 | Ver si el registro ordena bien                        | Correlación de rango de medias de grupo, n ≥ 50                                                          |
| Efectos fijos            | Aislar el efecto del peso sobre el combustible        | Efectos fijos camión × origen × destino, controlando distancia                                           |
| Errores cluster-robustos | Los viajes de una misma guardia no son independientes | CR1; clusters = camión × guardia × fecha de guardia (242). El IC pasó de ±0.064 a ±0.0665                |
| Placebo                  | Descartar que el combustible suba por otra causa      | Mismo modelo con el combustible del **regreso sin carga**: 0.009 ±0.063, ~0                                  |
| Relevo                   | Ubicar la pérdida                                     | Duración por fase según hora de inicio; ciclos por hora vs hora mediana; huecos entre ciclos (mediana 0) |

Qué **no** puede probar el análisis: un offset constante de la balanza (por ejemplo, todas las lecturas 3 % altas). Eso necesita báscula.

## Verificador (cierra el ciclo)

Compara dos periodos de una métrica y **descubre** el veredicto; no está predeterminado.

| Elemento      | Detalle                                                                                                                              |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| Estadístico   | Diferencia de medianas (o de proporciones) entre periodos                                                                            |
| Incertidumbre | Bootstrap por clusters, B = 2000, generador mulberry32, semilla 20261217; clusters = camión × guardia × fecha operativa              |
| Mínimos       | n mínimo y clusters mínimos por periodo (p. ej. relevo: 30 y 20; mínimo 5 días)                                                      |
| Veredictos    | mejora significativa · empeoramiento significativo · sin diferencia significativa · datos insuficientes · condiciones no comparables |

### Comparabilidad

Antes de decidir un veredicto se revisa que ambos periodos sean comparables.

| Chequeo                  | Qué mide                                                   |
| ------------------------ | ---------------------------------------------------------- |
| Mezcla horaria           | Distancia de variación total entre distribuciones por hora |
| Mezcla de rutas          | Origen → clase de destino                                  |
| Camiones activos por día | Diferencia relativa                                        |
| Proporción de mineral    | Diferencia en puntos                                       |

Tolerancia de cada métrica: ~1.5 × el mayor cambio semana a semana entre W34 y W37. Para el relevo: hora 0.13, ruta 0.40, camiones 0.15, mineral 0.26 puntos. Si falla un chequeo, el veredicto es «condiciones no comparables».

### Paridad Python ↔ TypeScript

| Ítem             | Detalle                                                                                                                                             |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| Implementaciones | `analysis/verify.py` y `app/src/verify/compare.ts`                                                                                                  |
| Prueba           | `analysis/parity_test.py` (`npm run parity`, requiere los datos crudos, no publicados): ambas corren 7 fixtures compartidos; resultado `ALL PASS`                                             |
| Trampa           | `sum()` de Python 3.12 usa suma compensada; hizo falta una suma secuencial para igualar a JS al último dígito                                       |
| Privacidad       | El CSV crudo se procesa en un Web Worker del navegador; solo se guarda el resumen (métrica, periodos, n, clusters, efecto, IC, chequeos, veredicto) |

### Resultado retrospectivo (sin intervención documentada)

| Métrica                              | Base W33–35                       | Siguiente W36–38                  | Veredicto                                               |
| ------------------------------------ | --------------------------------- | --------------------------------- | ------------------------------------------------------- |
| Regreso sin carga en el relevo (mediana) | 21.34 min (n = 276, 168 clusters) | 26.32 min (n = 184, 127 clusters) | **Empeoramiento significativo**, IC 95 % [+2.35, +7.77] |
| Otras métricas                       |                                   |                                   | Sin diferencia significativa                            |

Es un descubrimiento, no una validación de la herramienta. La causa no se atribuye.

## Reproducibilidad

```
psql -X -w -f sql/01_cycle_telemetry_features.sql   # y 02, 03; vía túnel
python -I analysis/01_register_and_impact.py        # y 02, 03
```

Cada cifra de la app tiene «¿De dónde sale?» con su script y su archivo derivado (`app/src/lib/sources.ts`). Detalle y lista de salidas publicables: [FINDINGS.md](../analysis/FINDINGS.md#reproduce).

## Limitaciones

1. El registro como carga objetivo es un supuesto.
2. Calibración absoluta no testeable aquí.
3. Cobertura de telemetría desigual.
4. Unidades de combustible desconocidas.
5. Mineral/estéril por nombre de destino.
6. Mecanismo de la relación negativa del registro, desconocido.
