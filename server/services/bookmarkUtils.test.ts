import { describe, expect, it } from "vitest";
import {
  detectContentDirection,
  normalizeBookmarkUrl,
  parseNetscapeBookmarks,
  suggestAutomaticTags,
} from "./bookmarkUtils";
import { exportNetscapeBookmarks } from "./bookmarkExport";
import { duplicateUrl } from "../../shared/duplicates";

describe("bookmarkUtils", () => {
  it("normalizes supported bookmark URLs without dropping fragments", () => {
    expect(normalizeBookmarkUrl(" HTTPS://Example.COM:443/Guide#section ")).toEqual({
      url: "HTTPS://Example.COM:443/Guide#section",
      normalizedUrl: "https://example.com/Guide#section",
      normalizedUrlHash: expect.any(String),
      host: "example.com",
    });
    expect(() => normalizeBookmarkUrl("ftp://example.com/file")).toThrow("Only HTTP and HTTPS");
    expect(() => normalizeBookmarkUrl("https://user:password@example.com/file")).toThrow(
      "embedded credentials"
    );
  });

  it("accepts bare domains and preserves distinct deep links, query values and path case", () => {
    expect(normalizeBookmarkUrl("example.com/Guide#section").url).toBe("https://example.com/Guide#section");
    const key = (url: string) => normalizeBookmarkUrl(url).normalizedUrlHash;
    expect(key("https://EXAMPLE.com:443/a?id=7&utm_source=x#part")).toBe(key("https://example.com/a?id=7#part"));
    expect(duplicateUrl("https://example.com/a?gclid=x")).toBe("https://example.com/a");
    for (const different of ["http://example.com/a?id=7#part", "https://www.example.com/a?id=7#part", "https://example.com/A?id=7#part", "https://example.com/a/?id=7#part", "https://example.com/a?id=8#part", "https://example.com/a?id=7#other"])
      expect(key(different)).not.toBe(key("https://example.com/a?id=7#part"));
    for (const invalid of ["example", "https:example.com", "https:///example.com", "https://user@example.com", "https://example.com/a b", "https://example.com/%zz"])
      expect(() => normalizeBookmarkUrl(invalid)).toThrow();
  });

  it("detects Arabic and Hebrew content direction without changing Latin content", () => {
    expect(detectContentDirection("مرحبا بكم في فهرست")).toBe("rtl");
    expect(detectContentDirection("ברוכים הבאים לפהריסט")).toBe("rtl");
    expect(detectContentDirection("A library of useful links")).toBe("ltr");
  });

  it("suggests domain and topic tags from retrieved page information", () => {
    expect(
      suggestAutomaticTags({
        url: "https://github.com/example/project",
        title: "TypeScript API security guide",
        description: "A practical developer reference for secure software APIs.",
      })
    ).toEqual(expect.arrayContaining(["github", "development", "security"]));
  });

  it("imports nested Netscape bookmark folders as collection paths", () => {
    const imported = parseNetscapeBookmarks(`
      <!DOCTYPE NETSCAPE-Bookmark-file-1>
      <DL><p>
        <DT><H3>Research</H3>
        <DL><p>
          <DT><H3>Papers</H3>
          <DL><p>
            <DT><A HREF="https://arxiv.org/abs/1234">A research paper</A>
          </DL><p>
        </DL><p>
        <DT><A HREF="https://developer.mozilla.org/en-US/">MDN</A>
      </DL><p>
    `);

    expect(imported).toEqual(
      expect.arrayContaining([
        {
          url: "https://arxiv.org/abs/1234",
          title: "A research paper",
          collectionPath: ["Research", "Papers"],
        },
        {
          url: "https://developer.mozilla.org/en-US/",
          title: "MDN",
          collectionPath: [],
        },
      ])
    );
    expect(imported).toHaveLength(2);
  });

  it("caps bookmark imports before creating an unbounded result set", () => {
    const html = Array.from(
      { length: 1_001 },
      (_, index) => `<DT><A HREF="https://example.com/${index}">Link ${index}</A>`
    ).join("");
    expect(() => parseNetscapeBookmarks(`<DL>${html}</DL>`)).toThrow("at most 1,000");
  });

  it("exports collections and uncategorized links as browser-compatible HTML", () => {
    const exported = exportNetscapeBookmarks([
      {
        url: "https://example.com/read?one=1&two=2",
        title: "A <Guide>",
        collectionId: 1,
        createdAt: new Date("2026-01-02T00:00:00.000Z"),
      },
      {
        url: "https://example.org/loose",
        title: null,
        collectionId: null,
        createdAt: new Date("2026-01-03T00:00:00.000Z"),
      },
    ], [{id:1,name:"Research",parentId:null}]);

    expect(exported).toContain("<!DOCTYPE NETSCAPE-Bookmark-file-1>");
    expect(exported).toContain("<H3>Research</H3>");
    expect(parseNetscapeBookmarks(exported).find(b=>b.url.endsWith("/loose"))?.collectionPath).toEqual([]);
    expect(exported).toContain('HREF="https://example.com/read?one=1&amp;two=2"');
    expect(exported).toContain("A &lt;Guide&gt;");
    expect(exported).toContain(">example.org<");
  });
});
