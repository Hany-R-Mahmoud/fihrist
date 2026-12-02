/** One parser for capture/import; comparison is deliberately more conservative
 * than a generic canonical URL. Never use duplicateKey as a navigation target. */
export class BookmarkUrlError extends Error {
  constructor(public readonly reason: "invalid" | "unsupported" | "tooLong", message: string) {
    super(message);
  }
}

export function parseBookmarkUrl(raw: string) {
  const value = raw.trim();
  const invalid = () => new BookmarkUrlError("invalid", "Enter a valid HTTP or HTTPS URL");
  if (!value) throw invalid();
  if (value.length > 2048) throw new BookmarkUrlError("tooLong", "Enter a URL no longer than 2048 characters");
  if (/[\s\\\u0000-\u001f\u007f]/u.test(value) || /%(?![0-9a-f]{2})/i.test(value)) throw invalid();
  let url = value;
  const explicit = /^https?:\/\//i.test(value);
  if (!explicit) {
    // Only clearly domain-shaped bare input, not search text or relative paths.
    const authority = value.split(/[/?#]/, 1)[0] ?? "";
    if (!/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}(?::[0-9]{1,5})?$/i.test(authority)) {
      if (/^[a-z][a-z0-9+.-]*:/i.test(value)) throw new BookmarkUrlError("unsupported", "Only HTTP and HTTPS URLs can be saved");
      throw invalid();
    }
    url = "https://" + value;
  }
  if (url.length > 2048) throw new BookmarkUrlError("tooLong", "Enter a URL no longer than 2048 characters");
  let parsed: URL;
  try { parsed = new URL(url); } catch { throw invalid(); }
  const authority = url.replace(/^https?:\/\//i, "").split(/[/?#]/, 1)[0] ?? "";
  if (authority.includes("@") || parsed.username || parsed.password)
    throw new BookmarkUrlError("unsupported", "URLs with embedded credentials are not allowed");
  if (!authority || !parsed.hostname || !["http:", "https:"].includes(parsed.protocol)) throw invalid();
  // Preserve raw path, query encoding/order and fragment in the comparison,
  // rather than reserializing meaningful query values with URLSearchParams.
  const href = parsed.href;
  const hashAt = href.indexOf("#");
  const fragment = hashAt < 0 ? "" : href.slice(hashAt);
  const beforeHash = hashAt < 0 ? href : href.slice(0, hashAt);
  const queryAt = beforeHash.indexOf("?");
  let duplicateKey = href;
  if (queryAt >= 0) {
    const query = beforeHash.slice(queryAt + 1);
    const kept = query.split("&").filter(pair => {
      const key = new URLSearchParams(pair).keys().next().value ?? "";
      return !(/^utm_/i.test(key) || ["fbclid", "gclid", "mc_cid", "mc_eid"].includes(key.toLowerCase()));
    });
    if (kept.length !== query.split("&").length)
      duplicateKey = beforeHash.slice(0, queryAt) + (kept.length ? "?" + kept.join("&") : "") + fragment;
  }
  return { url, normalizedUrl: href, host: parsed.hostname, duplicateKey };
}

export function duplicateKeyForSavedUrl(raw: string): string {
  try { return parseBookmarkUrl(raw).duplicateKey; }
  catch { return raw; } // legacy records stay reviewable and are never rewritten
}
