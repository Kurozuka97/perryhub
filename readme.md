# Perry Hub v3.1

[Open Perry Hub](https://perryhub.vercel.app)

Perry Hub brings manga, anime, alternative sources, live IPTV and your saved websites into one library. Use it as a guest or sign in with a Perry Hub ID to sync settings across devices.

## What's new in v3.1

- **Accent everywhere + custom colour:** Perry Hub buttons, the brand mark, active dock capsules, play buttons, search highlights, toggles and focus rings now follow your accent. Choose from six presets (Perry Blue, Tangerine, Lilac, Mint, Rose, Aqua) or pick any custom hex colour from **Settings → Appearance**. Custom colours are checked for readability on the dark canvas, saved with your settings and included in backups.
- **Calmer search focus:** tapping or focusing a search field draws a neutral (colourless) border instead of an accent border; it brightens softly and tints only the search glyph.
- **Mobile search fixes:** on iPhone, the text caret no longer drifts above the search bar when the keyboard opens, and clearing a Library search restores the full list immediately instead of flashing an empty state.
- **Version tracking:** the app version is shown in Settings (`Perry Hub v3.1.3`) and is bumped with each update.

## What's new in v3

- **Living Room design:** Apple TV–inspired Home shelves, full-bleed source cards, frosted navigation, and a searchable Library opened straight from the dock. Pick Perry Blue, Tangerine, Lilac, Mint, Rose or Aqua, or mix your own colour; AMOLED black is optional.
- **Profile pictures:** Open **Settings → Change profile icon** to choose from 12 presets (including Default) or upload a photo. Perry Hub crops the image to a square and resizes it to 192 × 192 on your device. The icon appears in Settings and the navbar, syncs for signed-in users, and is included in settings backups.
- **More source artwork:** Package icons and recovered manifest artwork take priority over favicons. Sites without a usable image get a letter tile; the provider that returned arrow-shaped placeholders was removed.
- **Security and reliability:** Upgraded to Next.js 16, React 19 and Firebase 13, tightened proxy and Firestore access, capped upstream downloads, and added a production dependency audit to CI.

---

## iOS / Safari & PWA

Perry Hub is built mobile-first for iPhone (iOS Safari and installed home-screen PWA):

- **Safe areas & dynamic viewport** — `viewport-fit=cover`, `100dvh` shell height, and `env(safe-area-inset-*)` padding on the navbar, slide-to-select dock, sheets, player, and auth screen.
- **No input zoom** — form fields are forced to 16px on phones so iOS Safari never zooms the page on focus; inputs carry proper `autocomplete` / `enterKeyHint` attributes.
- **Stable search caret** — Home and Library keep the section header and search bar outside the scroll container (no `position: sticky` ancestor around the input), and search docks/shells avoid `backdrop-filter` / `.glass` layers, so iOS WebKit draws the caret inside the field instead of floating it above the bar.
- **Touch targets** — interactive controls are at least 44×44pt; `touch-action: manipulation` removes tap delay; hover styles only apply on devices that actually hover (`hoverOnlyWhenSupported`).
- **Self-hosted fonts** — Inter Tight and DM Mono are bundled via `next/font`.
- **Resilient storage** — all `localStorage` / `sessionStorage` access goes through `lib/storage.ts` with an in-memory fallback, so Safari's "Block All Cookies", Private Relay edge cases, or Lockdown Mode can't crash the app or trap it on the splash screen.
- **Installable PWA** — `app/manifest.ts`, generated PNG icons, Apple web-app meta tags, and a production-only service worker (`public/sw.js`) with an offline fallback page (`public/offline.html`).
- **Native HLS first** — `IPTVPlayer` uses the browser's built-in HLS support on Safari/iOS (preserving AirPlay/PiP) and only falls back to hls.js elsewhere. `http://` streams are rejected on HTTPS pages with a clear error.

### Mobile navigation

Phones get a floating glass dock with six destinations (Home, Manga, Anime, Alt, Live, My Sites) all kept in view. Press and slide across the dock to move the highlight between sections, then release to switch the page to it; a simple tap still works. The dock is the main navigation: each destination renders as a normal page under the navbar, with no overlay to dismiss. It stays visible on every destination and is hidden only while a source is embedded. The same destinations appear in the desktop capsule, highlighting the active page. Settings opens full-screen on phones; picker controls use bottom sheets. Desktop uses a centered Settings dialog.

---

## IPTV

`app/api/iptv/route.ts` fetches the playlists in `lib/iptv-sources.ts` in parallel, limits each response to 16 MiB, and serves one deduplicated channel list from `/api/iptv`. Results are cached for an hour with CDN caching and a stale fallback. `hooks/useIPTV.ts` caches the list in IndexedDB and tries the playlists directly if the API cannot provide a usable list.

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

`lib/types.ts` defines source URLs under `REPO_URLS`. `/api/repos` fetches them in parallel with a 16 MiB limit per response, parses and deduplicates them by tab, and caches the merged result for an hour. If all feeds for a tab fail, its previous cached list is kept when available. `hooks/useRepos.ts` also caches the catalogue in IndexedDB and can fetch the feeds directly if the API is unavailable.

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

> Each URL may return either a legacy JSON array of `Source` objects or a Keiyoushi-style extension manifest (`{ extensionList: { extensions: [...] } }`). The parser expands the manifest's per-language source entries and reads their `homeUrl`, extension metadata and HTTPS icon URL. The first entry for each normalized URL wins.

---

## My Sites & source icons

### My Sites

Users can save their own websites (`customSites` in `UserSettings`), signed in or as a guest:

- Stored in account settings (`{ merge: true }` writes), included in guest → account merges and JSON backup export/import; capped at 50 sites and deduplicated by normalized URL.
- Shown as the **My Sites** destination in the dock, a shelf on Home once sites exist, and in global + My Sites search. Manage from Settings → My Sites.
- Add/edit dialog (`components/CustomSiteDialog.tsx` + `lib/custom-sites.ts`): URLs are auto-prefixed with `https://` and must be public `http(s)` links (private/LAN/non-http rejected), the name defaults to the hostname, an optional emoji glyph can be set, and an **18+** flag hides the site while "Show 18+ sources" is off.
- The source detail sheet offers **Edit site** and a two-tap **Remove site**.
- Custom hosts are not in the proxy allowlist (`HOST_NOT_ALLOWED`), so they fall back to a direct iframe; sites that refuse framing get the usual **Open in Tab** overlay.

### Source icons

`components/SourceIcon.tsx` and `lib/site-icon.ts` resolve source artwork in this order:

1. Manifest artwork, including known mirrors and HTTPS versions of legacy URLs.
2. Extension package artwork from the supported repositories.
3. Google S2 favicon; undersized images are skipped.
4. A letter tile when no image loads. A custom site's chosen emoji overrides automatic artwork.

`iconUrl` and `emoji` are preserved on bookmarks, recents and backups.

---

## Development

Use Node.js 22, the version used in CI.

```bash
npm ci
npm run dev        # local dev server
npm run verify     # typecheck + lint + tests
npm run build      # production build
```

| Script | Purpose |
|--------|---------|
| `npm run typecheck` | `tsc --noEmit` |
| `npm run lint` | ESLint with zero warnings |
| `npm test` | Node's built-in test runner (`tests/*.test.ts`) |
| `npm run build` | Production build |

GitHub Actions runs the production dependency audit, typecheck, lint, tests and build on pull requests and pushes to `main`. Vercel deploys `main`; Firestore rules are released separately.

---

## Proxy & Security

Catalogue sources can use `GET /api/proxy`. Custom sites outside the registry fall back to a direct iframe. The proxy enforces:

- **Destination checks** — the source registry allowlist applies before every outbound request, including redirects and health checks. If the registry is unavailable, the proxy can reuse its last known good list; without one it returns an error.
- **DNS validation** — the connection uses the public addresses validated by its DNS lookup, while preserving the original hostname for HTTP and TLS. Private and reserved addresses are rejected.
- **Redirect budget** — manual redirect following with a hop cap and per-hop re-validation.
- **Response limits** — 8 MiB body cap and upstream request timeout.
- **Sandboxing** — proxied HTML is delivered with a `sandbox` CSP (no `allow-same-origin`), so upstream scripts can never read Perry Hub state. Non-HTML responses get a strict `sandbox` header.
- **Rate limiting** — best-effort per-IP budgets on each server instance, with separate buckets for page loads and health probes.

Client-side, `lib/net.ts` reuses the same address validation for "Open in Tab" and source URL hygiene.

> `?check=1` requests a headers-only health probe (no body download) — used by source/channel status checks. Source health checks now use `?check=1`, so scrolling the Anime tab no longer downloads full upstream pages.

### Working around sources that refuse embedding

Proxied pages run in a sandboxed opaque origin, which some sites treat as broken. `lib/server/proxy-runtime.ts` (injected as the first script in `<head>`) patches them up in-frame:

- **Storage shims** — `localStorage`/`sessionStorage`/cookies fall back to in-memory implementations when the opaque origin blocks them (storage resets on hard navigation; IndexedDB is not shimmed).
- **Navigation containment** — user clicks, GET form submissions, and `pushState` are rewritten back through the proxy so the frame never lands on the real origin (which would render blank behind `X-Frame-Options`). `_blank` links and `POST` forms intentionally escape (POST isn't proxied).
- **Refusal detection** — a scanner looks for explicit "open in external browser" interstitials and, after a failed WebSocket handshake (WebSockets can't be proxied serverless), connection-failure copy; either posts a message to the parent shell with the current page URL.
- **Navigation reporting** — proxied pages report `pushState`, `replaceState`, `popstate` and document-title changes to the parent, which drives the in-frame Back/Forward/Reload toolbar, keeps the address bar's `?embed=` deep link in sync, and remembers the last visited page per host to resume next time.
- **Direct-first fallback** — proxy pre-check failures for TLS/connection/fetch errors load the raw URL in the frame directly; a hung direct frame gets the overlay after 8s. The pre-check itself has an 8s client timeout so a slow probe never stalls opening a source.

The embedded view adds a loading surface while the proxy/direct decision runs, a browser-style Back/Forward/Reload/Share toolbar, and history integration so the browser/Android back button closes the frame. Proxy-vs-direct decisions and embed failures are cached per host for the session; per-site "Always open in new tab" preferences live in the source detail sheet and Settings. When a refusal is detected or the page is unreachable, the overlay shows the source icon/name, whether the proxy or direct connection failed, and offers **Try again**, **Open in Tab**, **Don't embed this site again**, **Dismiss** and **Back to home**. Embeds also request `fullscreen`, `autoplay`, `encrypted-media` and `picture-in-picture` permissions and pad for the bottom safe area.

> **Note for iOS:** third-party sites that send `X-Frame-Options: DENY` or restrictive `frame-ancestors` cannot be embedded by Safari even through the proxy's sandboxed document (the proxy rewrites/strips headers where possible, but cookies/login-gated sites and some anti-bot pages still refuse). When that happens the overlay's **Open in Tab** button (and the navbar's Open in Tab icon) is the reliable path — Safari opens it in a real tab with full functionality.

---

## Accounts (optional)

Perry Hub works as a guest. Creating a Perry Hub ID syncs bookmarks, the 10 most recent sources, My Sites, profile pictures and other settings via Firebase.

### Firebase Authentication (Email/Password)

Accounts are backed by **Firebase Authentication** using the Email/Password provider, with an internal email derived from the Perry Hub ID:

```
<perryId lowercase>@perryhub.app
```

- Firebase Auth verifies passwords for current accounts. Their Firestore settings do not store password verifiers or session tokens.
- `perryusers/{perryId}/settings/*` is readable/writable **only** by the Firebase Auth account whose email matches `perryId.lower() + '@perryhub.app'`. Guest settings remain scoped to the anonymous UID.
- Guests still use Firebase anonymous auth, with a 5-second boot fallback so a blocked/stalled auth init can never trap the app on the splash screen.

### Firebase setup and rules deployment

For a new Firebase project, enable **Email/Password** and **Anonymous** sign-in and create the default Firestore database. The production app uses `perry-hub`. Changing the app's release version does not rename its existing Firestore namespace (`perry-hub-v2`).

The v3 rules are live on the production project. For future rules releases, compare the live rules before publishing. Use the [Firestore Rules console](https://console.firebase.google.com/project/perry-hub/firestore/rules), or deploy from a Firebase CLI configuration with `{"firestore":{"rules":"firestore.rules"}}` in `firebase.json` next to the rules file:

```bash
firebase deploy --project perry-hub --only firestore:rules
```

The rules enforce account and guest ownership and limit avatar values and saved lists. Vercel does not publish Firestore rules.

### Legacy account migration

Accounts created before the Firebase Auth migration may still have records under `artifacts/perry-hub-v2/perryaccounts/{perryId}`:

- On login, if Firebase Auth rejects the credentials, the client reads the legacy verifier (read-only), verifies the old PBKDF2 password locally, and transparently creates the Firebase Auth account with a derived internal password. The user keeps their original Perry Hub ID and password and does not need to do anything.
- Settings stored under a mixed-case legacy Perry ID path are copied to the canonical lowercase path during migration.
- New registrations check for unmigrated IDs to avoid inheriting legacy account settings.
- Legacy records are read-only and collection queries are blocked. Exact-ID reads by authenticated clients remain available for migration; remove this access once migration is retired or moved server-side.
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
