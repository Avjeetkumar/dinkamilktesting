# DINKA Milk & Dairy

## Run the local demo

The backend uses Node's built-in SQLite support. Use Node.js 22.13 or newer.

A local `.env` is configured for the two requested admin accounts and is excluded from version control. To configure another machine, copy `.env.example` to `.env` and set your own admin email/password pairs in `ADMIN_ACCOUNTS`:

```powershell
Copy-Item .env.example .env
# Edit .env and replace the example admin credentials.
npm.cmd start
```

Production-style local run:

```powershell
$env:NODE_ENV = "production"
npm.cmd run start:production
```

The server binds to `0.0.0.0:4173` by default. Set `HOST` or `PORT` to change it. `GET /api/health` returns a database readiness response and is suitable for load-balancer health checks.

## Vercel domains

The canonical site is `https://dinkamilk.com`. The Vercel routing config redirects every `www.dinkamilk.com` path to the matching apex path with a permanent redirect. In Project Settings → Domains, keep `dinkamilk.com` serving the project and set `www.dinkamilk.com` to redirect permanently to `dinkamilk.com`; do not configure the apex to redirect to `www`.

`ADMIN_ACCOUNTS` is a JSON array, for example:

```text
ADMIN_ACCOUNTS='[{"email":"admin1@example.com","password":"use-a-unique-password"},{"email":"admin2@example.com","password":"use-another-unique-password"}]'
```

Admin credentials are configured separately and cannot be created through public signup. The database is stored in `data\dinka.sqlite` by default; set `DB_PATH` to choose another location.

## Google sign-in (optional)

Create a Google OAuth client for a web application, add `http://localhost:4173` as an authorized JavaScript origin, and add `http://localhost:4173/api/auth/google/callback` as an authorized redirect URI. Then set these PowerShell variables before starting the server:

```powershell
$env:GOOGLE_CLIENT_ID = "your-google-client-id"
$env:GOOGLE_CLIENT_SECRET = "your-google-client-secret"
$env:GOOGLE_REDIRECT_URI = "http://localhost:4173/api/auth/google/callback"
npm.cmd start
```

Google sign-in uses Google's OAuth flow; it does not ask DINKA to verify or store a Google password. Without OAuth credentials, email/phone and password sign-in still works, while the Google button explains that setup is needed.

## Where data is stored

- Account identity, password hashes, sessions, and last-active time are stored in the local SQLite database. Plain-text passwords are not stored.
- Dairy records stay in browser IndexedDB, in a separate database for each signed-in user on that browser. Existing local records are moved to the first user account on that browser at first login. Use the app's backup download to keep a copy.
- The admin panel lists account/contact details and recent activity, not dairy records. "Active" means a user has made a request in the last five minutes.
- Browser data is not synchronized to other devices and can be lost if browser storage is cleared. The browser does not silently write to a user's local files; the user must download a backup.

The SQLite database and browser records are persistent on this machine/browser, but this setup is intended for a local demo. The Vercel configuration is for hosting the Node server; serverless filesystems and SQLite files are not durable across deployments or instances. Use a persistent hosted SQL database and a shared account backend before deploying for real users.
