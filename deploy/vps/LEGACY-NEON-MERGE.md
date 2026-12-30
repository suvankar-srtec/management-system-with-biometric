# Merge the old Neon data into Enacsys

Approved scope: all old organizations, members, attendance and related records,
merged with the current Enacsys data. Current accounts and records must remain.
Do not restore an old dump directly into the live Enacsys database.

The old Neon project may be quota suspended. Wait until its billing-period
allowance resets or restore access using its billing controls before exporting.
An empty replacement database cannot recover its records.

Privately store the OLD source connection string as `SOURCE_DATABASE_URL` in
`/etc/enacsys/legacy-neon.env` with mode 600. Never replace the active `.env.local`
connection string. Run `node scripts/stage-legacy-neon.mjs` as root from
`/var/www/enacsys`. It uses a consistent read-only source snapshot, exports the
public schema to a private custom-format archive, restores to a NEW timestamped
staging database and checks every table count. The live database and PM2 processes
are not modified. A blocked source fails before creating a staging database.

After successful staging, inspect source/destination schemas, companies, public
IDs, foreign keys and conflicting records before planning a transactional merge.
Keep the current main-superadmin login and current records. Remap internal IDs
and preserve business relationships rather than bulk-inserting conflicting keys.
Old sessions, OTP challenges, receiver tokens and queued hardware operations need
explicit handling; they must not start running merely because data was imported.
Encrypted biometric backups require the original encryption key and controlled
re-encryption for the destination key. Do not rotate the current Enacsys key or
replace its active device assignments automatically.

Before the actual merge, take a fresh live Enacsys backup. First rehearse the
merge against an isolated copy, verify ownership boundaries and totals, then
apply it during a brief write pause and verify login/report/attendance behavior.
Neither staging success nor a matching row count means the merge has completed.
