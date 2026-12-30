# enacsys.in: separate installation on the existing VPS

Target: AlmaLinux 9, 66.116.244.194. Existing PM2 services and databases remain in place.
Application directory: `/var/www/enacsys`. Proposed loopback web port: `3040`;
recheck availability before starting. PM2 application name: `enacsys`.

## Prepare the application

Use the declared Node 26 runtime already installed on this server. Do not replace
the global Node interpreter used by other websites.

```bash
test -x /opt/node-v26.14.0-linux-x64/bin/node &&
export PATH=/opt/node-v26.14.0-linux-x64/bin:$PATH &&
test ! -e /var/www/enacsys &&
git clone --branch main --single-branch https://github.com/suvankar-srtec/management-system-with-biometric.git /var/www/enacsys &&
cd /var/www/enacsys &&
node --version &&
npm ci --no-audit --no-fund
```

## Fresh database and private configuration

The current application uses the Neon HTTP driver. Use a separate, new Neon
project/database; a child branch cloned from production would contain existing
records. Do not copy `.env.local` from any existing website.

Store only the new database connection string in `/var/www/enacsys/.env.local`
with mode 600. Set `APP_URL=https://enacsys.in` and
`BIOMETRIC_APP_ORIGIN=https://enacsys.in`. Generate separate biometric backup and
wake keys before configuring its dedicated receiver. Existing receiver keys,
serial assignments and database URLs must not be reused automatically.

Before schema setup, verify the selected database has no application tables.
Supply `INITIAL_SUPERADMIN_PASSWORD` privately for the setup process; fresh setup
refuses to seed an account without it. The first login ID is `sp00`. Existing
superadmin passwords are preserved if setup is used on an initialized database.
Never include the password in shell history, screenshots or repository files.

## Release sequence

1. Verify empty database target; initialize schema and the first superadmin.
2. Build with Node 26, while existing sites continue serving traffic.
3. Copy `public` and `.next/static` to the standalone output. Start the app with
   its private environment, `HOSTNAME=127.0.0.1`, `PORT=3040`,
   `NODE_ENV=production` and the deployed `APP_BUILD_SHA`.
4. Check `/`, `/api/app-version`, and unauthenticated `/api/me` locally. Expected
   statuses are 200, 200 and 401 respectively.
5. Inspect existing Nginx virtual hosts. Add a separate host for `enacsys.in`
   and `www.enacsys.in`, keeping forwarded host/protocol headers and disabling
   proxy buffering. Test Nginx before reloading it.
6. Issue HTTPS certificates after both names resolve to the VPS; verify renewal.
   Test login and role access over HTTPS before considering the site ready.
7. Configure a separate biometric receiver and persistent data directory. Assign
   only the intended readers to the new installation; moving an existing reader
   requires an explicit cutover because it currently serves another database.
8. Save the verified PM2 process list for reboot persistence. Configure database
   backups and any reminder scheduler for this installation separately.

Do not reset the VPS, delete existing services, restore old business data into
the fresh database, or repoint existing readers as part of the initial web setup.

## Dedicated receiver preparation

Once the web deployment is verified, run
`node deploy/vps/configure-enacsys-receiver.mjs` on the VPS. It verifies the
running `enacsys` process matches the private database configuration, preserves
the current web build SHA and any valid existing keys, and creates private
backups before updating files. It never reads another website's configuration.
The generated PM2 file contains exactly `enacsys` and `enacsys-adms`; act on each
by `--only` so the web restart and receiver start remain explicit.

The receiver listens on `127.0.0.1:8083`, keeps durable state in
`/var/lib/enacsys-adms`, and starts with an empty registry. Add DNS and a separate
HTTPS/WebSocket reverse proxy for `adms.enacsys.in`. Reader HTTP/ADMS connectivity
must be planned separately for devices without TLS support; configuring the
website wake socket alone does not establish physical reader contact.

## Direct-IP receiver alternative

