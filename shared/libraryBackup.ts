import { z } from "zod";
import { duplicateKeyForSavedUrl, parseBookmarkUrl } from "./bookmarkUrl.js";

export const guestBackupDestination = "guest";
export const backupDestinationChanged = "BACKUP_DESTINATION_CHANGED";

export const backupLimits = { bytes: 2_000_000, bookmarks: 1000, folders: 1000, searches: 1000 } as const;
const name = z.string().trim().min(1).max(160);
const path = z.array(name).max(20);
const fields = z.object({
  query: z.string().max(200).optional(),
  healthStatus: z.enum(["healthy", "redirected", "broken", "needs_review", "unchecked"]).optional(),
  domain: z.string().max(200).optional(),
  dateFrom: z.string().max(32).optional(),
  dateTo: z.string().max(32).optional(),
  pinned: z.boolean().optional(),
  readingStatus: z.enum(["unread", "reading", "read", "archived"]).optional(),
}).strict();
export const backupSchema = z.object({
  format: z.literal("fihrist-library"),
  version: z.literal(1),
  folders: z.array(path.min(1)).max(backupLimits.folders),
  bookmarks: z.array(z.object({
    url: z.string().max(2048).refine(s => { try { parseBookmarkUrl(s); return /^https?:\/\//i.test(s); } catch { return false; } }),
    title: z.string().max(512).nullable(),
    notes: z.string().max(20000).nullable(),
    tags: z.array(z.string().trim().min(1).max(160)).max(100),
    folder: path,
    createdAt: z.iso.datetime(),
    readingStatus: z.enum(["unread", "reading", "read", "archived"]),
    starred: z.boolean(),
    pinned: z.boolean(),
    checksDisabled: z.boolean(),
    healthNote: z.string().max(280).nullable(),
  }).strict()).max(backupLimits.bookmarks),
  searches: z.array(z.object({name, filters: fields, folder: path, topic: name.nullable()}).strict()).max(backupLimits.searches),
}).strict();
export type LibraryBackup = z.infer<typeof backupSchema>;
export const backupKey = (p: readonly string[]) => JSON.stringify(p.map(n => n.toLowerCase()));

export function parseLibraryBackup(raw: string) {
  if (new TextEncoder().encode(raw).length > backupLimits.bytes) throw new Error("Fihrist backup exceeds 2 MB.");
  const backup = backupSchema.parse(JSON.parse(raw));
  if (backup.bookmarks.reduce((n,b) => n+b.tags.length, 0) > 2_000) throw new Error("Fihrist backup exceeds 2,000 bookmark-tag assignments.");
  const folders = new Map(backup.folders.map(folder => [backupKey(folder), folder] as const));
  const exists = (p: string[]) => !p.length || folders.has(backupKey(p));
  for (const folder of backup.folders) {
    if (!exists(folder.slice(0,-1))) throw new Error("Missing parent folder in Fihrist backup.");
  }
  if (folders.size !== backup.folders.length || backup.bookmarks.some(b => !exists(b.folder)) || backup.searches.some(s => !exists(s.folder)))
    throw new Error("Invalid or ambiguous folder references in Fihrist backup.");
  // Use the declaration's spelling for every prefix. Database lower()
  // and JavaScript case folding are not equivalent for all Unicode names.
  const canonical = (p: string[]) =>
    p.map((_, index) => folders.get(backupKey(p.slice(0, index + 1)))!.at(-1)!);
  return {
    ...backup,
    folders: backup.folders.map(canonical),
    bookmarks: backup.bookmarks.map(bookmark => ({ ...bookmark, folder: canonical(bookmark.folder) })),
    searches: backup.searches.map(search => ({ ...search, folder: canonical(search.folder) })),
  };
}

// Older versions stored the original spelling even if the browser had to
// percent-encode it. Keep valid URLs verbatim and only repair an old URL
// when the browser resolves it to a valid HTTP(S) address.
function portableSavedUrl(raw: string) {
  try {
    if (/^https?:\/\//i.test(raw)) {
      parseBookmarkUrl(raw);
      return raw;
    }
  } catch { /* try the browser's serialized equivalent */ }
  const url = new URL(raw).href;
  parseBookmarkUrl(url);
  return url;
}

type BackupFolder = { id: number; name: string; parentId?: number | null };
type BackupRow = {
  collectionId: number | null; url: string; title: string | null; notes: string | null;
  tags: { name: string; source?: string }[]; createdAt: Date;
  readingStatus?: LibraryBackup["bookmarks"][number]["readingStatus"];
  starred?: boolean; pinned?: boolean; checksDisabled?: boolean; healthNote?: string | null;
};
type SearchSource = { name: string; payload: Record<string, unknown> };
export function makeLibraryBackup(
  folders: readonly BackupFolder[],
  bookmarks: readonly BackupRow[],
  searches: readonly SearchSource[],
  topics: readonly { id: number; name: string }[]
) {
  const ids = new Map(folders.map(f => [f.id, f]));
  const pathTo = (id: number | null | undefined) => {
    const names: string[] = [];
    const seen = new Set<number>();
    while (id != null) {
      const f = ids.get(id);
      if (!f || seen.has(id)) throw new Error("Invalid folder references in library.");
      seen.add(id); names.unshift(f.name); id = f.parentId;
    }
    return names;
  };
  let skippedFolderSearches = 0;
  const result: LibraryBackup = {
    format: "fihrist-library", version: 1, folders: folders.map(f => pathTo(f.id)),
    bookmarks: bookmarks.map(b => ({
      url: portableSavedUrl(b.url), title: b.title, notes: b.notes,
      tags: b.tags.filter(t => t.source !== "topic").map(t => t.name),
      folder: pathTo(b.collectionId), createdAt: new Date(b.createdAt).toISOString(),
      readingStatus: b.readingStatus ?? "unread", starred: b.starred ?? false, pinned: b.pinned ?? false,
      checksDisabled: b.checksDisabled ?? false, healthNote: b.healthNote ?? null,
    })),
    searches: searches.flatMap(s => {
      const {collectionId, topicTagId, ...filters} = s.payload;
      const folderId = Number(collectionId ?? 0);
      // An old saved filter may refer to a deleted collection. Do not
      // rewrite it as unfiltered or let it block the rest of the archive.
      if (folderId !== 0 && !ids.has(folderId)) {
        skippedFolderSearches++;
        return [];
      }
      // Keep only supported non-reference fields, never serialize unknown settings.
      if (filters.healthStatus === "") delete filters.healthStatus;
      if (filters.readingStatus === "") delete filters.readingStatus;
      const safe = fields.pick({query:true,healthStatus:true,domain:true,dateFrom:true,dateTo:true,pinned:true,readingStatus:true}).strip().parse(filters);
      const topic = topicTagId ? topics.find(t => t.id === Number(topicTagId))?.name ?? "(unresolved topic)" : null;
      return [{name:s.name, filters:safe, folder: pathTo(folderId || null), topic}];
    }),
  };
  const raw = JSON.stringify(result);
  parseLibraryBackup(raw);
  return {raw, skippedFolderSearches};
}

export function planLibraryMerge(
  backup: LibraryBackup,
  existing: readonly {url:string}[],
  searchNames: readonly string[],
  topics: readonly {id:number;name:string}[],
) {
  const keys = new Set(existing.map(b => {
    try { return parseBookmarkUrl(portableSavedUrl(b.url)).duplicateKey; }
    catch { return duplicateKeyForSavedUrl(b.url); }
  }));
  const bookmarks = backup.bookmarks.filter(b => {
    const key = parseBookmarkUrl(b.url).duplicateKey;
    if (keys.has(key)) return false;
    keys.add(key); return true;
  });
  const names = new Set(searchNames.map(n => n.toLowerCase()));
  let unresolved = 0;
  const searches = backup.searches.flatMap(s => {
    const topicId = s.topic ? topics.find(t => t.name.toLowerCase() === s.topic!.toLowerCase())?.id : undefined;
    if (s.topic && !topicId) { unresolved++; return []; }
    const key = s.name.toLowerCase();
    if (names.has(key)) return [];
    names.add(key);
    return [{...s, topicId}];
  });
  return { bookmarks, searches, counts: {
    added: bookmarks.length, duplicates: backup.bookmarks.length - bookmarks.length,
    searches: searches.length, unresolved, skippedSearches: backup.searches.length - searches.length - unresolved,
  } };
}
