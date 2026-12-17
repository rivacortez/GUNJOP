# brecha.

**Lo que tu operación no ve, también le cuesta.**

En un mes de operación (15-ago a 14-sep de 2026, 6 volquetes, 8,747 ciclos), las balanzas a bordo midieron **+10.7 % (195.8 kt) más** que el registro de despacho, y nadie concilia las dos cifras.

![Registro de despacho vs balanza de los camiones](docs/img/01-registro-vs-balanza.png)

> Los datos son del titular del reto. Los agregados mostrados están sujetos a autorización del titular de los datos para su publicación.

## En 1 minuto

| Hallazgo                                                  | Cifra                                                                                                                                | Qué hacer                                                                             |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------- |
| Balanza vs registro de despacho                           | +10.7 % (+195.8 kt) en el mes; estable cada semana (9.0 %–11.3 %)                                                                    | Auditar **ambas** mediciones: báscula en 2–3 camiones y regla de cálculo del despacho |
| Relevo de guardia escondido en el ciclo                   | Ciclos que empiezan al relevo: ~40 vs ~20 min. Regreso sin carga: 22.8 vs 5.5 min. Hasta ~68 kt/mes (máximo posible, no una promesa) | Reubicar el traspaso y pilotear el protocolo de relevo                                |
| CA-03 casi sin señal                                      | ~453 h sin telemetría                                                                                                                | TI / telemetría: revisar la transmisión                                               |
| Sobrecarga (**solo si** el registro es la carga objetivo) | 63 % de viajes sobre 110 %; 393 viajes sobre 120 %. Calibración pendiente                                                            | Definir la carga objetivo antes de actuar                                             |

## Míralo

