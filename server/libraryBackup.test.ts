import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, it, vi } from "vitest";
import { exportNetscapeBookmarks } from "../shared/browserBookmarks";
import { parseNetscapeBookmarks } from "./services/bookmarkUtils";

afterEach(() => vi.unstubAllEnvs());

it("browser HTML preserves root links and same-named folders under different parents", () => {
  const folders = [
    {id:1,name:"Work"}, {id:2,name:"Personal"},
    {id:3,name:"Reading",parentId:1}, {id:4,name:"Reading",parentId:2},
  ];
  const items = [3,4,null].map((collectionId,i)=>({
    url:"https://example.org/"+i,title:null,createdAt:new Date(),collectionId,
  }));
  const parsed = parseNetscapeBookmarks(exportNetscapeBookmarks(items,folders));
  const paths = Object.fromEntries(parsed.map(b=>[b.url,b.collectionPath]));
  expect(paths).toEqual({
    "https://example.org/0":["Work","Reading"],
    "https://example.org/1":["Personal","Reading"],
    "https://example.org/2":[],
  });
});

it("previews then restores only new records, remaps saved search folders, and rejects corrupt data", async () => {
  const dir=mkdtempSync(join(tmpdir(),"fihrist-backup-"));
  vi.stubEnv("FIHRIST_DATA_DIR",dir);
  vi.stubEnv("FIHRIST_MODE","local");
  const db=await import("./db");
  try {
    const { processLibraryBackup, exportLibraryBackup }=await import("./services/libraryBackup");
    const { listLibraryRecords, saveLibraryRecord }=await import("./libraryRecords");
    const { createNestedCollection }=await import("./libraryOrganization");
    await db.upsertUser({openId:"source"});
    const source=(await db.getUserByOpenId("source"))!.id;
    await db.upsertUser({openId:"destination"});
    const destination=(await db.getUserByOpenId("destination"))!.id;
    const parent=await createNestedCollection(source,"Work",null);
    const child=await createNestedCollection(source,"Reading",parent!.id);
    const other=await createNestedCollection(source,"Personal",null);
    await createNestedCollection(source,"Reading",other!.id);
    await saveLibraryRecord(source,"search","Work Reading",{collectionId:child!.id,query:"",readingStatus:"",healthStatus:""});
    await saveLibraryRecord(source,"search","Topic not present in destination",{topicTagId:123456});
    await saveLibraryRecord(source,"import","Old local receipt",{bookmarkIds:[1],collectionIds:[1]});
    const { normalizeBookmarkUrl }=await import("./services/bookmarkUtils");
    const original=await db.createBookmark({userId:source, collectionId:child!.id,
      ...normalizeBookmarkUrl("https://example.org/reading"), title:"Editing", notes:"ملاحظة تجريبية",
      readingStatus:"reading", pinned:true, starred:true, checksDisabled:true, healthNote:"example note",
      createdAt:new Date("2026-11-21T11:12:30Z"),
    });
    await db.addManualTag(source,original!.id,"book");
    await db.createCollection(destination,"ID collision fixture");
    const deleted=await createNestedCollection(source,"Soon deleted",null);
    await saveLibraryRecord(source,"search","Former folder only",{collectionId:deleted!.id,query:"never broaden"});
    await db.deleteCollection(source,deleted!.id);
    const {raw,skippedFolderSearches}=await exportLibraryBackup(source);
    expect(skippedFolderSearches).toBe(1);
    expect(JSON.parse(raw).searches.map((s: { name: string }) => s.name)).not.toContain("Former folder only");
    expect((await listLibraryRecords(source,"search")).some(s => s.name === "Former folder only")).toBe(true);
    expect(raw.includes("example note")).toBe(true);
    expect(raw.includes("Old local receipt")).toBe(false);
    expect(await processLibraryBackup(destination,raw,false)).toMatchObject({added:1,searches:1,unresolved:1});
    expect(await db.listBookmarks(destination)).toHaveLength(0);
    expect(await processLibraryBackup(destination,raw,true)).toMatchObject({added:1,searches:1});
    const restored=(await db.listBookmarks(destination))[0]!;
    expect(restored).toMatchObject({notes:"ملاحظة تجريبية",readingStatus:"reading",
      pinned:true,starred:true,checksDisabled:true,healthNote:"example note",healthStatus:"unchecked"});
    expect(restored.createdAt.toISOString()).toBe("2026-11-21T11:12:30.000Z");
    expect(restored.tags.map(t=>t.name)).toEqual(["book"]);
    const records=await listLibraryRecords(destination,"search");
    expect(records[0]?.payload.collectionId).toBe(restored.collectionId);
    expect(records[0]?.payload.collectionId).not.toBe(child!.id);
    expect(await db.listBookmarks(destination,{collectionId:Number(records[0]?.payload.collectionId)})).toHaveLength(1);
    await db.updateBookmarkNotes(destination,restored.id,"newer local note");
    expect(await processLibraryBackup(destination,raw,true)).toMatchObject({added:0,duplicates:1,searches:0});
    expect((await db.listBookmarks(destination))[0]?.notes).toBe("newer local note");
    const corrupt=JSON.stringify({...JSON.parse(raw),version:55});
    await expect(processLibraryBackup(destination,corrupt,true)).rejects.toThrow();
    expect(await db.listBookmarks(destination)).toHaveLength(1);
    expect(await db.listBookmarks(source)).toMatchObject([{id:original!.id,notes:"ملاحظة تجريبية"}]);
  } finally {
    (await db.getDb()).$client.close();
    rmSync(dir,{recursive:true,force:true});
  }
},25000);

