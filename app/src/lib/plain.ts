/** Display-only plain-language pass over analyst words. Numbers and stored data are never touched.
    With `gloss`, the first "regreso sin carga" keeps the analyst term in parentheses. */
export function plainWords(text: string, gloss = false): string {
  let out = text
    .replace(/techo teórico/g, "máximo posible")
    .replace(/Techo teórico/g, "Máximo posible")
    .replace(/\b([Ee])l exceso de tiempo/g, (_m, e: string) => `${e === "E" ? "L" : "l"}a demora`)
    .replace(/exceso de tiempo/g, "demora")
    .replace(/% del exceso/g, "% de la demora")
    .replace(/retorno vacío/g, "regreso sin carga")
    .replace(/Retorno vacío/g, "Regreso sin carga")
    .replace(/\bretorno\b/g, "regreso")
    .replace(/\bRetorno\b/g, "Regreso");
  if (gloss) {
    out = out.replace("regreso sin carga", "regreso sin carga (retorno vacío)");
  }
  return out;
}
