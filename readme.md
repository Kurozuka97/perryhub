# Perry Hub

Perry Hub is a mobile-first web app for discovering manga and anime sources, watching live IPTV, and organizing saved websites. Browse as a guest or create a Perry Hub ID to sync your library across devices.

**[Open Perry Hub](https://perryhub.vercel.app)**

## Features

- Search and filter source catalogues, bookmark favorites, and revisit recently opened sources.
- Browse compatible sites in a built-in viewer with a mobile address bar, reload, and **Open in Tab**. Embedded sites cannot open pop-ups.
- Watch live IPTV with **What’s on now** listings for supported Pluto TV channels and a **CC** selector on streams with caption or subtitle tracks.
- Organize custom sites, import or export settings, and install Perry Hub from your browser as a progressive web app.

Some sites don’t support embedding or require a separate sign-in. Use **Open in Tab** to visit those sites directly.

## Development

Use Node.js 22.6 or later.

```sh
npm ci
npm run dev
```

Open [localhost:3000](http://localhost:3000). Before submitting changes, run `npm run verify` for type checking, linting, and tests, then `npm run build` for a production build.

- Source catalogues are configured in [`lib/types.ts`](lib/types.ts); IPTV playlists are configured in [`lib/iptv-sources.ts`](lib/iptv-sources.ts).
- Set `NEXT_PUBLIC_FIREBASE_API_KEY` in `.env.local` for local development and in Vercel's environment settings before deploying. Use the Firebase web key for the project configured in [`lib/firebase.ts`](lib/firebase.ts). Set it for Production and also for Preview if you use preview deployments. The web key is visible to browsers; restrict it to the Firebase APIs the app needs.
- For an independent deployment, update the Firebase project identifiers in [`lib/firebase.ts`](lib/firebase.ts), enable Email/Password and Anonymous sign-in, and deploy [`firestore.rules`](firestore.rules) separately from the web app.

## Credits

Perry Hub is maintained by [Kurozuka97](https://github.com/Kurozuka97) and the [project contributors](https://github.com/Kurozuka97/perryhub/graphs/contributors).

- **Source catalogues:** [Keiyoushi](https://github.com/keiyoushi/extensions), [Yuzono Manga](https://github.com/yuzono/manga-repo) and [Anime](https://github.com/yuzono/anime-repo), [Kareadita](https://github.com/Kareadita/tach-extension), [Secozzi](https://github.com/Secozzi/aniyomi-extensions), [Swakshan](https://github.com/Swakshan/mangayomi-swak-extensions), [Schnitzel5](https://github.com/Schnitzel5/sugoi-modules), [gato404](https://github.com/gato404/kegareta-sauces), [Mallyd11](https://github.com/Mallyd11/mangayomi-anime-extensions), and [Kurozuka97's Anime and Alternative catalogues](https://github.com/Kurozuka97/Anime-Repo).
- **IPTV playlists and guide:** [IPTV-org](https://github.com/iptv-org/iptv), [Free-TV](https://github.com/Free-TV/IPTV), [BuddyChewChew](https://github.com/BuddyChewChew/app-m3u-generator) (Pluto TV, Samsung TV Plus, Plex, Roku), [Apsattv](https://www.apsattv.com/), and [Matt Huisman](https://i.mjh.nz/) (Pluto TV programme guide).
- **Source artwork:** The catalogue maintainers, [Keiyoushi](https://github.com/keiyoushi/extensions-source), [Kohi-den](https://github.com/Kohi-den/extensions-source), [cuong-tran](https://github.com/cuong-tran/aniyomi-extensions), [salmanbappi](https://github.com/salmanbappi/sb-extensions-source), and the [Mangayomi Forked mirror](https://github.com/mangayomi-forked/mangayomi-extensions) for artwork referenced by m2k3a and entityJY. Google’s favicon service provides fallback icons.
- **Software and design:** [Next.js](https://nextjs.org/), [React](https://react.dev/), [Tailwind CSS](https://tailwindcss.com/), [Motion](https://motion.dev/), [Lucide](https://lucide.dev/), [hls.js](https://github.com/video-dev/hls.js), and [Firebase](https://firebase.google.com/). Fonts are [Inter Tight](https://fonts.google.com/specimen/Inter+Tight) and [DM Mono](https://fonts.google.com/specimen/DM+Mono). The home layout is inspired by Apple TV.

Perry Hub is an independent aggregator. Third-party content, artwork, and trademarks belong to their respective rights holders. Listing a source does not imply affiliation or endorsement.
