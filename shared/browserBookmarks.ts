import { duplicateKeyForSavedUrl } from "./bookmarkUrl.js";
export type NetscapeExportBookmark = {
  readonly url: string;
  readonly title: string | null;
  readonly collectionId: number | null;
  readonly createdAt: Date;
};

const HTML_ENTITIES: Readonly<Record<string, string>> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, character => HTML_ENTITIES[character] ?? character);
}

export const browserBookmarkLimits = { bytes: 2_000_000, links: 1_000, depth: 20 } as const;

export function exportNetscapeBookmarks(
  bookmarks: readonly NetscapeExportBookmark[],
  collections: readonly { id: number; parentId?: number | null; name: string }[]
) {
  const byId = new Map(collections.map(folder => [folder.id, folder]));
  const children = new Map<number | null, typeof collections[number][]>();
  const items = new Map<number | null, NetscapeExportBookmark[]>();
  for (const folder of collections) {
    const parent = folder.parentId != null && byId.has(folder.parentId) ? folder.parentId : null;
    const siblings = children.get(parent) ?? [];
    siblings.push(folder);
    children.set(parent, siblings);
  }
  for (const bookmark of bookmarks) {
    const id = bookmark.collectionId !== null && byId.has(bookmark.collectionId) ? bookmark.collectionId : null;
    const group = items.get(id) ?? [];
    group.push(bookmark);
    items.set(id, group);
  }

  const lines = [
    "<!DOCTYPE NETSCAPE-Bookmark-file-1>",
    '<META HTTP-EQUIV="Content-Type" CONTENT="text/html; charset=UTF-8">',
    "<TITLE>Fihrist Bookmarks</TITLE>", "<H1>Fihrist Bookmarks</H1>", "<DL><p>",
  ];
  const visited = new Set<number>();
  const render = (parent: number | null) => {
    for (const bookmark of items.get(parent) ?? []) {
      const title = bookmark.title?.trim() || new URL(bookmark.url).hostname;
      const addedAt = Math.floor(new Date(bookmark.createdAt).getTime() / 1000);
      lines.push(`<DT><A HREF="${escapeHtml(bookmark.url)}" ADD_DATE="${addedAt}">${escapeHtml(title)}</A>`);
    }
    for (const folder of children.get(parent) ?? []) {
      if (visited.has(folder.id)) continue;
      visited.add(folder.id);
      lines.push(`<DT><H3>${escapeHtml(folder.name)}</H3>`, "<DL><p>");
      render(folder.id);
      lines.push("</DL><p>");
    }
  };
  render(null);
  if (visited.size !== collections.length)
    throw new Error("Collection hierarchy is invalid; export stopped rather than dropping links.");
  lines.push("</DL><p>");
  return `${lines.join("\n")}\n`;
}

export function countBrowserImport(
  records: readonly {url:string}[],
  existing: readonly {url:string}[],
  total: number,
) {
  const seen = new Set(existing.map(b => duplicateKeyForSavedUrl(b.url)));
  let added = 0;
  for (const r of records) {
    const key = duplicateKeyForSavedUrl(r.url);
    if (seen.has(key)) continue;
    seen.add(key);
    added++;
  }
  return {added, duplicates:records.length-added, invalid:Math.max(0,total-records.length)};
}
