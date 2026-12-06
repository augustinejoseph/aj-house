# aj-house

A standalone private house-visit notebook for a family. Next.js App Router + Auth.js Google login, Drizzle + Neon PostgreSQL, and private Cloudflare R2 photos. No launcher integration, AI, Maps API, or SEO tooling.

## Local setup

Use Node 24 LTS (minimum 22.12). Local PostgreSQL uses the `augustine` role on localhost:5432; replace the username in the example on another machine. Run `npm ci`, copy `.env.example` to `.env.local`, and fill in the configuration. Explicit environment variables override values inside `APP_CONFIG`; `.env.local` takes precedence over `.env`. Never expose `APP_CONFIG` to the browser.

- `DATABASE_URL`: dedicated PostgreSQL/Neon database; use the pooled URL for runtime.
- `AUTH_SECRET`: generate with `openssl rand -base64 32`.
- `AUTH_URL`: app origin, locally `http://localhost:3006`.
- Access is managed in the app by **augustine.augustine4@gmail.com**, the permanent owner. Sign in with this Google account and open **Manage access** to grant viewer or editor permissions, change roles, or remove access. A viewer can read all houses and photos; an editor can also change them. Only the owner can manage access. `ALLOWED_EMAILS` is no longer used.
- `AUTH_GOOGLE_ID` / `AUTH_GOOGLE_SECRET`: Google OAuth web application credentials. Add `<origin>/api/auth/callback/google` as an authorized redirect URI, including localhost for development. Google test-mode applications also need approved test users.
- `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET`: dedicated private R2 bucket and scoped read/write credentials.

Run `npm run db:migrate` explicitly, then `npm run dev`. Open port 3006. No database connection is needed to render the sign-in shell; protected features require configuration.

## Production

1. Create a dedicated Neon database and private R2 bucket. Leave public bucket access disabled.
2. Set an R2 lifecycle rule to delete the `staging/` prefix after **one day**. Interrupted direct uploads and briefly reusable signed upload links can leave temporary objects there. Published photos use `photos/` and must not have this expiry rule.
3. Run `npm run r2:cors` with the production `AUTH_URL`; apply the printed policy in the bucket CORS settings. Include localhost separately if sharing a development bucket (a separate development bucket is preferable).
4. Create an independent Vercel project with this directory as root, Node 24, build `npm run build`. Set `APP_CONFIG` to the JSON object alone, without the dotenv assignment or outer quotes. Use the production HTTPS `AUTH_URL` and Google callback.
5. Run `npm run db:migrate` against the target database before deploying application code. Migration does not run during builds. Configure Neon restore/backups to match your retention needs.
6. Verify login with two approved accounts and rejection with an unapproved account; add/edit/compare/archive/restore a house; upload/remove a phone photo; verify stale edits return a conflict. Configure R2 CORS for the exact final origin before testing uploads.
7. On a physical phone, open the production HTTPS site, view house photos, wait for offline readiness, switch to airplane mode and reload. Check browsing and that mutation controls are disabled. Reconnect, refresh, and verify updates from another family account. Sign out and verify offline data is gone.

The local PostgreSQL database `aj_house` is configured in the ignored `.env`, and the initial and access-role migrations have been applied locally. Production Vercel, Neon, R2, OAuth, DNS, and secrets are not provisioned by this checkout. Apply all migrations to Neon before deploying the new permission system; existing allowlist accounts must be granted access by the owner.

## Data and photo behavior

Required: asking price (INR), age (completed years, 0 for new), land cents, bedrooms. All other fields are optional, including the manually entered expected final price and attached bathroom count. There is no automatic valuation. Optional house names fall back to a stable ID label. Status is visited, shortlisted, or passed on; archiving preserves the record and its photos.

Updates include a version and use an atomic conditional update. A stale editor keeps its form and must reload explicitly before saving again. Photo changes also advance the house version. The last editor and time are displayed; this is not a full audit log.

