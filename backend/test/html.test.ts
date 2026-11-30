import { describe, expect, it } from "vitest";
import { decodeEntities, htmlToText } from "../src/lib/html";

describe("decodeEntities", () => {
  it("decodes named, decimal and hex entities", () => {
    expect(decodeEntities("Tom &amp; Jerry &#8212; &#x2022; &rsquo;s &nbsp;x")).toBe("Tom & Jerry — • ’s  x");
  });

  it("leaves unknown or invalid entities alone", () => {
    expect(decodeEntities("&bogus; &#0; &#xFFFFFFF;")).toBe("&bogus; &#0; &#xFFFFFFF;");
  });
});

describe("htmlToText", () => {
  it("keeps paragraphs and turns list items into bullets", () => {
    expect(htmlToText("<p>About us</p><ul><li>Python</li><li>SQL</li></ul>")).toBe("About us\n\n• Python\n• SQL");
  });

  it("handles Greenhouse's escaped HTML", () => {
    expect(htmlToText("&lt;h2&gt;Role&lt;/h2&gt;&lt;p&gt;Build &amp;amp; ship&lt;/p&gt;")).toBe("Role\nBuild & ship");
  });

  it("drops scripts and styles", () => {
    expect(htmlToText("<style>p{}</style><p>Hi</p><script>alert(1)</script>")).toBe("Hi");
  });

  it("collapses whitespace and blank lines", () => {
    expect(htmlToText("<p>a   b</p><br><br><br><br><p>c</p>")).toBe("a b\n\nc");
  });
});
