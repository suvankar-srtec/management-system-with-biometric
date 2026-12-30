# Public site, member requirements and smaller refreshes

The public `/` page reads no application database. Its Login link opens `/login`
in a new tab. Existing setup links using `/?setup=1` redirect to `/login?setup=1`.

In Add/Edit Admin, Roles & Features now includes Basic Info switches for member
name, phone, email, gender, date of birth, age and address. These settings apply
to both member creation and editing and are checked on the server. Generated
member IDs remain automatic. Supplied values must still have valid formats.

No database schema migration is required. The switches are stored in the existing
`users.organization_access` JSONB field when an administrator is saved. Existing
organizations retain the previous defaults until their settings change. The
homepage itself makes no database changes.

Profile checks run every 15 seconds while visible. Unchanged checks omit profile
and logo payloads, and operational attendance changes no longer reload the whole
workspace. Authentication and account restrictions are checked freshly. Recent
attendance refreshes every 30 seconds with an opaque change cursor. The attendance
sheet requests 50 rows per page; its full report is requested only on download.
This is revision-based refresh, not a row-by-row event stream. Member directories
still load when the workspace initially opens or its business records change.

Both superadmin and the assigned organization can see device IP information.
Reported LAN IP is preferred. When only the receiver's public connection address
is known, it is explicitly labeled Public connection IP. NAT does not reveal a
reader's private LAN address. Restart the receiver with this release to request
the additional IP metadata. Existing organization scoping remains enforced.

## VPS update

Preserve the current database URL, driver, biometric encryption keys and reader
data. Do not rerun database setup or the PostgreSQL cutover.

```bash
(
  set -e
  cd /var/www/enacsys
  export PATH=/opt/node-v26.14.0-linux-x64/bin:$PATH
  umask 077
  git pull --ff-only
  npm run build
  mkdir -p .next/standalone/.next
  cp -a public .next/standalone/
  cp -a .next/static .next/standalone/.next/
  sed -i "s/^APP_BUILD_SHA=.*/APP_BUILD_SHA=$(git rev-parse HEAD)/" .env.local
  chmod 600 .env.local
  pm2 restart /etc/enacsys/ecosystem.config.js --only enacsys --update-env
  pm2 restart /etc/enacsys/receiver.config.js --only enacsys-adms --update-env
  curl --retry 10 --retry-delay 1 --retry-connrefused -fsS http://127.0.0.1:3040/api/app-version
  curl --retry 10 --retry-delay 1 --retry-connrefused -fsS http://127.0.0.1:8083/readyz
  pm2 save
)
```

## Legacy Neon recovery remains separate

Quota-suspended source access prevents export. A different client cannot remove
that restriction. Restore access to the source or locate a usable prior backup.
The following inventory is read-only and prints only filenames, sizes and table
counts, never template contents, keys, passwords or member rows:

```bash
cd /var/www/enacsys
/opt/node-v26.14.0-linux-x64/bin/node scripts/inspect-legacy-local-backups.mjs
```

Review the summary before selecting an import source. Do not restore an old dump
directly into the live database. The requested operation is a merge preserving
current Enacsys accounts and records. Biometric reuse requires compatible saved
templates and their original encryption keys, or recoverable reader enrollments.
Keep existing reader enrollments intact while recovery is pending.