Photos are resized client-side to a maximum 1600px, converted to JPEG, and compressed toward 500 KB (hard upload ceiling 2 MB). The server validates size, actual image format, dimensions, and decoding, strips metadata by re-encoding, and publishes to a separate immutable key. Browser upload URLs expire after five minutes. Read URLs are also five-minute bearer links: do not share them. Interrupted uploads have retry/remove controls while the page remains open. Closing the page loses the unsent local upload queue; reselect the photo after reopening. Temporary pending metadata may remain after interruption; it is never shown as a completed photo.

Each house can include an optional YouTube video link (watch, short, live, or youtu.be). Its thumbnail appears in the list and detail view and opens YouTube; playback requires internet. No YouTube API key or automatic metadata fetching is needed. Thumbnails load from YouTube and are not part of the private R2 cache.

Choose **Set as primary photo** in the gallery to set the card cover. Cards support previous/next buttons and horizontal swipes without opening the house. Selecting a cover uses the same version conflict protection as editing a house; removing it falls back to the first remaining photo.

Photos can be removed permanently with confirmation. Houses can only be archived/restored. No document attachments or offline editing are included.

## Offline and privacy

The service worker caches only the public app shell and static assets. Private metadata and viewed photos live in IndexedDB, scoped to the last verified family email. All records refresh online, photos reuse immutable version keys, removed photos are pruned, and switching accounts clears prior cached photos. The cache stores no signed URLs.

An offline copy is accessible to someone using the same browser profile/device. Offline access cannot check session expiry or an access revocation until the next online request. Use device screen locking. Sign-out clears private storage before ending the session. Offline sign-out clears storage immediately and completes server sign-out when connectivity returns. Other open tabs recheck when focused; do not rely on remote sign-out to erase a disconnected device.

Storage quota failures do not roll back server saves. The app reports incomplete offline storage and offers clear-cache and persistence controls. Browser eviction can remove the copy. Clearing the phone copy does not delete server records or R2 photos. Press Refresh online to start caching again. Only viewed photos are downloaded; open a house detail to cache its full gallery. Phone copies reduce repeat downloads, not R2 storage. There is no cross-device offline synchronization or local encryption layer.

## Checks

`npm test` covers input validation, formatting, authorization, conflicts, image validation, and private IndexedDB behavior. `npm run test:db` verifies persisted roles and revocation against the migrated local `aj_house` database, using a temporary account that is removed afterward. `npm run typecheck` checks TypeScript. `npm run build` produces the production application. `npm run test:browser` uses Playwright with mocked authenticated API responses and a dedicated local production server on port 3106; install Chromium with `npx playwright install chromium` if needed, or use `PLAYWRIGHT_CHANNEL=chrome npm run test:browser` with installed Google Chrome. Browser tests do not substitute for live OAuth/Neon/R2 or physical-phone verification.

Implementation references: [Next.js route handlers](https://nextjs.org/docs/app/api-reference/file-conventions/route), [R2 presigned URLs](https://developers.cloudflare.com/r2/api/s3/presigned-urls/).

## Install as a web app

The manifest includes 192px/512px PNG icons, a maskable icon, and an Apple touch icon. The production service worker saves the public shell and static assets for offline launches; private details and viewed photos stay in IndexedDB. Use HTTPS in production (localhost works for testing). The **Install app** button uses the browser install prompt when available; Safari users get Share → Add to Home Screen instructions. The app opens in a standalone window after installation. Regenerate icons with `node scripts/generate-icons.mjs` after changing `public/icon.svg`.

## Agents, prices, and adding photos

The house form accepts asking and expected final prices in **lakhs** (for example, `75.5` means ₹75,50,000). Database/API values remain in rupees so existing records retain their value; editing converts them back to lakhs.

Select a reusable agent profile from the optional **Agent** dropdown, or choose **Create new agent** to save a name and optional phone number without leaving the form. Editors and the owner can create profiles; viewers can read them. Selected agent details are included in the house’s offline copy. Existing freeform contact details are preserved separately. Apply the new `agents` table migration before deploying this version to Neon; it has already been applied locally.

Saving a new house opens **Add & manage photos**. This screen shows uploaded photos and pending previews, supports adding more photos, deleting uploaded ones, and choosing the primary image used by the card. Changes save immediately; **Done with photos** returns to the details. Open it again using **Add photos** on an existing house. The first uploaded photo is the primary image until another is selected.
