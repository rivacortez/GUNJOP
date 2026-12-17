# Hallazgos

Periodo: 15-ago a 14-sep de 2026, 6 volquetes, 8,747 ciclos. Fuente de cada cifra: [analysis/FINDINGS.md](../analysis/FINDINGS.md). «Balanza» = lectura de la balanza a bordo (`toneladas_reales`), no peso verdadero.

> Publicación de los agregados sujeta a autorización del titular de los datos.

## Niveles de evidencia

| Nivel         | Qué afirma                            | Soporte                                          |
| ------------- | ------------------------------------- | ------------------------------------------------ |
| 1. Observable | Hay discrepancia registro vs balanza  | Ambos valores en la misma fila de cada ciclo     |
| 2. Indirecto  | La balanza sigue variaciones de carga | Combustible (placebo ~0) y densidad del material |
| 3. Pendiente  | La balanza mide peso absoluto bien    | Requiere báscula; no testeable con estos datos   |

## H1. Registro y balanza no coinciden — nivel 1

![Registro vs balanza](img/01-registro-vs-balanza.png)

| Cifra                   | Valor                                                                               |
| ----------------------- | ----------------------------------------------------------------------------------- |
| No registrado en un mes | **195,804 t (+10.7 %)**: 2,030,905 t balanza vs 1,835,101 t registro (8,664 ciclos) |
| Estabilidad             | 9.0 %–11.3 % cada semana (W33–W38): sistémico. W33 y W38 son parciales (W38: 207 ciclos) |
| Relación                | registro ≈ 231.9 − 0.086 × balanza; Spearman −0.63 (con balanza ≥ 150 t)            |
| Por decil de carga      | El registro **baja** de 214.8 a 210.4 t mientras la balanza **sube** de 201 a 253 t |
| Poder informativo       | Desviación estándar del registro 2.3 t vs ~12 t de la balanza                       |

Mecanismo desconocido (candidatos: estimación volumétrica, conteo de cucharones, regla manual). **Acción:** auditar ambas mediciones antes de elegir referencia.

## H2. La balanza sigue variaciones de carga — nivel 2

![Combustible y placebo](img/04-combustible-placebo.png)

| Cifra                             | Valor                                                                                           |
| --------------------------------- | ----------------------------------------------------------------------------------------------- |
| Pendiente tramo cargado           | **+0.084** unidades de contador por t, IC 95 % ±0.067 → [0.017, 0.150]; 242 clusters, n = 3,962 |
| Placebo (retorno vacío)           | 0.009 ±0.063: indistinguible de cero                                                            |
| Cuartil más pesado vs más liviano | +8.5 % combustible por km (1.364 vs 1.256; n = 929 + 929)                                       |
| Por el peso extra (22.6 t/viaje)  | +13.6 % de combustible cargado (2.8 %–24.4 %); ~16.4 k unidades/mes (3.4 k–29.4 k)              |
| Densidad                          | Stock OXI 3 240.3 t, Magnetita 239.3, TAJO JUSTA 236.1, ripios 198.9                            |

El IC excluye cero por poco: es evidencia de apoyo, no concluyente. La densidad muestra que la balanza responde al material, **no** que esté calibrada.

## H3. Chancadoras reciben más de lo registrado — nivel 1 (supuesto: clasificación por nombre)

![Chancadoras](img/02-chancadoras.png)

| Destino                              | Balanza   | Registro  | Diferencia          |
| ------------------------------------ | --------- | --------- | ------------------- |
| CHANCADORA_OXI                       | 232,417 t | 204,826 t | +27.6 kt (+13.5 %)  |
| CHANCADORA_SUL                       | 91,370 t  | 82,470 t  | +8.9 kt (+10.8 %)   |
| Mineral total (chancadoras + stocks) |           |           | +56,967 t (+12.4 %) |

**Acción (planta):** rehacer la conciliación ago–sep con tonelaje de balanza y revisar ley de cabeza y recuperación.

## H4. El relevo se esconde dentro del ciclo — nivel 1

![Ciclo por hora](img/03-ciclo-por-hora.png)

| Cifra                           | Valor                                                                                            |
| ------------------------------- | ------------------------------------------------------------------------------------------------ |
| Ciclos que empiezan 06 h y 18 h | Mediana **~40 min vs 20 min**                                                                    |
| Dónde está el exceso            | Retorno vacío: mediana 23.7 vs 5.5 min                                                           |
| Impacto                         | ~290 ciclos/mes menos ≈ **68 kt** de balanza (3.3 % de ciclos); 153 camión-hora sobre la mediana |

