import { fetchRequestHandler } from "@trpc/server/adapters/fetch";
import { waitUntil } from "@vercel/functions";
import { drainCloudJobs } from "../../server/services/cloudJobDrain.js";
import { appRouter } from "../../server/routers.js";
import { sdk } from "../../server/_core/sdk.js";
import type { TrpcContext } from "../../server/_core/context.js";

// Vercel Node Function. Never runs the local Express server or SQLite runner.
export default {
  async fetch(request: Request): Promise<Response> {
    if (process.env.FIHRIST_MODE !== "cloud") {
      return Response.json({ error: "Neon cloud mode not configured" }, { status: 503, headers: {"Cache-Control":"no-store"} });
    }
    const origin = request.headers.get("origin");
    if (request.method !== "GET" && origin) {
      try {
        const parsed = new URL(origin);
        const host = request.headers.get("x-forwarded-host") || request.headers.get("host");
        if (parsed.protocol !== "https:" && parsed.hostname !== "localhost") return Response.json({error:"Forbidden origin"}, {status:403});
        if (parsed.host !== host) return Response.json({error:"Forbidden origin"},{status:403});
      } catch {
        return Response.json({error:"Invalid origin"},{status:403});
      }
    }
    let user: TrpcContext["user"] = null;
    try {
      user = await sdk.authenticateRequest({headers:request.headers} as never);
    } catch { /* Public auth.me returns null; protected procedures return UNAUTHORIZED. */ }
    const response = await fetchRequestHandler({
      endpoint: "/api/trpc",
      req: request,
      router: appRouter,
      createContext: async () => ({req:request,res:null,user} as unknown as TrpcContext),
      responseMeta() {
        return { headers: { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } };
      },
    });
    // Best-effort job processing after a bookmark mutation; Waiting work requires another user action.
    const isJobCreatingMutation = request.method === "POST" &&
      /(bookmarks\.add|bookmarks\.importNetscape|health\.queueNow|health\.checkOne|health\.lookupArchive|topics\.refresh|bookmarks\.retryFailed)/.test(new URL(request.url).pathname);
    if (user && response.ok && isJobCreatingMutation) {
      try {
        const path = new URL(request.url).pathname;
        const type = /health\.(queueNow|checkOne)/.test(path) ? "health_check"
          : /health\.lookupArchive/.test(path) ? "wayback_lookup"
          : /topics\.refresh/.test(path) ? "shelf_refresh"
          : /bookmarks\.retryFailed/.test(path) ? undefined : "scrape";
        waitUntil(drainCloudJobs(2, user.id, type).catch(error => {
          console.error("[Fihrist] Deferred job processing failed", error);
        }));
      } catch (error) {
        console.error("[Fihrist] Could not schedule deferred jobs", error);
      }
    }
    return response;
  },
};

