/** Account for typography introduced by the renderer while keeping word content. */
export function normalizePdfTypography(text: string) {
  return text.replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replaceAll("\u00ad", "");
}

export function removePdfLineHyphenation(text: string) {
  return text.replace(/(?<=\p{L})-\r?\n(?=\p{L})/gu, "");
}