El turno cambia a las 07:00 y 19:00. Se registra como retorno largo, no como demora. **Acción (supervisores):** mover el traspaso para que no ocurra durante el retorno vacío.

## H5. Rankings por registro: orígenes al revés, palas débil — nivel 1

| Cifra         | Valor                                              |
| ------------- | -------------------------------------------------- |
| Palas         | Spearman −0.58 (n = 9, p ≈ 0.10; −0.40 sin FR01, no significativo): inversión débil, sobre todo por FR01 |
| Orígenes      | Spearman −0.79 (n = 8; −0.68 sin ripios): inversión clara |
| FR01 (ripios) | Mayor registro (215.5 t) y menor balanza (198.9 t) |

Grupos con n ≥ 50. Un KPI de orígenes por registro ordena al revés; uno de palas, solo con poca confianza. Conviene no usar el registro como base de incentivos hasta auditarlo.

## H6. Sobrecarga, **si** el registro es la carga objetivo — supuesto

| Cifra                                            | Valor                                                        |
| ------------------------------------------------ | ------------------------------------------------------------ |
| Viajes sobre 110 % (regla 10/10/20 permite 10 %) | **63.4 %**                                                   |
| Viajes sobre 120 % (permite 0 %)                 | **4.5 % (393 viajes)**; 269 en TAJO JUSTA, 65 en Stock OXI 3 |
| Sobreregistro en ripios                          | −7.7 %; 37.8 % de viajes de FR01 bajo 90 % del registro      |

Este hallazgo depende del supuesto: el modelo de camión y la carga objetivo no están en la base.

## H7. Telemetría e higiene de datos

| Ítem                | Dato                                                                         |
| ------------------- | ---------------------------------------------------------------------------- |
| Cobertura           | 5,352 de 8,747 ciclos usables para combustible                               |
| CA-03               | 695 ciclos sin telemetría, 452.6 h de huecos > 5 min                         |
| CA-13               | 2,841 lecturas de caudal negativas, 492 descensos de contador                |
| `cota`              | Toda NULL en CA-13 y CA-23                                                   |
| Ciclos sin registro | 50 (7,272 t de balanza invisibles); 20 con balanza = 0; 38 sin balanza       |
| Otros               | 33 sin `frente`, 2 variantes de escritura de `frente`, IDs `CA01` vs `CA-01` |

## Hallazgos descartados o no concluyentes

Ver la tabla completa en el [README](../README.md#4-qué-descarté) y en [FINDINGS.md](../analysis/FINDINGS.md).

## Quién actúa

| Responsable                      | Acción                                                                                                      |
| -------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| Despacho / reporte de producción | Publicar ambas fuentes lado a lado con la brecha por origen y destino cada guardia; luego elegir referencia |
| Planta                           | Conciliación de chancadoras con tonelaje de balanza                                                         |
| Mantenimiento                    | Pesaje en báscula de 2–3 camiones; control 10/10/20 si el objetivo es ~212 t                                |
| Operaciones / carguío            | Cargar por objetivo de carga por material; revisar FR01                                                     |
| Supervisores de guardia          | Reubicar el traspaso                                                                                        |
| TI / telemetría                  | Arreglar CA-03, signo de caudal CA-13, cota en CA-13 y CA-23, convención de IDs                             |

## Limitaciones y próximos pasos

**Limitaciones**

- La calibración absoluta sigue pendiente: este análisis no dice cuál medición es la correcta.
- La evidencia del combustible es **media** (el IC excluye cero por poco; unidades de contador).
- Operadores y exceso de velocidad: no concluyentes.
- El resultado retrospectivo (relevo 21.34 → 26.32 min) **no** es validación independiente de la herramienta.
- El registro como carga objetivo es un supuesto; mineral/estéril se clasifica por nombre de destino.
- El agente de descubrimientos se probó en vivo una vez (17 dic 2026), pero no corre en un despliegue público: necesita el túnel a la base, que solo existe en la máquina del autor.
- No hay prueba con usuarios reales: [usability-test.md](usability-test.md) es un protocolo más una autoevaluación heurística.

**Próximos pasos**

1. Auditar ambas mediciones: báscula en 2–3 camiones y revisión de la regla de cálculo del despacho.
2. Pilotear el protocolo de relevo durante 3 semanas y verificar el resultado con el verificador (meta: 18.48 min).