it("canonicalizes each folder prefix and can back up older browser-encoded URLs", async () => {
  const { makeLibraryBackup, parseLibraryBackup, planLibraryMerge } = await import("../shared/libraryBackup");
  const oldUrl = "https://example.org/my saved article#part";
  const alreadySaved = "https://example.org/my%20saved%20article#part";
  const { raw } = makeLibraryBackup(
    [{ id: 10, name: "ΟΣ" }, { id: 11, name: "CAFÉ", parentId: 10 }],
    [{ collectionId: 11, url: oldUrl, title: "Legacy", notes: null, tags: [], createdAt: new Date() }],
    [{ name: "Scoped search", payload: { collectionId: 11 } }],
    [],
  );
  const fixture = JSON.parse(raw);
  fixture.folders[1][0] = "ος";
  fixture.bookmarks[0].folder = ["ος", "café"];
  fixture.searches[0].folder = ["ος", "café"];
  const backup = parseLibraryBackup(JSON.stringify(fixture));
  expect(backup.folders[1]).toEqual(["ΟΣ", "CAFÉ"]);
  expect(backup.bookmarks[0].folder).toEqual(["ΟΣ", "CAFÉ"]);
  expect(backup.searches[0].folder).toEqual(["ΟΣ", "CAFÉ"]);
  expect(backup.bookmarks[0].url).toBe(alreadySaved);
  expect(planLibraryMerge(backup, [{ url: oldUrl }], [], []).counts).toMatchObject({ added: 0, duplicates: 1 });
  expect(planLibraryMerge(backup, [{ url: "legacy non-URL" }], [], []).counts.added).toBe(1);
});

it("rejects restore when the active account does not match the preview", async () => {
  const { appRouter } = await import("./routers");
  const guest = "guest";
  const account = { id: 8, role: "user" as const };
  const caller = appRouter.createCaller({
    user: account,
  } as Parameters<typeof appRouter.createCaller>[0]);
  // A mismatched destination must be rejected before parsing or reading the file.
  await expect(caller.backup.restore({ raw: "not JSON", destination: "7" })).rejects.toMatchObject({ code: "CONFLICT" });
  await expect(caller.backup.restore({ raw: "not JSON", destination: guest })).rejects.toMatchObject({ code: "CONFLICT" });
});
