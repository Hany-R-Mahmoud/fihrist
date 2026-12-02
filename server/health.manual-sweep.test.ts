import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { expect, it, vi } from "vitest";

vi.mock("./services/linkSafety.js", async (original) => {
  const actual = await original<typeof import("./services/linkSafety.js")>();
  const { normalizeBookmarkUrl } = await import("./services/bookmarkUtils.js");
  return {
    ...actual,
    checkLinkHealth: vi.fn(async (url: string) => {
      const blocked = new URL(url).hostname.startsWith("blocked.");
      return { healthStatus: blocked ? "needs_review" : "healthy", httpStatus: blocked ? 403 : 200, finalUrl: url, healthError: null, failureClass: blocked ? "blocked" : "none", networkCode: null, redirectChain: "[]", finalHost: new URL(url).hostname, titleSnapshot: null, bodyHash: null, contentLength: null, moveClass: "none", bodySample: "" };
    }),
    assertPublicUrlTarget: vi.fn(async (url: string) => normalizeBookmarkUrl(url)),
  };
});

it("reports a paced batch without losing waiting work and emits the Gazette after completion", async () => {
  const dir = mkdtempSync(join(tmpdir(), "fihrist-manual-sweep-"));
  vi.stubEnv("FIHRIST_DATA_DIR", dir);
  vi.stubEnv("FIHRIST_MODE", "local");
  const db = await import("./db");
  try {
    await db.upsertUser({ openId: "fixture-owner" });
    const user = await db.getUserByOpenId("fixture-owner");
    const { appRouter } = await import("./routers");
    const caller = appRouter.createCaller({ user, req: { headers: {} } as never, res: {} as never });
    const links = [];
    for (const slug of ["one", "two", "three", "four", "blocked"]) {
      links.push(await caller.bookmarks.add({ url: "https://" + slug + ".example.org/" }));
    }
    expect(await caller.health.queueNow()).toMatchObject({ queuedCount: 5, pendingCount: 5 });
    expect((await caller.health.timeline({ bookmarkId: links[4]!.id })).jobStatus).toBe("pending");
    expect(await caller.bookmarks.processQueue()).toMatchObject({ processed: 4, completed: 4, deferred: false });
    expect(await caller.bookmarks.processQueue()).toMatchObject({ processed: 0, deferred: true });
    expect(await caller.health.runProgress()).toMatchObject({ total: 5, checked: 4, pending: 1 });
    expect(await caller.digest.latest()).toBeNull();
    await new Promise(resolve => setTimeout(resolve, 850));
    expect(await caller.bookmarks.processQueue()).toMatchObject({ processed: 1, completed: 1, deferred: false });
    const final = await caller.health.runProgress();
    expect(final).toMatchObject({ total: 5, checked: 5, pending: 0 });
    expect(final.completedAt).toBeTruthy();
    expect(await caller.digest.latest()).not.toBeNull();
    for (const b of links) {
      const history = await caller.health.timeline({ bookmarkId: b.id });
      expect(history.jobStatus).toBe("completed");
      expect(history.entries).toHaveLength(1);
      expect(history.entries[0]?.status).toBe(b.url.includes("blocked") ? "needs_review" : "healthy");
    }
  } finally {
    (await db.getDb()).$client.close();
    vi.unstubAllEnvs();
    rmSync(dir, { recursive: true, force: true });
  }
}, 25000);
