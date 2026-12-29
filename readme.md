# Perry Hub — Guide

---

## iOS / Safari & PWA

Perry Hub is built mobile-first for iPhone (iOS Safari and installed home-screen PWA):

- **Safe areas & dynamic viewport** — `viewport-fit=cover`, `100dvh` shell height, and `env(safe-area-inset-*)` padding on the navbar, bottom tab bar, sheets, player, and auth screen.
- **No input zoom** — form fields are forced to 16px on phones so iOS Safari never zooms the page on focus; inputs carry proper `autocomplete` / `enterKeyHint` attributes.
- **Touch targets** — interactive controls are at least 44×44pt; `touch-action: manipulation` removes tap delay; hover styles only apply on devices that actually hover (`hoverOnlyWhenSupported`).
- **Self-hosted fonts** — Bebas Neue, Outfit and JetBrains Mono are bundled via `next/font` (no blocking Google Fonts `@import`).
- **Resilient storage** — all `localStorage` / `sessionStorage` access goes through `lib/storage.ts` with an in-memory fallback, so Safari's "Block All Cookies", Private Relay edge cases, or Lockdown Mode can't crash the app or trap it on the splash screen.
- **Installable PWA** — `app/manifest.ts`, generated PNG icons, Apple web-app meta tags, and a production-only service worker (`public/sw.js`) with an offline fallback page (`public/offline.html`).
- **Native HLS first** — `IPTVPlayer` uses the browser's built-in HLS support on Safari/iOS (preserving AirPlay/PiP) and only falls back to hls.js elsewhere. `http://` streams are rejected on HTTPS pages with a clear error.

### Mobile navigation

Phones get a bottom tab bar (Home, Manga, Anime, Alt, IPTV) hidden while a source is embedded, a full-screen Vault, bottom-sheet Settings, and bottom-sheet `Picker` controls instead of native `<select>` menus. Desktop keeps the top navigation and dropdown settings panel.

---

## IPTV

`app/api/iptv/route.ts` fetches and merges every playlist in `lib/iptv-sources.ts` on the server (in parallel, 1-hour in-memory cache, CDN cache headers) and returns one deduplicated channel list to `/api/iptv`. `hooks/useIPTV.ts` caches the result in IndexedDB (1-hour TTL, `sessionStorage` fallback) and falls back to direct client fetching only if the API route is unreachable.

### Default Sources

All playlists live in `lib/iptv-sources.ts` (`UNIQUE_IPTV_SOURCES`), including IPTV-Org, Free-TV, Pluto TV, Samsung TV Plus, Plex, Roku, apsattv bundles (Vizio, Xiaomi, DistroTV, Local Now, LG, Tablo, Fire TV, Redbox, Xumo) and IPTV-Org category playlists (news, sports, movies, music, documentary, entertainment).

### Adding a Source

Open `lib/iptv-sources.ts` and append to `IPTV_SOURCES`:

```typescript
{
  id: 'your-unique-id',   // unique, no spaces
  label: 'Source Name',   // shown in UI
  url: 'https://example.com/playlist.m3u',
}
```

> The parser (`lib/m3u.ts`) handles CRLF line endings and `#EXTVLCOPT` / `#KODIPROP` directives between `#EXTINF` and the stream URL. Only `http(s)` stream URLs are kept.

---

## Repo Sources

`lib/types.ts` defines source URLs for each content tab under `REPO_URLS`. `app/api/repos/route.ts` fetches all URLs in parallel, parses each payload with `lib/repo-parser.ts` (`parseRepoPayload` accepts legacy JSON arrays and the Keiyoushi extension-manifest format), validates/deduplicates them, caches the merged result for 1 hour in memory and at the CDN (`s-maxage=3600, stale-while-revalidate`), and serves it from `/api/repos`. `hooks/useRepos.ts` caches that payload in IndexedDB for 1 hour and falls back to direct GitHub fetching if the route is unavailable — the browser no longer makes a separate GitHub request for every repo (and every playlist) on each page load.

### Default Sources

See `REPO_URLS` in `lib/types.ts` — manga, anime and alternative groups.

### Adding a Source

Open `lib/types.ts` and append a URL to the relevant tab array:

```typescript
export const REPO_URLS: Record<Tab, string[]> = {
  manga: [
    'https://raw.githubusercontent.com/keiyoushi/extensions/repo/index.json',
    'https://example.com/manga-extra.json', // ← new source
  ],
  // ...
}
```