For readers using the VPS IP and a dedicated port, use
`node deploy/vps/configure-enacsys-biometric.mjs` instead of the subdomain helper
above. Do not run both configurations. The direct-IP helper preserves the
running web release, configures `0.0.0.0:8083` and uses
`wss://enacsys.in/restoration-wake` for private application notifications.
Its separate PM2 receiver file is `/etc/enacsys/receiver.config.js`.
The four authenticated WebSocket paths must proxy to the receiver in the
Enacsys HTTPS virtual host before discovery and notifications can work.
Verify the receiver locally and configure the VPS firewall before changing any
reader's address or port.

## Employee departments and Trainer IDs

Manager, Employee and Trainer creation uses the Employee menu. New Trainer
accounts use `TR` IDs; Manager and Employee accounts retain `MA` and `EM`.
Existing IDs and biometric mappings are preserved when departments change.
Custom departments are scoped to the company and use an Employee or Manager
access template, subject to the company's enabled roles and features.

After pulling this update, run `node scripts/update-department-schema.mjs`
from `/var/www/enacsys` before restarting the application. This applies the
ID functions and enrollment prefix constraint in one transaction; it does not
reset accounts or attendance. Rebuild the web application and restart both
`enacsys` and `enacsys-adms` so the receiver accepts Trainer enrollment IDs.

## Expired member access

Run `node scripts/migrate-biometric-member-access.mjs` before deploying the
member access update, then rebuild the application and restart both Enacsys
processes. The migration preserves accounts, templates and attendance.

Each receiver sync reconciles member validity against the current date in
Asia/Kolkata. Expired, inactive and not-yet-valid members receive the PUSH
inactive-user setting (`USERINFO Pri=1`); eligible renewed members receive
`Pri=0`. Staff privilege settings are unchanged. Commands are durable, scoped
to the allocated reader, retried and acknowledged; a newer policy supersedes
older commands. A successful protocol acknowledgement still requires a
physical verification test on the reader's firmware.

Disconnected devices cannot receive a new restriction. An already delivered
inactive-user setting remains on the reader, but an expiry occurring while
it is offline requires native device validity rules for an offline guarantee.
Do not describe a cloud attendance rejection as proof of physical access denial.

## Fingerprint-only reader fallback

For a fingerprint-only reader that stores expiry settings but continues verifying,
`node scripts/enable-member-expiry-guard.mjs SERIAL --fingerprint-only` opts in
that allocated reader. Other readers stay unchanged. Deploy the current web and
receiver code together. The private backup key must already be configured.

The guard queues removal for ineligible members and restoration after renewal.
Before removal, the worker must export at least one Finger VX10 fingerprint,
store the profile and templates as encrypted cloud data, verify the backup,
renew its scoped lease, remove the terminal user and read back absence.
Failed or unsupported exports leave the enrolled user untouched and expose a
lifecycle error. Staff and privileged reader administrators are excluded.
Renewal rechecks eligibility before restoring and verifying the saved data.

This deliberately removes the enrollment from the reader, while retaining the
cloud member, user ID, attendance and recoverable credentials. It is not a
general face/palm backup facility. The device must be online to apply removal
or restoration; expiry during an outage cannot be enforced by a cloud command.
After enabling, run `diagnose-member-device-access.mjs MEMBER_ID` and confirm
the remove job completed with a positive backup fingerprint count. Finally,
use `/inspect-user` and a physical scan to verify the enrollment is absent.

## Admin password reveal

Run `node scripts/configure-admin-password-vault.mjs` from `/var/www/enacsys`
after pulling this version. It creates the encrypted-copy table and adds a
dedicated random `ADMIN_PASSWORD_VAULT_KEY` to the private `.env.local`, preserving
any existing key. Restart the web process with its ecosystem configuration and
`--update-env` after building and copying standalone assets. Keep this key in
private backups together with the database; losing it makes saved copies unreadable.

Only the main superadmin (`sp00`) can request a reveal from the admin card's eye
icon. Existing hash-only passwords cannot be recovered: reset them once through
the card's pencil control to save an encrypted reveal copy. Login continues to
use salted password hashes. A password change outside this control invalidates
the saved copy. Reveals are audited without password values and automatically
hidden after 20 seconds or when the page loses focus. Staff/member password
controls do not offer reveal.
