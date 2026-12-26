# Installing the project as local Windows software

This is a deployment plan, not an installer that has already been created. The cloud application and production database have not been moved or reset.

## What runs on the installation computer

1. The Next.js application, built with its existing standalone output, running as a Windows service and listening on localhost or a chosen private LAN address.
2. A local PostgreSQL server, with the application schema and company/account data imported after a verified backup.
3. The ADMS receiver as another service. Readers point their ADMS server address and port at this computer's static LAN address. The existing SQLite store is a receiver retry queue; it is not a replacement for the application's PostgreSQL database.
4. A browser or desktop shell that opens the locally running application. An Electron/Tauri shell is optional; the services and database must still be installed and maintained.

## Code changes required

- Replace the cloud-only database transport in `lib/db.js`. It currently calls the Neon HTTP API; changing `DATABASE_URL` to `localhost` alone will not work. Supply a local PostgreSQL adapter that preserves the tagged-query and `sql.transaction([...])` interfaces used throughout the project, parameter binding, atomic transactions, and returned rows.
- Support local file storage for photos, videos, receipts and other uploads. Keep tenant authorization on media routes and back up the files together with the database. Cloud Blob URLs do not become offline files automatically.
- Provide local service-to-service configuration for the receiver. Existing cloud connection validation deliberately requires HTTPS; use a trusted local HTTPS endpoint/certificate or implement a carefully scoped loopback-only local mode. Do not remove HTTPS checks globally.
- Bundle required fonts and assets. External fonts, cloud storage, password-reset email and third-party services will otherwise still need Internet access.
- Configure session cookies, origins and a local certificate consistently. Store database credentials, receiver credentials and the biometric-backup key in a protected service configuration rather than the browser or installer source.

## Installer and operations

- Package the application, compatible Node runtime, PostgreSQL setup and service definitions in a Windows installer.
- Let installation set the data folder, local administrator, LAN address and ADMS port. Restrict firewall rules to the intended local network.
- Start services automatically after reboot, with health checks and service recovery.
- Provide scheduled database/file backups and a tested restore procedure. Preserve the biometric-backup encryption key; database copies alone cannot decrypt templates without it.
- Apply versioned database migrations before starting an updated application. Keep a rollback backup and avoid two processes migrating the same database simultaneously.
- Test a clean installation, reboot, offline login, enroll/attendance/copy/delete, expiry, update, backup and restore before distributing the installer.

## Operational limits

The installation computer must stay on for the local website, database and receiver to work. Readers may continue autonomous authentication when that computer is off. Immediate offline denial of expired users therefore requires supported device-side validity/access schedules or a controller that authorizes every entry. Rejecting an attendance upload after a local relay has opened does not close that gap.

Choose one authoritative database for an installation. Running unrelated cloud and local copies will not synchronize automatically. Any later hybrid mode needs an explicit conflict and reconciliation design.
