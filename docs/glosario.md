# Glosario

Términos técnicos del proyecto, en palabras de operación.

| Término                  | Qué significa                                                                                                                                                                 |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Registro de despacho** | La tonelada que el sistema de despacho anota para cada viaje.                                                                                                                 |
| **Balanza a bordo**      | La balanza instalada en el volquete; mide el peso del viaje. No se ha probado que marque el peso absoluto correcto.                                                           |
| **Spearman / ρ**         | Mide si dos listas van en el mismo sentido. +1: igual; 0: sin relación; −1: opuesto perfecto. Aquí −0.63 significa que, cuando la balanza marca más, el registro anota menos. |
| **n**                    | Número de casos que se compararon (orígenes, palas, ciclos). Con n chico, el resultado es frágil.                                                                             |
| **p**                    | Probabilidad de que el resultado sea casualidad. p ≈ 0.10 con 9 palas: podría ser azar; no sirve para evaluar palas.                                                          |
| **IC 95 %**              | Rango donde muy probablemente está el valor real. Si el rango incluye cero, el efecto podría no existir.                                                                      |
| **Cluster**              | Grupo de viajes del mismo camión, en la misma guardia y día. Se cuentan juntos para no contar 10 veces el mismo mal día.                                                      |
| **Bootstrap**            | Repetir el cálculo 2,000 veces con muestras al azar de los clusters, para medir cuánta incertidumbre hay.                                                                     |
| **Placebo**              | Prueba de control: en el regreso sin carga el peso no debería influir en el combustible, y da ~0. Descarta que el efecto sea un artefacto.                                        |
| **Efectos fijos**        | Comparar viajes del mismo camión, mismo origen y mismo destino, para que la ruta o el camión no se mezclen con el efecto del peso.                                            |
| **kt**                   | Miles de toneladas (195.8 kt = 195,800 t).                                                                                                                                    |
| **W33, W38**             | Semanas del año. W33 (15–16 ago) y W38 (14 set) son parciales.                                                                                                                |
| **Relevo**               | Cambio de guardia (el turno cambia a las 07:00 y 19:00).                                                                                                                      |
| **Regreso sin carga**    | Tramo del ciclo en que el camión vuelve sin carga a la pala (antes «retorno vacío»).                                                                                                                 |
| **Ripios**               | Material más liviano que se envía al botadero de ripios; FR01 carga solo ripios.                                                                                              |
| **Unidades de contador** | Unidad del contador de combustible; no se sabe si son litros o galones, por eso no se convierte a soles.                                                                      |