> Each URL may return either a legacy JSON array of `Source` objects or a Keiyoushi-style extension manifest (`{ extensionList: { extensions: [...] } }`). The manifest parser reads `name`, `packageName`, `versionName`, `resources.iconUrl` (https only), `contentWarning === 'CONTENT_WARNING_NSFW'` and the first `sources[].homeUrl`. Sources are deduplicated by normalized URL, first wins.

---

## My Sites & source icons

### My Sites

Users can save their own websites (`customSites` in `UserSettings`), signed in or as a guest:

- Stored in account settings (`{ merge: true }` writes), included in guest → account merges and JSON backup export/import; capped at 50 sites and deduplicated by normalized URL.
- Shown as a **My Sites** tab in the Vault, a shelf on Home once sites exist, and in global + Vault search. Manage from Settings → My Sites.
- Add/edit dialog (`components/CustomSiteDialog.tsx` + `lib/custom-sites.ts`): URLs are auto-prefixed with `https://` and must be public `http(s)` links (private/LAN/non-http rejected), the name defaults to the hostname, an optional emoji glyph can be set, and an **18+** flag hides the site while "Show 18+ sources" is off.
- The source detail sheet offers **Edit site** and a two-tap **Remove site**.
- Custom hosts are not in the proxy allowlist (`HOST_NOT_ALLOWED`), so they fall back to a direct iframe; sites that refuse framing get the usual **Open in Tab** overlay.

### Source icons

`components/SourceIcon.tsx` + `lib/site-icon.ts` resolve every source icon through a fallback chain, memoizing candidate lists and remembering failed URLs for the session so broken images never flash:

1. explicit `iconUrl` from the repo manifest (https only)
2. package-derived CDN icons (Keiyoushi / yuzono / tach-extension, derived from `pkg`)
3. Google S2 favicon (`https://www.google.com/s2/favicons?domain=<host>&sz=128`)
4. DuckDuckGo favicon (`https://icons.duckduckgo.com/ip3/<host>.ico`)
5. user emoji or a letter tile

`iconUrl` and `emoji` are preserved on bookmarks, recents and backups.

---

## Development

```bash
npm install
npm run dev        # local dev server
npm run verify     # typecheck + lint + tests
npm run build      # production build
```

| Script | Purpose |
|--------|---------|
| `npm run typecheck` | `tsc --noEmit` |
| `npm run lint` | `next lint` (keep at 0 warnings) |
| `npm test` | Node's built-in test runner (`tests/*.test.ts`) |
| `npm run build` | Production build |

CI runs the same checks plus the production build on every push (`.github/workflows/ci.yml`).

---

## Proxy & Security

All embedded content is served through `GET /api/proxy` (`lib/server/proxy.ts`), which enforces:

- **SSRF protection** — private/loopback/link-local/reserved addresses are blocked in every notation (IPv4 abbreviations, hex/octal, IPv6, IPv4-mapped, 6to4), both before the request and after every redirect; a `dnsLookup` hook re-verifies that every hop resolves only to public addresses. The proxy resolves through the runtime's system DNS and fetches the original hostname (no custom DoH resolver or DNS picker; legacy `dnsProvider` settings and `?dns=` params are ignored).
- **Redirect budget** — manual redirect following with a hop cap and per-hop re-validation.
- **Response limits** — 8MB body cap and upstream request timeout.
- **Sandboxing** — proxied HTML is delivered with a `sandbox` CSP (no `allow-same-origin`), so upstream scripts can never read Perry Hub state. Non-HTML responses get a strict `sandbox` header.
- **Document allowlist** — HTML/XHTML/SVG/XML bodies are only served for hosts discovered in our source registries; playlists and JSON pass through so stream health checks keep working.
- **Rate limiting** — per-IP request budget on the proxy route (generous enough for carrier CGNAT; headers-only `?check=1` probes use a separate bucket from page loads).

Client-side, `lib/net.ts` reuses the same address validation for "Open in Tab" and source URL hygiene.

> `?check=1` requests a headers-only health probe (no body download) — used by source/channel status checks. Source health checks now use `?check=1`, so scrolling the Anime tab no longer downloads full upstream pages.

### Working around sources that refuse embedding

Proxied pages run in a sandboxed opaque origin, which some sites treat as broken. `lib/server/proxy-runtime.ts` (injected as the first script in `<head>`) patches them up in-frame:

- **Storage shims** — `localStorage`/`sessionStorage`/cookies fall back to in-memory implementations when the opaque origin blocks them (storage resets on hard navigation; IndexedDB is not shimmed).
- **Navigation containment** — user clicks, GET form submissions, and `pushState` are rewritten back through the proxy so the frame never lands on the real origin (which would render blank behind `X-Frame-Options`). `_blank` links and `POST` forms intentionally escape (POST isn't proxied).
- **Refusal detection** — a scanner looks for explicit "open in external browser" interstitials and, after a failed WebSocket handshake (WebSockets can't be proxied serverless), connection-failure copy; either posts a message to the parent shell.
- **Direct-first fallback** — proxy pre-check failures for TLS/connection/fetch errors load the raw URL in the frame directly; a hung direct frame gets the overlay after 8s. The pre-check itself has an 8s client timeout so a slow probe never stalls opening a source.

When a refusal is detected (or the page is genuinely unreachable), a dismissible overlay offers **Open in Tab** — a real tab has no sandbox, no same-origin policy, and full WebSockets.

> **Note for iOS:** third-party sites that send `X-Frame-Options: DENY` or restrictive `frame-ancestors` cannot be embedded by Safari even through the proxy's sandboxed document (the proxy rewrites/strips headers where possible, but cookies/login-gated sites and some anti-bot pages still refuse). When that happens the overlay's **Open in Tab** button (and the navbar's Open in Tab icon) is the reliable path — Safari opens it in a real tab with full functionality.

---

## Accounts (optional)

Perry Hub works as a guest. Creating a Perry Hub ID syncs bookmarks, recents, My Sites and settings via Firebase.

### Firebase Authentication (Email/Password)

Accounts are backed by **Firebase Authentication** using the Email/Password provider, with an internal email derived from the Perry Hub ID:

```
<perryId lowercase>@perryhub.app
```

- Passwords are verified by Firebase Auth — no password hash, salt, or session token is stored in Firestore.
- The password only ever lives in Firebase Auth; the Perry ID is the public handle.
- `perryusers/{perryId}/settings/*` is readable/writable **only** by the Firebase Auth account whose email matches `perryId.lower() + '@perryhub.app'`. Guest settings remain scoped to the anonymous UID.
- Guests still use Firebase anonymous auth, with a 5-second boot fallback so a blocked/stalled auth init can never trap the app on the splash screen.

### ⚠️ One-time Firebase Console setup (required)

Before deploying this version:

1. **Firebase Console → Authentication → Sign-in method → Enable "Email/Password"** (do not enable Email link). Without this, sign-up and login fail with `auth/operation-not-allowed` (the UI shows "Sign-in is not configured on this project yet").
2. **Deploy the updated Firestore rules** (`firestore.rules`):
   ```bash
   firebase deploy --only firestore:rules
   ```
   The old rules allowed any signed-in user to read every `perryaccounts` document (including `sessionToken`) and overwrite `passwordHash` — a full account-takeover hole. The new rules make `perryaccounts` **read-only** and restrict `perryusers` settings to the matching Firebase Auth email.

### Legacy account migration

Existing accounts created before this update still have documents in `artifacts/perry-hub-v2/perryaccounts/{perryId}`:

- On login, if Firebase Auth rejects the credentials, the client reads the legacy verifier (read-only), verifies the old PBKDF2 password locally, and transparently creates the Firebase Auth account with a derived internal password. The user keeps their original Perry Hub ID and password and does not need to do anything.
- Settings stored under a mixed-case legacy Perry ID path are copied to the canonical lowercase path during migration.
- New registrations check that the ID isn't already an un-migrated legacy account so a new user can never inherit an old account's settings.
- Legacy `perryaccounts` documents are never written to from the client anymore. Once all users have logged in at least once, the `perryaccounts` rule block can be removed and the documents deleted in the Firebase Console.
- Legacy passwords shorter than 6 characters still migrate (they sign in via an internal password that satisfies Firebase's minimum); only new registrations enforce 6+ characters.

---

## Notes

- All repo/playlist fetches use `Promise.allSettled` — partial failures do not block the UI
- IPTV channels are deduplicated by stream URL across all sources
- Repo sources are merged per tab and deduplicated by URL
- Source health checks only run for cards scrolled into view and send headers-only probes (`?check=1`)
- Repo index and IPTV channel data are cached in IndexedDB with a 1-hour TTL and refreshed via `/api/repos` / `/api/iptv`
- Firestore uses persistent local caching (offline-capable) plus a local settings snapshot cache; all storage access degrades gracefully when Safari blocks storage
- `scripts/audit-sources.mjs` (optional) crawls every source through the proxy and writes a JSON report; requires `npm i -D playwright && npx playwright install chromium`