- Video: [Recorrido por la app (4:35)](https://github.com/rivacortez/GUNJOP/releases/download/v1.0/brecha-recorrido.mp4)
- Video: [El hallazgo explicado (2:49)](https://github.com/rivacortez/GUNJOP/releases/download/v1.0/brecha-explicacion.mp4)
- Guía de cada vista: [docs/vistas.md](docs/vistas.md)

| Inicio                                           | Descubrimiento (detalle)                                                           |
| ------------------------------------------------ | ---------------------------------------------------------------------------------- |
| ![Inicio](docs/screenshots/vista-inicio.png)     | ![Detalle de un descubrimiento](docs/screenshots/vista-descubrimiento-detalle.png) |
| **Decisión**                                     | **Verificador**                                                                    |
| ![Decisión](docs/screenshots/vista-decision.png) | ![Verificador](docs/screenshots/vista-verificador.png)                             |

## 1. Qué encontré

Sobre los 8,664 ciclos con ambos valores, la balanza suma 2,030,905 t y el registro 1,835,101 t: **+10.7 %** (+195.8 kt; kt = miles de toneladas). No es un mal día ni un camión: la diferencia se repite cada semana.

El registro además se mueve en sentido contrario a la balanza (Spearman −0.63; [glosario](docs/glosario.md)): cuanto más pesado marca la balanza un viaje, menos anota el registro. En orígenes es claro (ρ −0.79, n = 8); en palas es débil y no concluyente (ρ −0.58, n = 9, p ≈ 0.10).

Tres niveles de evidencia:

| Afirmación                                                                                                       | Nivel                                                         |
| ---------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| Registro y balanza no coinciden (ambos números están en la misma fila de cada viaje)                             | **Observable**                                                |
| La balanza sigue mejor las **variaciones** de carga (combustible en tramo cargado; placebo del regreso sin carga ~0) | **Indirecta**                                                 |
| La balanza marca los kilos exactos                                                                               | **Calibración pendiente**: nada en estos datos puede probarlo |

Otros hallazgos (chancadoras +12.4 % de mineral sobre lo registrado, relevo, combustible, sobrecarga): [docs/hallazgos.md](docs/hallazgos.md).

## 2. Por qué importa

| Impacto     | Para la operación                                                                                    |
| ----------- | ---------------------------------------------------------------------------------------------------- |
| Toneladas   | Producción y conciliación con planta parten de cifras distintas; hay que decidir cuál es la oficial  |
| Chancadoras | El balance metalúrgico (ley × tonelaje) parte de un tonelaje menor al que llega: +10.8 % a +13.5 %   |
| Rankings    | Un bono por toneladas registradas premia a los orígenes que en realidad mueven menos                 |
| Relevo      | ~290 ciclos/mes y 153 camión-hora perdidos, dentro del regreso sin carga, sin figurar como demora        |
| Neumáticos  | **Si** el registro fuera la carga objetivo (~212 t, supuesto), 63 % de los viajes superaría el 110 % |

No se calculan soles: faltan ley, precio y la unidad del contador de combustible.

## 3. Cómo lo verifiqué

- **Solo lectura:** base provista por el reto, con usuario sin escritura y transacción de solo lectura. La telemetría se resume por ciclo en el servidor; no se descargó completa.
- **Incertidumbre:** bootstrap por clusters (camión × guardia × fecha), B = 2000, semilla 20261217. El combustible usa efectos fijos y errores cluster-robustos (242 clusters), con placebo.
- **Paridad:** el verificador existe en Python y en TypeScript; 7 fixtures compartidos (`ALL PASS`) y recálculo desde el CSV (28/28 global, 174/174 semanal). Ambas pruebas requieren los datos crudos, no publicados.
- **Tests:** suites de la app (`npm test`) y de la API (pytest, con un test de privacidad sobre base sintética).
- **Trazabilidad:** cada cifra de la app tiene «¿De dónde sale?» con su script.

Método completo: [docs/metodologia.md](docs/metodologia.md).

## 4. Qué descarté

| Hipótesis                               | Veredicto       | Razón                                                                         |
| --------------------------------------- | --------------- | ----------------------------------------------------------------------------- |
| La balanza está rota                    | No sustentada   | Responde al combustible (placebo ~0); la calibración absoluta **no** se probó |
| FR01 carga mejor                        | Descartada      | Solo carga ripios (más liviano)                                               |
| El sobrepeso lo causa una pala          | Descartada      | Las 7 palas de TAJO JUSTA promedian 235–238 t                                 |
| Guardia A vs B                          | Descartada      | 62.6 % vs 64.4 % sobre 110 %                                                  |
| Errores de timestamps                   | Descartada      | 0 fases desordenadas                                                          |
| Relevo en huecos entre ciclos («885 h») | Descartada      | Eran 86 periodos de camión detenido                                           |
| Operadores, exceso de velocidad         | No concluyentes | Sin control por hora ni tráfico; sin límite de sitio                          |

**Límites:** la calibración absoluta sigue pendiente; el registro como carga objetivo es un supuesto; el agente corre solo en local; no hay prueba con usuarios reales. Lista completa: [docs/hallazgos.md](docs/hallazgos.md#limitaciones-y-próximos-pasos).

## 5. Lo que construí

- **brecha.**, una app donde la unidad es la **decisión pendiente**, no el indicador: decidir → ejecutar → medir, con la evidencia a la vista. Un **verificador** compara dos periodos y da uno de cinco veredictos; en datos reales, el regreso sin carga del relevo pasó de 21.34 a 26.32 min (empeoramiento significativo; no valida la herramienta). Guía: [docs/vistas.md](docs/vistas.md).
- **Agente de descubrimientos** (OpenAI, solo en local): toda cifra sale de 12 herramientas Python, un Evidence Gate determinístico decide qué se muestra y un humano aprueba o descarta. «Pregúntale al agente» responde con guardrails (límites de uso, solo lectura, citas verificadas). Probado en vivo el 17 dic 2026. Detalle: [docs/agente.md](docs/agente.md).
- **Verificación desde la base en vivo** (`GET /verify`), de solo lectura. Arquitectura: [docs/arquitectura.md](docs/arquitectura.md).

## 6. Cómo ejecutarlo

```bash
cd app && npm ci && npm run dev
```

Usa los datos agregados incluidos, sin API ni credenciales. Modo live, agente y despliegue: [docs/ejecutar.md](docs/ejecutar.md).

## Más detalle

[Hallazgos](docs/hallazgos.md) · [Metodología](docs/metodologia.md) · [Glosario](docs/glosario.md) · [Arquitectura](docs/arquitectura.md) · [Agente](docs/agente.md) · [Vistas](docs/vistas.md) · [Ejecutar](docs/ejecutar.md) · [Seguridad](docs/seguridad.md) · [IA.md](IA.md) · [Prueba de usabilidad](docs/usability-test.md) · [FINDINGS](analysis/FINDINGS.md)
