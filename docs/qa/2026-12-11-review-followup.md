# Fihrist — Review Team follow-up, 2026-12-11

Baseline: `93a098c89a4d095b469984befa0303276cf9789d` on GitHub main, also the READY `fihristy.vercel.app` deployment (`dpl_HKimSbkUKHH1yDP1q2Hiy37WNWQT`). Public HTTP observations were checked separately from React behavior. No real accounts, bookmark data, production writes, auth configuration, or schema changes were used.

| # | Verdict | Evidence and disposition |
| --- | --- | --- |
| 1 | Partly confirmed; fixed the gaps | An Arabic dictionary and RTL already served the library. The sign-in shell and legal pages were English. Arabic-first sign-in, recoverable errors and Arabic/English legal URLs now use the same persisted language as the landing and library. |
| 2 | Accurate behavior, not classified as a defect | `Disallow: /`, `noindex` and missing sitemap verified. Main deliberately added the private-app restriction in `2de0d27`; a different October branch proposed public indexing but was never merged. No change to crawler policy. Publishing only informational URLs is a separate decision, not a privacy control. |
| 3 | Partly confirmed; fixed | The image URL was relative; raw live PNG and the repo image both measured **1200×630**, not 1136×630. Canonical Arabic Open Graph/Twitter absolute image set; the English artwork already exists, but a separate English landing URL wasn't introduced. |
| 4 | Partly confirmed; fixed the journey | Login was intended for private library access; working Guest Mode was already behind a button. `/guest` is now a direct and shareable local-library entry. Signed-out health-section CTA opens guest instead of saying “Browse your library” before sign-in. No guest flag is written to affect other tabs. |
| 5 | Confirmed; fixed | Static example totals and “last checked just now” presentation were not labeled. Clearly labeled sample library, sample check and counts; Arabic figures follow Egyptian locale. |
| 6 | Confirmed; fixed | `/gazette` was a provider 404, not an absent Gazette feature. Added static branded 404 for real unknown URLs and kept its HTTP status; only known application routes get the SPA shell. |
| 7 | Confirmed launch target; fixed | PWA started on `/`. It now launches `/library` with the existing app ID and a guest shortcut. Screenshots and additional actions are optional; device installation not tested. |
| 8 | Confirmed in emitted worker; fixed | The generated worker, not the old public copy, precached SVGs and reused v1. One generated worker now versions its allowlisted static cache by the build, includes real manifest PNGs, and keeps API/auth/lookup responses out. Offline keeps a guest-entry shell and gives cloud entry a dedicated fallback. |
| 9 | Confirmed transfer; fixed, LCP not claimed | Compiled HTML included the development editor runtime and library shared the landing JS. Candidate defers library chunk and omits the editor/debug runtime in production. Initial HTML **369.78 → 2.72 kB**, initial JS **1,193.43 → 892.77 kB** (uncompressed Vite output, same cloud-mode build flags). Library still shares design tokens/CSS. This is a byte comparison, not a timing benchmark. |
| 10 | Confirmed; fixed | Put privacy and terms before account entry on the landing and sign-in, with functional Arabic/English direct links. |
| 11 | Confirmed stale wording; fixed | Policy said cloud was “being prepared.” Readiness endpoint alone doesn't prove OAuth. Current policy documents app-hosted Google sign-in, managed email sign-in, private Neon data and guest isolation from source. Existing public GitHub issue channel now warns not to post personal information; no unverified contact promised. |
| 12 | Product suggestion | AI, imports, extension, Gazette, and browser backup already exist in the source; the landing need not promise pricing or unverified limits. Public comparison or pricing not introduced. |
| 13 | Copy improvement; applied | Replaced the provider name in the primary onboarding promise with browser-only guest storage and account access across devices. Kept provider details on the policy page. |

Google OAuth callback, real-account data, external share crawlers, and physical PWA install were not exercised.


## Verification on the candidate

- TypeScript, Vercel web build and compiled server/auth-boundary check passed.
- Vitest: **178 passed, 1 skipped**; the existing integration requires a disposable PostgreSQL connection and was not needed to test the UI change.
- Local compiled Chromium: 390px Arabic/English persistence through legal navigation; signed-out account entry with mocked session only; guest URL, synthetic quick-save and reload with no API traffic; unaffected account tab; cache scope/asset checks and offline guest reload; actual branded HTTP 404.
