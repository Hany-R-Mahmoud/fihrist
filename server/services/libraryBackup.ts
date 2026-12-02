import { sql, type SQL } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { db } from "../data.js";
import { libraryBatch, listLibraryRecords } from "../libraryRecords.js";
import { tagList } from "../libraryOrganization.js";
import { makeLibraryBackup, parseLibraryBackup, planLibraryMerge } from "../../shared/libraryBackup.js";
import { normalizeBookmarkUrl } from "./bookmarkUtils.js";

export async function exportLibraryBackup(userId: number) {
  const [folders, items, searches, topics] = await Promise.all([
    db.listCollections(userId), db.listBookmarks(userId, {}, 1001),
    listLibraryRecords(userId, "search"), tagList(userId),
  ]);
  return makeLibraryBackup(folders, items, searches, topics.map(t=>({id:Number(t.id),name:String(t.name)})));
}

export async function processLibraryBackup(userId: number, raw: string, apply: boolean) {
  const backup = parseLibraryBackup(raw);
  const [existing, searches, topics] = await Promise.all([
    db.listBookmarks(userId), listLibraryRecords(userId, "search"), tagList(userId),
  ]);
  const plan = planLibraryMerge(backup, existing, searches.map(s => s.name), topics.map(t=>({id:Number(t.id),name:String(t.name)})));
  if (!apply) return plan.counts;

  const cloud = process.env.FIHRIST_MODE === "cloud";
  const table = (pg:string, local=pg) => sql.raw(cloud ? "fihrist."+pg : '"' + local + '"');
  const col = (pg:string, local=pg) => sql.raw('"' + (cloud ? pg : local) + '"');
  const folderTable = table("collections");
  const bookmarkTable = table("bookmarks");
  const tagTable = table("tags");
  const linkTable = table("bookmark_tags","bookmarkTags");
  const recordsTable = table("library_records");
  const owner = col("user_id","userId");
  const parent = col("parent_id","parentId");
  const created = col("created_at","createdAt");
  const updated = col("updated_at","updatedAt");
  const norm = col("normalized_name","normalizedName");
  const hash = col("normalized_url_hash","normalizedUrlHash");
  const now = cloud ? new Date().toISOString() : Date.now();
  const flag = (v:boolean) => cloud ? v : Number(v);
  const lookupFolder = (path: readonly string[]): SQL => {
    if (!path.length) return sql`null`;
    const p = lookupFolder(path.slice(0,-1));
    return sql`(select id from ${folderTable} where ${owner}=${userId}
      and coalesce(${parent},0)=coalesce(${p},0)
      and lower(name)=lower(${path.at(-1)!}) limit 1)`;
  };
  const statements: SQL[] = [];
  for (const f of [...backup.folders].sort((a,b)=>a.length-b.length)) {
    statements.push(sql`insert into ${folderTable} (${owner},name,${parent},${created},${updated})
      values (${userId},${f.at(-1)!},${lookupFolder(f.slice(0,-1))},${now},${now}) on conflict do nothing`);
  }
  const tags = new Map<string,string>();
  for (const b of plan.bookmarks) {
    for (const t of b.tags) tags.set(t.toLowerCase(), t);
  }
  for (const [key,name] of tags) statements.push(sql`insert into ${tagTable} (${owner},name,${norm},${created})
    values (${userId},${name},${key},${now}) on conflict do nothing`);

  for (const b of plan.bookmarks) {
    const p = normalizeBookmarkUrl(b.url);
    const date = cloud ? b.createdAt : new Date(b.createdAt).getTime();
    // A concurrent duplicate insert fails this transaction rather than attaching
    // restored data to the concurrent bookmark.
    statements.push(sql`insert into ${bookmarkTable}
      (${owner},${col("collection_id","collectionId")},url,${col("normalized_url","normalizedUrl")},${hash},
        host,title,notes,${col("reading_status","readingStatus")},starred,pinned,${created},${updated},
        ${col("checks_disabled","checksDisabled")},${col("health_note","healthNote")},${col("ingestion_status","ingestionStatus")})
      values (${userId},${lookupFolder(b.folder)},${p.url},${p.normalizedUrl},${p.normalizedUrlHash},
        ${p.host},${b.title},${b.notes},${b.readingStatus},${flag(b.starred)},${flag(b.pinned)},${date},${now},
        ${flag(b.checksDisabled)},${b.healthNote},'ready')`);
    for (const key of new Set(b.tags.map(t=>t.toLowerCase()))) {
      const ownerColumn = cloud ? sql`${owner},` : sql``;
      const ownerValue = cloud ? sql`${userId},` : sql``;
      statements.push(sql`insert into ${linkTable} (${ownerColumn}${col("bookmark_id","bookmarkId")},${col("tag_id","tagId")},source,${created})
        values (${ownerValue}(select id from ${bookmarkTable} where ${owner}=${userId} and ${hash}=${p.normalizedUrlHash}),
          (select id from ${tagTable} where ${owner}=${userId} and ${norm}=${key}),'manual',${now})`);
    }
  }
  for (const s of plan.searches) {
    const id = lookupFolder(s.folder);
    const payload = JSON.stringify({...s.filters, topicTagId:s.topicId ?? 0});
    const value = cloud
      ? sql`jsonb_set(cast(${payload} as jsonb), '{collectionId}', to_jsonb(coalesce(${id},0)))::text`
      : sql`json_set(${payload}, '$.collectionId', coalesce(${id},0))`;
    statements.push(sql`insert into ${recordsTable} (id,owner,kind,name,payload)
      select ${randomUUID()},${String(userId)},'search',${s.name},${value}
      where not exists (select 1 from ${recordsTable} where owner=${String(userId)} and kind='search' and lower(name)=lower(${s.name}))`);
  }
  // Concurrent cloud restores for one account must not both insert the same
  // saved search before either transaction can see the other's rows.
  if (cloud && statements.length) {
    statements.unshift(sql`select pg_advisory_xact_lock(hashtextextended(${"fihrist:backup:" + String(userId)}, 0))`);
  }
  await libraryBatch(statements);
  return plan.counts;
}
