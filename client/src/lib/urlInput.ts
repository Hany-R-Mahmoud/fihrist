import type { MessageKey } from "@/i18n/dictionary";
import { BookmarkUrlError, parseBookmarkUrl } from "@shared/bookmarkUrl";

export function bookmarkUrlProblem(raw: string): MessageKey | null {
  if (!raw.trim()) return null;
  try { parseBookmarkUrl(raw); return null; }
  catch (error) {
    if (error instanceof BookmarkUrlError) {
      if (error.reason === "tooLong") return "dialog.urlTooLong";
      if (error.reason === "unsupported") return "dialog.urlUnsupported";
    }
    return "dialog.urlInvalid";
  }
}
export function bookmarkUrlValue(raw: string): string | null {
  try { return parseBookmarkUrl(raw).url; } catch { return null; }
}
