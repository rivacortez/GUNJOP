# Guía de vistas de brecha.

**En 3 líneas**

- **Qué hace:** convierte los datos de acarreo en decisiones operativas con evidencia, responsable y medición posterior.
- **Para quién:** gerente de operaciones, jefe de guardia, despacho, planta, mantenimiento y planificación.
- **Qué valor da:** muestra lo que el reporte no ve (la balanza mide **+10.7 %** más que el registro; el relevo dura **~40 min** donde lo normal es **~20 min**) y comprueba después si lo que se hizo funcionó.

## Si tienes 2 minutos

1. **Inicio**: lee la decisión #1 y pulsa **Tomar la decisión**.
2. **Descubrimientos**: revisa lo que encontró el agente y abre uno con **Ver evidencia y decidir →**.
3. **Decisión**: registra qué decides (Decidir), cómo lo harás (Ejecutar) y cómo lo medirás (Medir).
4. **Medir**: con la base conectada (modo live), la app lee el «después» y te dice si el indicador mejoró; sin conexión, puedes cargar un CSV.

> Todas las cifras son agregadas y de un periodo histórico (15 ago – 14 set 2026). La app no está conectada a una operación activa.

## Mapa de vistas

| Vista                                               | Para qué sirve                                          | Quién la usa más               |
| --------------------------------------------------- | ------------------------------------------------------- | ------------------------------ |
| [Inicio](#inicio)                                   | Ver qué decisiones esperan y cuánto pesan               | Gerente, todos                 |
| [Descubrimientos](#descubrimientos-lista-y-detalle) | Revisar lo que encontró el agente                       | Gerente, jefe de guardia       |
| [Acciones](#acciones)                               | Asignar responsable y seguir el estado                  | Jefe de guardia, despacho      |
| [Bitácora](#bitácora)                               | Memoria de quién decidió qué y por qué                  | Gerente, auditoría             |
| [Comparador](#comparador)                           | Contrastar lo que se cree con lo que muestran los datos | Gerente, planta                |
| [Simulador](#simulador)                             | Ver cuánto tonelaje se ganaría en el relevo             | Jefe de guardia, planificación |
| [Verificador](#verificador)                         | Comprobar con un periodo nuevo si algo mejoró           | Todos los responsables         |
| [Reportes](#reportes)                               | Una hoja por rol, lista para imprimir                   | Cada rol                       |
| [Método](#método)                                   | Cómo se verificó y qué se descartó                      | Quien audita                   |
| [Acerca de](#acerca-de)                             | Qué es brecha. y su privacidad                          | Cualquiera                     |
| [Decisión](#decisión-3-fases)                       | Decidir, ejecutar y medir un caso                       | Responsable del caso           |
| [Menú móvil](#menú-móvil)                           | Navegar desde el teléfono                               | Jefe de guardia en campo       |

---

## Inicio

![Inicio](screenshots/vista-inicio.png)

**Qué ves**

- Un título con cuántas situaciones requieren decisión (hoy, 5).
- Dos cifras grandes: **Brecha de medición** (tonelaje por conciliar) y **Oportunidad productiva** (máximo posible en los cambios de guardia).
- Las decisiones ordenadas por prioridad, con su estado (por ejemplo, «Decisión pendiente»).

**Qué haces aquí**

- Pulsas **Tomar la decisión** en la prioridad #1, o abres cualquier otra fila.
- Eliges tu rol en **Ver como** (menú lateral) para ver solo lo que te toca; el título pasa a ser el de tu rol y aparece **Tu próxima acción recomendada** con **Abrir la intervención**.
- Abres **¿De dónde sale?** para ver el origen de una cifra.

**Qué valor aporta**

| Rol             | Lo que obtiene                                                                  |
| --------------- | ------------------------------------------------------------------------------- |
| Gerente         | Prioridad clara: el registro de producción vs las balanzas (+10.7 %) va primero |
| Jefe de guardia | Su decisión: el relevo (~40 min de regreso sin carga vs ~20 min normal)         |
| Despacho        | Qué datos de despacho están incompletos o imposibles                            |

---

## Descubrimientos (lista y detalle)

![Descubrimientos: lista](screenshots/vista-descubrimientos.png)

**Qué ves**

- Un agente que prueba hipótesis sobre tus datos y publica solo las que pasan una compuerta de evidencia.
- Filtros **Nuevos**, **En revisión**, **Aprobados** y **Descartados**, cada uno con su conteo.
- Tarjetas con prioridad, certeza, una cifra, **Qué hacer** y el enlace **Ver evidencia y decidir →**.

**Qué haces aquí**

- Cambias de filtro y abres una tarjeta.
- En el detalle lees **Lo que encontró** y **Qué te propone el agente**, y decides con cuatro botones:

| Botón                   | Qué ocurre                                                         |
| ----------------------- | ------------------------------------------------------------------ |
| **Aprobar propuesta**   | Te lleva a la página de decisión; el agente no ejecuta nada        |
| **Pedir cambios**       | Escribes **¿Qué debe cambiar?** y el agente reformula la propuesta |
| **Pedir más evidencia** | Escribes **¿Qué evidencia falta?**                                 |
| **Descartar**           | Escribes **¿Por qué lo descartas?** y queda registrado             |

- Abres **¿Cómo lo comprobó? Ver evidencia** para ver la compuerta de evidencia y, si hubo modelo, lo que se le envió.
- Con el servidor local conectado aparece **Analizar periodo** (desde/hasta opcionales, luego **Iniciar análisis**) para pedir un nuevo análisis.
- Al pie de la lista, **¿Dudas sobre los datos o el método? Pregúntale al agente** (cerrado por defecto) acepta preguntas generales sobre los datos y el método.

![Descubrimientos: detalle](screenshots/vista-descubrimiento-detalle.png)

**Cómo preguntarle al agente.** En el detalle, bajo **Qué te propone el agente**, está **Pregúntale al agente**: elige una pregunta sugerida (¿De dónde sale esta cifra?, ¿Qué análisis hiciste?, ¿Qué explicaciones descartaste?, ¿Qué tan seguro es?) o escribe la tuya (hasta 500 caracteres). Cada respuesta trae sus fuentes: una prueba o el hallazgo abre la evidencia, una fuente muestra de qué tablas y columnas sale la cifra, y un método lleva a la página Método. Si algo queda fuera de alcance, verás una nota neutral con lo que sí puede responder. Sin el backend local en vivo, la sección dice solo eso y no muestra el campo.

**Qué valor aporta**

- Gerente y jefe de guardia deciden con evidencia y rango probable, sin leer tablas.
- Cada veredicto exige un motivo: queda en la [Bitácora](#bitácora).
- Hallazgos como el tonelaje que la balanza mide y el registro no (≈189,519 t/mes) o las demoras de las 06:00 y 18:00 llegan ya con una acción propuesta.

---

## Acciones

![Acciones](screenshots/vista-acciones.png)

**Qué ves**

- Un tablero con cuatro columnas: **Pendiente**, **En curso**, **Hecho**, **Verificado**.
- Filtro **Caso** (Todos, Caso 001 … 005).

**Qué haces aquí**

- Pulsas **Agregar acción** para crear una; abres **Detalle y edición** para cambiar responsable, fecha o indicador.
- Mueves el estado con botones como **Pasar a en curso →**.
- **Exportar acciones** / **Importar acciones** para compartir avance; **Restablecer** vuelve a las acciones sugeridas.

**Qué valor aporta**

- Jefe de guardia y despacho saben quién hace qué y para cuándo.
- Una acción solo llega a «verificado» cuando su indicador mejora en el [Verificador](#verificador).

---

## Bitácora

![Bitácora](screenshots/vista-bitacora.png)

**Qué ves**

- **Estado de cada decisión** y la tabla **Registros** (cuándo, quién, etapa, qué, por qué).
- Aquí aparece también lo que no funcionó.

**Qué haces aquí**

- Lees el historial; usas **Exportar bitácora** o **Importar bitácora** para respaldarlo.
- **Vaciar** borra todo en este navegador (pide confirmación).

**Qué valor aporta**

- Gerente y auditoría: memoria operacional con responsable y motivo. Evita repetir decisiones sin saber por qué se tomaron.

---

## Comparador

![Comparador](screenshots/vista-comparador.png)

**Qué ves**

- Supuestos habituales frente a lo que muestran los datos, agrupados por gravedad (Crítico, Serio, Atención).
- Ejemplos: «el cambio de guardia no afecta el tiempo de ciclo» frente a 22.8 min de regreso sin carga, contra 5.5 min; «la telemetría cubre a toda la flota» frente a 7,199 de 8,747 ciclos utilizables.
- Gráficos por destino, origen, semana y decil, cada uno con **Ver tabla**.

**Qué haces aquí**

- Abres **Cómo leer ρ y n** y **Ver el detalle de cada supuesto**.
- Alternas **Ver tabla** / **Ver gráfico** y abres **¿De dónde sale?**.

**Qué valor aporta**

- Gerente y planta: saben qué conviene confirmar con la operación antes de actuar.
- Muestra que la brecha se repite cada semana: no es un incidente aislado.

---

## Simulador

![Simulador](screenshots/vista-simulador.png)

**Qué ves**

- Un control de **Exceso del relevo que se recupera** (0–100 %) y un **Horizonte** (1, 3, 6 o 12 meses).
- El tonelaje máximo que se ganaría, los viajes adicionales y un gráfico acumulado.

**Qué haces aquí**

- Mueves el control y cambias el horizonte; abres **Supuestos y límites**.

**Qué valor aporta**

- Jefe de guardia y planificación: dimensionan el relevo (~40 min vs ~20 min) antes de proponer un piloto. Es el máximo posible, no una promesa.

---

## Verificador

![Verificador](screenshots/vista-verificador.png)

**Qué ves**

- **Verificar con los datos de la base**: eliges el indicador y la app propone el antes (primer tramo de los datos) y el después (segundo tramo). Luego, **Indicadores contra su meta**.
- Debajo, plegado, **¿No tienes conexión a la base?** con la carga de un CSV.

**Qué haces aquí**

- Eliges el indicador y pulsas **Verificar**. Si necesitas otras fechas, abres **Cambiar fechas**.
- Sin conexión a la base: abres **Carga un CSV de ciclos**, pulsas **Cargar ciclos** (o arrastras el archivo) y después **Descargar resultado** o **Quitar periodo**. Con **Cómo obtener el archivo** ves cómo exportarlo.

**Qué valor aporta**

- Despacho y responsables comprueban si un cambio funcionó, con las mismas definiciones del análisis original.
- El después sale de la base en solo lectura: sin exportar ni cargar archivos. Si la base aún no tiene datos posteriores a una fecha, la app lo dice.
- Sin conexión en vivo solo está la opción del CSV; en ese caso el archivo se calcula en el navegador y no se envía a ningún servidor.

---

## Reportes

![Reportes](screenshots/vista-reportes.png)

**Qué ves**

- Una lista de roles. Cada uno abre una hoja con lo que importa, decisiones a considerar, **Lo que depende de ti**, indicadores a vigilar y **Lo que todavía no sabemos**.

**Qué haces aquí**

- Eliges tu rol, pulsas **Imprimir o guardar PDF** o vuelves con **← Todos los reportes**.

**Qué valor aporta**

- Cada rol lleva a la reunión una hoja de una página con sus cifras: el gerente, la diferencia balanza-registro; el jefe de guardia, el relevo.

---

## Método

![Método](screenshots/vista-metodologia.png)

**Qué ves**

- **Cómo se verificó** (comparar dos fuentes del mismo viaje, probar que la balanza mide algo físico, descartar que lo explique un solo equipo…), **Hipótesis descartadas**, **Límites y supuestos** y **Reproducir**.

**Qué haces aquí**

- Abres **Detalle técnico**, **Ver evidencia**, **Ver los N límites** o **Ver comandos**.

**Qué valor aporta**

- Quien audita ve qué se probó y qué se descartó, y puede reproducirlo.

---

## Acerca de

![Acerca de](screenshots/vista-acerca.png)

**Qué ves**

- **Qué es brecha.**, **El ciclo cerrado**, **Privacidad y autoría de los datos**, la comparación con un dashboard tradicional, el cruce con la solicitud y los criterios de éxito.

**Qué haces aquí**

- Abres los bloques **Ver el detalle**, **Ver la comparación**, **Ver el cruce** y **Ver las N metas**.

**Qué valor aporta**

- Cualquier persona nueva entiende en un minuto qué es el producto y qué datos usa.

---

## Decisión (3 fases)

![Decisión](screenshots/vista-decision.png)

**Qué ves**

- Un caso (por ejemplo, el Caso 002 del relevo) con tres fases: **Decidir**, **Ejecutar**, **Medir**. Ejecutar y Medir aparecen bloqueadas hasta cumplir la anterior («Primero registra la decisión.»).

| Fase         | Qué haces                                                                                                                     | Botón                                                                                  |
| ------------ | ----------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| **Decidir**  | Lees la evidencia, eliges Aprobar, Postergar o Rechazar y escribes la justificación (mínimo 10 caracteres)                    | **Registrar decisión**                                                                 |
| **Ejecutar** | Revisas pasos y condiciones, ajustas el piloto si hay control (relevo) y defines procedimiento, responsable y fechas          | **Copiar propuesta**, **Registrar intervención**                                       |
| **Medir**    | Indicas cuándo empezó el cambio y pulsas **Verificar**: la app compara con la base el antes y el después, y decides qué hacer | **Verificar**, **Guardar medición**, **Cerrar el ciclo**, **Empezar una nueva vuelta** |

**Qué valor aporta**

- Responsable del caso: el ciclo queda cerrado con medición. Una intervención que no funcionó también se registra como aprendizaje.
- Abajo, **Bitácora de esta decisión** lista cada registro.

---

## Menú móvil

![Menú móvil](screenshots/vista-menu-movil.png)

**Qué ves**

- En pantallas angostas, el botón **Abrir menú** muestra las mismas secciones que la barra lateral, **Ver como** y el estado de los datos («Datos en vivo»).

**Qué haces aquí**

- Pulsas una sección: el menú se cierra y te lleva al contenido. También se cierra con Escape.
- En una decisión, el paso se muestra como «Paso 1 de 3 · Decidir» con flechas.

**Qué valor aporta**

- Jefe de guardia: consulta y decide desde el teléfono, en la pista.
