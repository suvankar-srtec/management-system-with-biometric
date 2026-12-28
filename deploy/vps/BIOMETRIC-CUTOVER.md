# Fingerprint deployment to mm.digigraptek.com

Face work is paused. This release must preserve the existing site's QR features,
company records, accounts and passwords. Do not replace the site's database URL
with the development or Vercel database URL without comparing both environments.

Before applying a release, inspect the VPS operating system, current application
directory, running service, reverse proxy, database configuration and deployed
commit. Take a database backup and preserve the currently running image or release
for rollback. Build a candidate alongside the running site.

The web service needs `BIOMETRIC_APP_ORIGIN=https://mm.digigraptek.com`,
`BIOMETRIC_WAKE_URL`, `BIOMETRIC_WAKE_TOKEN` and `BIOMETRIC_BACKUP_KEY` in addition
to its existing runtime settings. Preserve existing backup keys when reusing
encrypted templates; rotating the key makes those templates unreadable.

Deploy the HTTP ADMS receiver as a separate persistent service. It can initially
remain on Railway or be moved to the VPS after the current setup is inspected.
The receiver needs the matching wake token, `ADMS_APP_ORIGIN` set to the target
website, private per-reader connection settings and a persistent data directory.
Keep its SQLite databases and adjacent biometric encryption keys together.

Existing encrypted receiver configurations contain their original API URL.
Changing APP_URL alone does not rewrite them. Reissue only the intended reader
connections for the target origin and verify registry acknowledgement before
changing terminal server settings. Do not point a shared receiver at a different
database while it still serves production readers from the old database.

If the receiver moves to the VPS, expose its chosen ADMS port through the firewall
and configure the terminal with that public server address and port. Keep the web
container behind the existing HTTPS proxy. Private wake traffic needs WebSocket
proxy headers and authentication; it must not be replaced with an unauthenticated
public endpoint.

Apply only reviewed additive biometric migrations missing from the site's
database. Never run setup-db, seed scripts, imports or contact resets during this
cutover. Check the reader allocation, fingerprint enrollment, encrypted backup,
explicit manual copy, removal and attendance in/out flow on one approved test
member before moving other readers. Confirm that QR still works and that data
belongs to the correct company. Face camera registration is outside this release.
