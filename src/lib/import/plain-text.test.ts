import { describe, expect, it } from "vitest";

import { oneLine, textLines } from "./plain-text";

/**
 * What a page's markup says, for a person to read and correct. Not a sanitiser:
 * React escapes all of it on the way back out.
 */

describe("oneLine", () => {
  it("removes tags and keeps the words around them", () => {
    expect(oneLine('<strong>Mix</strong> the <a href="/flour">flour</a>')).toBe("Mix the flour");
  });

  it("leaves a space where a block ended, so two words do not run together", () => {
    expect(oneLine("<div>1 cup</div><div>flour</div>")).toBe("1 cup flour");
  });

  it.each([
    ["Mac &amp; cheese", "Mac & cheese"],
    ["1&frac12; cups", "1½ cups"],
    ["350&deg;F", "350°F"],
    ["Don&#8217;t", "Don’t"],
    ["Don&#x2019;t", "Don’t"],
    ["cr&egrave;me fra&icirc;che", "crème fraîche"],
    ["jalape&ntilde;o", "jalapeño"],
    ["&Eacute;clair", "Éclair"],
    ["2&nbsp;cups", "2 cups"],
    ["choco&shy;late", "chocolate"],
  ])("reads %s as %s", (markup, text) => {
    expect(oneLine(markup)).toBe(text);
  });

  it.each([
    ["1<sup>1</sup>/<sub>2</sub> cups", "1 1/2 cups"],
    ["<span>1</span><span>1/2</span> cups", "1 1/2 cups"],
    ["1<span>½</span> cups", "1½ cups"],
    ["<b>200</b>g", "200g"],
  ])("reads %s as %s, keeping two numbers apart", (markup, text) => {
    // Run together, the first two are eleven halves: 5.5 cups, and no warning.
    expect(oneLine(markup)).toBe(text);
  });

  it("reads markup a site escaped as a whole", () => {
    // Every `<` and `&` of the original is one level further down here.
    expect(oneLine("&lt;p&gt;Salt &amp;amp; pepper&lt;/p&gt;")).toBe("Salt & pepper");
  });

  it.each([
    ["a time", "Bake for <10 minutes"],
    ["a comparison", "a < b > c"],
    ["a tag that never ends", "Fold in the <b flour"],
    ["an ampersand", "M&M; or AT&T"],
    ["a code it does not know", "&bogus; &constructor;"],
    ["an accent no letter has", "&qacute;"],
    ["a NUL, which Postgres cannot store", "&#0; &#x0;"],
    ["half a character", "&#55296;"],
    ["a number past the last character", "&#9999999; &#x110000;"],
  ])("leaves %s as it was written", (_label, text) => {
    expect(oneLine(text)).toBe(text);
  });

  it("reads any run of space as one", () => {
    expect(oneLine("  brown \t sugar\n(packed)&nbsp;&nbsp; ")).toBe("brown sugar (packed)");
  });

  it("finds nothing in markup with no text", () => {
    expect(oneLine("<p>&nbsp;</p><br/>")).toBe("");
  });
});

describe("textLines", () => {
  it.each([
    ["paragraphs", "<p>Mix.</p><p>Bake.</p>"],
    ["list items", "<ol><li>Mix.</li><li>Bake.</li></ol>"],
    ["list items nobody closed", "<ul><li>Mix.<li>Bake.</ul>"],
    ["breaks", "Mix.<br>Bake.<br />"],
    ["headings", '<h3 class="x">Mix.</h3>Bake.'],
    ["line breaks", "Mix.\r\n\r\n  Bake.\n"],
    ["coded line breaks", "Mix.&#13;&#10;Bake."],
  ])("gives each of several %s a line", (_label, markup) => {
    expect(textLines(markup)).toEqual(["Mix.", "Bake."]);
  });

  it("keeps a sentence with a tag inside it on one line", () => {
    expect(textLines("Mix <em>gently</em>, then <a href='#rest'>rest</a>.")).toEqual([
      "Mix gently, then rest.",
    ]);
  });

  it.each([
    ["tags that never end", "<a"],
    ["tags with no end in sight", "<a "],
    ["ends with no start", "</"],
    ["breaks", "<br>"],
    ["numbers with a tag between them", "1<b>"],
    ["ampersands", "&"],
    ["codes", "&amp;"],
    ["unfinished codes", "&#1234567"],
    ["spaces", " \n"],
  ])("reads two megabytes of %s in linear time", { timeout: 2_000 }, (_label, piece) => {
    // What the fetcher lets a page send, on the one thread that serves everyone.
    // The timeout is the assertion.
    expect(textLines(piece.repeat((2 * 1024 * 1024) / piece.length))).toBeInstanceOf(Array);
  });
});
