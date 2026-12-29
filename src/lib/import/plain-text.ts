/**
 * The words in a piece of markup.
 *
 * A recipe's JSON-LD is meant to hold plain text, and often holds whatever the
 * site's editor produced: "1&frac12; cups", "<p>Mix.</p><p>Bake.</p>". This app
 * shows text as text, so left alone those codes are what a person reviews,
 * saves and cooks from — and "1&frac12;" is not a quantity `parse-line.ts` can
 * read.
 *
 * This is for reading, not for safety. React escapes all of it on the way back
 * out, and nothing may use this to make markup safe to render.
 *
 * Every pass moves forward only, for the reason `ldJsonBlocks` gives: the text
 * is as long as the page's author likes, up to the fetcher's cap, and is read
 * on the request thread. Hence `indexOf` for the end of a tag, and codes of a
 * bounded length.
 */

/** A tag that starts a new line on the page. Any other is part of the line it is in. */
const LINE_TAG = /^(?:br|p|div|li|[ou]l|h[1-6])$/i;

const DIGIT = /^\d$/;

/**
 * The text without its tags, with a line break where one of them made one.
 *
 * As in HTML, `<` only opens a tag when a letter follows it, so "<10 minutes"
 * and "a < b" are text.
 */
function withoutTags(text: string): string {
  const opening = /<\/?([a-z][^\s/>]*)/gi;
  const kept: string[] = [];
  let end = 0;

  const keep = (piece: string) => {
    if (piece === "") return;
    // Two numbers stay two. "1<sup>1</sup>/<sub>2</sub> cups" is one and a half;
    // run together it is eleven halves, which reads as cleanly and is wrong.
    if (DIGIT.test(piece.charAt(0)) && DIGIT.test(kept.at(-1)?.at(-1) ?? "")) kept.push(" ");
    kept.push(piece);
  };

  for (let tag = opening.exec(text); tag !== null; tag = opening.exec(text)) {
    const close = text.indexOf(">", opening.lastIndex);
    if (close === -1) break; // This tag never ends, so no later one does either.

    keep(text.slice(end, tag.index));
    if (LINE_TAG.test(tag[1] ?? "")) keep("\n");
    end = close + 1;
    opening.lastIndex = end;
  }

  keep(text.slice(end));
  return kept.join("");
}

/**
 * The named codes a recipe is likely to use, bar the accented letters. HTML has
 * over two thousand; one that is missing here is left on the page as it was.
 */
const NAMED: ReadonlyMap<string, string> = new Map(
  Object.entries({
    amp: "&",
    lt: "<",
    gt: ">",
    quot: '"',
    apos: "'",
    nbsp: " ",
    ensp: " ",
    emsp: " ",
    thinsp: " ",
    shy: "",
    lsquo: "‘",
    rsquo: "’",
    sbquo: "‚",
    ldquo: "“",
    rdquo: "”",
    bdquo: "„",
    ndash: "–",
    mdash: "—",
    hellip: "…",
    bull: "•",
    middot: "·",
    deg: "°",
    times: "×",
    prime: "′",
    Prime: "″",
    frasl: "⁄",
    half: "½",
    frac12: "½",
    frac13: "⅓",
    frac23: "⅔",
    frac14: "¼",
    frac34: "¾",
    frac15: "⅕",
    frac25: "⅖",
    frac35: "⅗",
    frac45: "⅘",
    frac16: "⅙",
    frac56: "⅚",
    frac18: "⅛",
    frac38: "⅜",
    frac58: "⅝",
    frac78: "⅞",
    szlig: "ß",
    aelig: "æ",
    AElig: "Æ",
    oelig: "œ",
    OElig: "Œ",
    oslash: "ø",
    Oslash: "Ø",
    copy: "©",
    reg: "®",
    trade: "™",
  }),
);

/** The accents, as the marks Unicode combines with a letter. */
const ACCENTS: ReadonlyMap<string, string> = new Map(
  Object.entries({
    grave: "\u0300",
    acute: "\u0301",
    circ: "\u0302",
    tilde: "\u0303",
    uml: "\u0308",
    ring: "\u030a",
    caron: "\u030c",
    cedil: "\u0327",
  }),
);

/** "eacute" is an e with an acute accent, and so on for any letter that takes one. */
function accented(name: string): string | undefined {
  const mark = ACCENTS.get(name.slice(1));
  if (mark === undefined) return undefined;

  const letter = `${name.charAt(0)}${mark}`.normalize("NFC");
  return letter.length === 1 ? letter : undefined;
}

/**
 * The character with this number, if it is one a recipe can hold. Half of a
 * surrogate pair is not a character, and a control character other than white
 * space is nothing a person could see on the review screen to correct.
 */
function numbered(code: number): string | undefined {
  if (code > 0x10ffff) return undefined;

  const character = String.fromCodePoint(code);
  return /[\p{Cc}\p{Cs}]/u.test(character) && !/\s/.test(character) ? undefined : character;
}

const CODE = /&(?:#(\d{1,7})|#x([\da-f]{1,6})|([a-z][a-z\d]{1,30}));/gi;

/** The text with its codes read, and any this does not know left as it was. */
function decoded(text: string): string {
  return text.replace(CODE, (code: string, decimal?: string, hex?: string, name?: string) => {
    const character =
      name === undefined
        ? numbered(decimal === undefined ? Number.parseInt(hex ?? "", 16) : Number(decimal))
        : (NAMED.get(name) ?? accented(name));
    return character ?? code;
  });
}

/** Each line of text in some markup, with its spacing tidied and no blank ones. */
export function textLines(markup: string): readonly string[] {
  // Twice, because some sites escape the markup as a whole. `&lt;p&gt;` is a tag
  // on the second reading, and the codes between two of them are codes again.
  const text = decoded(withoutTags(decoded(withoutTags(markup))));

  return text
    .split(/[\r\n]+/)
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter((line) => line !== "");
}

/** The same text as a single line, for a name or an ingredient. */
export function oneLine(markup: string): string {
  return textLines(markup).join(" ");
}
