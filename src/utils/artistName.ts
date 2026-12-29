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

/**
 * What two spellings of one name have in common. `findBandIdByNameKey` in
 * `src/lib/bands.ts` does the same in SQL: change both together.
 */
export function artistNameKey(name: string): string {
  return toKeyboardPunctuation(name).trim().toLowerCase()
}

/** Equal apart from upper and lower case and the style of punctuation marks. */
export function isSameArtistName(a: string, b: string): boolean {
  return artistNameKey(a) === artistNameKey(b)
}

/** Escape Lucene query syntax, so that "AC/DC" is searched as a plain name. */
export function escapeLucene(text: string): string {
  return text.replace(/[+\-&|!(){}[\]^"~*?:\\/]/g, "\\$&")
}
