# Enacsys PostgreSQL migration

This is a staged migration of `/var/www/enacsys`, preserving accounts, password
hashes, members, attendance, device allocations and encrypted biometric backups.
Do not initialize a fresh schema or overwrite the existing PostgreSQL databases.

## Prepared application support

The default `DATABASE_DRIVER=neon` keeps existing installations on Neon.
After a verified restore, `DATABASE_DRIVER=postgres` selects a native PostgreSQL
connection pool using `DATABASE_URL`. The web process shares a pool of at most
five connections. Tagged queries remain parameterized; transactions and audit
actor settings use one checked-out connection with rollback on failure.
Maintenance entry points use the same driver selection.

The ADMS receiver retains its local SQLite queue and calls the website APIs.
It does not require direct access to PostgreSQL. Do not expose port 5432 for the
biometric terminals or the public internet.

## Inspect before provisioning

Collect available memory and disk, the existing PostgreSQL server version and
databases, and `node scripts/inspect-enacsys-database.mjs` output. That script
reads `.env.local` explicitly and prints only the source version, size and counts
of users, members and readers. It does not change configuration or records.

If the source is quota suspended, exporting is also blocked. Restore access or
wait for the quota reset before exporting; switching to an empty database would
lose access to the existing application data.

## Provision and rehearse

Choose a destination PostgreSQL major version at least as new as the source.
An existing older server must remain intact for its other applications; install
a separate compatible instance/port if necessary. Create a dedicated Enacsys
database from `template0` and a dedicated non-superuser owner, with SCRAM password
authentication and loopback-only access. Keep credentials in private files and
out of terminal output, command arguments and shell history.

Use compatible `pg_dump`/`pg_restore` binaries. Export the source application's
`public` schema in custom format using a direct source connection, without
source ownership or grants. Inspect required extensions and schema dependencies
before restoring. Restore only into the new empty destination, with error-stop
and a single transaction. Never use `--clean` against an existing database.
Compare tables, exact row counts, sequences, constraints and required functions.
Test native-driver login, audit writes, member CRUD, attendance and device jobs
against the rehearsal database before the production switch.

On the prepared PostgreSQL 18 instance at local port 5433, run
`node scripts/rehearse-enacsys-postgres.mjs` as root from `/var/www/enacsys`.
It refuses an existing target credential file or `enacsys_app` role. It exports
the Neon `public` schema using a shared read-only snapshot, creates a new
timestamped rehearsal database, imports atomically and compares every table's
row count with that snapshot. Non-default source extensions require review
before provisioning. Source passwords stay in child process environments, not
command arguments. Target credentials and dumps have private filesystem modes.
The active `.env.local`, PM2 processes and source data are unchanged.

The command reports `websiteSwitched: false` on success. Its credential file
`/etc/enacsys/postgres-target.env`, dump files and any `.private-error.log` files
must not be pasted into chat. If a phase fails, preserve its artifacts and
investigate before retrying; the script never deletes an existing destination.

## Final cutover

`scripts/cutover-enacsys-postgres.mjs` implements the final copy and private
environment switch. Build the updated web application and copy standalone
assets first. Stop only the `enacsys` web process and keep `enacsys-adms` online;
its receiver stores punches locally before attempting HTTP synchronization and
marks them synced only after the website confirms them. Confirm no other site
or manual process writes to the dedicated source database during cutover.

The script requires the prepared private target, a stopped web process and an
online receiver. It refuses active biometric lifecycle leases, takes a fresh
snapshot/export and restores into a new timestamped `enacsys_live_...` database.
It checks every table count and the exact user/member login hashes, then tests
the native driver, application audit trigger and transaction rollback using a
temporary name change that is rolled back. Only then does it atomically replace
the database URL and driver in `.env.local`, preserving other settings and
backing up the original environment privately.

On failure, restart the existing web ecosystem configuration and investigate;
do not delete the new database or migration artifacts automatically. On success,
recreate only the web PM2 process from its ecosystem configuration, inspect the
active database, verify HTTPS and receiver readiness and save PM2. Finally test
an actual login and physical reader scan. Off-server scheduled backups still
need a destination and a tested restore procedure.

1. Schedule a brief maintenance period and prevent web/background database
   writes, including receiver synchronization and any other clients of the
   source database. Leave a verified durable device queue collecting punches;
   confirm its retention and available disk before pausing synchronization.
2. Create a fresh final export after writes are stopped. Restore into a fresh
   dedicated destination and repeat integrity/count checks.
3. Privately back up `.env.local` and preserve `BIOMETRIC_BACKUP_KEY`, device
   tokens and all other application settings. Change only the database URL and
   driver to the verified local destination. Never regenerate biometric keys.
4. Build/copy standalone assets and recreate only the Enacsys web PM2 process
   from its ecosystem configuration, so its environment contains the intended
   settings. Confirm public HTTPS, authentication and a controlled write before
   allowing clients and receiver synchronization to resume.
5. Verify queue replay, attendance and biometric restriction/restoration jobs.
   Keep the source intact and read-only during the observation period.

Before local production writes resume, rollback can restore the old environment
and web process. After new writes are accepted locally, reconcile them before
any rollback to avoid data loss or split databases.

## Backups and operation

Configure scheduled encrypted off-server database backups and a separately
protected copy of the biometric encryption key. Test restoring both into an
isolated database. Local dumps on the same VPS alone do not protect against VPS
loss. Monitor free disk, WAL growth, backup age and connection counts; apply
PostgreSQL security updates. Choose retention and recovery targets before
declaring the migration complete.
