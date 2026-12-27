/**
 * Replace typographic punctuation with what a keyboard types. MusicBrainz
 * writes "Guns N’ Roses" and "blink‐182"; people type ' and -.
 */
export function toKeyboardPunctuation(name: string): string {
  return name
    .normalize("NFC")
    .replace(/[\u2018\u2019\u02bc\u2032]/g, "'")
    .replace(/[\u201c\u201d\u2033]/g, '"')
    .replace(/[\u2010-\u2015\u2212]/g, "-")
    .replace(/\u2026/g, "...")
}

/** Equal apart from upper and lower case and the style of punctuation marks. */
export function isSameArtistName(a: string, b: string): boolean {
  const key = (name: string) => toKeyboardPunctuation(name).trim().toLowerCase()
  return key(a) === key(b)
}

/** Escape Lucene query syntax, so that "AC/DC" is searched as a plain name. */
export function escapeLucene(text: string): string {
  return text.replace(/[+\-&|!(){}[\]^"~*?:\\/]/g, "\\$&")
}
