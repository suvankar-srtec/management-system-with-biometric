# Cloud ADMS receiver

## A fresh installation without assigned readers

For an isolated new installation, set `ADMS_ALLOW_EMPTY_REGISTRY=true`,
`ADMS_CLOUD_CONFIGS=[]`, an explicit HTTPS `ADMS_APP_ORIGIN`, and a private
64-character hexadecimal `BIOMETRIC_WAKE_TOKEN` shared only with that website.
This opt-in mode starts without a dummy serial and reports `cloud-registry`
from `/readyz` until assigned readers are installed through the authenticated
registry. Unknown readers can be discovered but receive no enrollment or user
commands and no attendance acknowledgement until they are assigned.

Set `ADMS_BIND_HOST=127.0.0.1` when using a VPS reverse proxy. The existing default
binding remains `0.0.0.0` for container deployments. PM2's ESM container entry
path is recognized as well as direct `node start.mjs` execution.

This standalone Node.js service runs on a remote cloud container. The user's PC
is not part of the data path. It reuses the existing serial-specific receiver,
SQLite retry store, private HTTPS cloud sync and server-side attendance mapping.
It does not require the Next.js website to move away from Vercel.

## Newer-reader upload compatibility

`BIODATA` notifications are retained in an encrypted SQLite inbox before an
`OK: count` acknowledgement is returned. Unsupported-upload retries can prevent
some readers from reaching their command poll. These notifications do not verify
enrollment, grant entry or imply that face-template copying is implemented.

The inbox uses a serial-bound AES-GCM envelope and a random key in the adjacent
`.biometric-key` file, created with owner-only permissions on the persistent
receiver volume. Preserve that key and database together when backing up or
moving the receiver. Missing/corrupt keys fail closed rather than overwriting
saved data. Duplicate uploads are verified and deduplicated. Each reader is
limited to 64 MiB of pending upload payloads; a full inbox refuses new uploads
instead of silently deleting or acknowledging unsaved templates.

Authenticated `/receiver-status` WebSocket diagnostics report contact time,
actual command-poll time, queue/worker status and inbox counts. They do not
return connection keys, identities, raw uploads or templates.

## Automatic cloud device registration

Run `node scripts/migrate-biometric-registry.mjs` before deploying this version.
New assignments and key rotations save the private receiver connection encrypted
in the database in the same write as the assignment. Both services require the
existing shared `BIOMETRIC_WAKE_TOKEN`; Vercel also needs `BIOMETRIC_BACKUP_KEY`.
The receiver retrieves active connections over authenticated HTTPS, installs them
on its private persistent volume, then acknowledges the current assignment and
key. The website notifies it after saving; a 30-second retry covers missed wakes.
Adding a reader requires no manual connection-file upload or receiver redeploy.
Existing connections must be securely seeded before enabling the registry; a
missing encrypted connection stops reconciliation without dropping working readers.

Device info distinguishes **Configuring cloud**, **Waiting for device** and
**Connected**. Connected requires recent actual ADMS contact, not just a cloud
heartbeat. The terminal still needs Internet access and the cloud ADMS server
address and port configured. Registration cannot repair incorrect terminal network
settings. Released assignments are removed from the receiver; their durable queue
history remains isolated from subsequent company assignments.

By default the test accepts attendance and device polling only. It sends no enrollment,
name-change, unlock, fingerprint-deletion or restoration commands. The Windows
SDK cannot run in this Linux container and cannot reach a terminal's LAN address.
Do not describe this test as a completed migration of those features.

Registry-managed readers also process remotely approved fingerprint enrollment.
Creating an enrollment ticket sends a private wake notification immediately; the
receiver fetches the queue without waiting for the attendance sync interval, then
obtains a fresh API approval before dispatching `ENROLL_FP` on the next device
poll. A device success acknowledgement is required before verification turns
green. Cancelled, expired, disabled or mismatched requests cannot be dispatched.
Attendance-only readers and controlled restoration tests keep enrollment disabled.
Name changes remain filtered for attendance-only readers. Registry-managed
readers receive approved display-name updates and report device acknowledgements.

An explicitly authorized, short-lived `ADMS_RESTORE_TEST` secret can enable one
controlled `query` or `restore` operation for a selected serial and User ID. The
test requires an expiry within 15 minutes. Restoration validates the saved
template, refuses conflicting fingerprints or privileged device users, waits for
device acknowledgements, and queries the template back for an exact comparison.
Only phase/result metadata is logged; templates stay in memory. Remove this
secret after testing. This opt-in test does not process the production lifecycle
queue and does not itself mark the website's queued jobs complete.

## Automatic returning-user restoration

After running `node scripts/migrate-biometric-restoration.mjs` and deploying the
updated Vercel API, set `ADMS_MANAGED_SERIALS` in Railway to a JSON array of the
configured terminal serials whose ADMS restoration has been verified. For these
terminals the cloud worker claims normal `restore` jobs from `/api/biometric-vault`,
uses the encrypted backup returned over private HTTPS, restores the same User ID,
and confirms the exact fingerprint read-back before completing the job. It renews
the job lease while the terminal responds. Loss of eligibility or lease cancels
pending transport operations rather than recording success. The Windows SDK is
not used. Only current eligible accounts can be restored; expired members must
complete renewal payment first. Older queued state changes are superseded only
when a newer valid restoration is the latest requested state for that same user.

This mode also processes deletion jobs for archived members and staff. The worker
exports the terminal user, confirms an encrypted database backup, renews its lease,
deletes the terminal user, and queries the device to confirm absence before marking
the job complete. Failed or offline operations remain queued for retry. Earlier
unclaimed backup jobs do not block removal; deletion captures a fresh backup.
It does not enable expiry-based gate blocking, new fingerprint enrollment, or
standalone backup collection. A user without a saved fingerprint needs enrollment.

## Manual copies between assigned devices

The admin's **Device info → Manual sync** action selects source users and a
destination by name and serial. It never automatically copies users to every
assigned reader. Both devices must be enabled and assigned to the same company
and branch; the account must remain eligible. Superadmin alone assigns devices.

Run `node scripts/migrate-biometric-manual-sync.mjs` before deploying this mode.
Only explicitly requested copy jobs enable a cloud source backup. The worker
reads and confirms the source's encrypted backup, then the API atomically creates
the destination mapping, separately encrypted backup and restore job. It copies
the same User ID, name and fingerprints, without copying card or password access.
The source stays intact. Destination completion requires the existing exact
fingerprint read-back. Different existing fingerprints/identities are refused.
Copied mappings do not participate in automatic returning-user restoration:
after deletion and reactivation only the original reader is restored; copying
back to another reader requires another explicit manual request. Deletion still
removes the user from every mapped reader. Pending copies are cancelled if the
account is archived, so they cannot delay device cleanup.
Normal initial backup jobs remain outside cloud processing unless selected for
a manual copy. The authenticated registry installs each assigned reader's private
connection and enables its cloud worker; disabled readers cannot be destinations.

For deletion, the transport issues a single-use receipt for its freshly queried
snapshot. The worker can reuse that read for at most five seconds while saving
the backup and renewing its lease. An expired receipt, cancellation, another
operation, mismatched digest or unsolicited device update forces a fresh read.
Deletion acknowledgements need no query-settling delay; the subsequent absence
query still waits for responses and must succeed before completion.

### Immediate queue notification

Set the same dedicated `BIOMETRIC_WAKE_TOKEN` in Vercel and Railway, and set the
server-only Vercel `BIOMETRIC_WAKE_URL` to the receiver's TLS WebSocket URL ending
in `/restoration-wake`. Successful member deletion, returning-member selection and renewal notify
the receiver after the database transaction has committed. Messages contain only
`{"type":"wake"}`; no identity, attendance, fingerprint or database credentials
are sent through this channel. The key authorizes a queue check and contact-only
device discovery. The separate `/device-discovery` socket returns serial numbers
and recent contact times, without credentials, user records or fingerprints.
The website exposes this list only to superadmin and filters assigned serials
out of new-company device selection. No computer receiver is required. Normal
device authentication and membership eligibility remain enforced by the API.

Notifications time out quickly and fail back to periodic checks. Signals received
while a restoration is running are coalesced into a follow-up check, avoiding
parallel device operations. Device communication remains ADMS HTTP polling.

## Railway deployment

1. Use an available free/trial workspace. Do not upgrade the plan or attach a
   payment method as part of this test. Check the workspace's trial/network limits.
2. Deploy this repository with Dockerfile `deploy/cloud-adms/Dockerfile`, from the
   repository root. This image uses Node's built-in modules; no npm build is needed.
3. Mount a persistent volume at `/var/lib/adms`. This is required: the receiver
   acknowledges attendance after the SQLite transaction commits. An ephemeral
   filesystem could lose acknowledged but not yet cloud-synced records.
4. Set private `ADMS_CLOUD_CONFIGS` to a JSON array of the selected devices' private
   connection-file objects. Keep the value in Railway's variables, never in Git,
   logs, browser code or a public deployment template. No database password or
   biometric-backup encryption key is needed in this service.
5. Keep `PORT=8081`, `ADMS_DATA_DIR=/var/lib/adms`. Use `/readyz` as the health check.
6. Create a **TCP proxy** to internal port 8081. Do not use a browser HTTPS domain
   for an HTTP-only device. Railway supplies the actual public hostname and port;
   these are not necessarily port 8081. Verify that a plain HTTP GET on that
   hostname/port reaches `/readyz` without a redirect before changing the device.

Each object in `ADMS_CLOUD_CONFIGS` has `serial`, the HTTPS `url` ending in
`/api/biometric-sync`, and the private device `token`. SDK settings are explicitly
disabled. By default only the existing srtecbiometric.vercel.app origin is allowed.

## Physical acceptance test

Record the previous device server address/port first. Enter the verified cloud
proxy hostname and assigned public port on one terminal. Use ADMS mode and enable
domain names. Make one attendance scan under an existing linked User ID, confirm
it reaches the correct company and branch, then repeat with the local PC off.
Check durable receipt and duplicate suppression. Do not send a gate-open pulse
or change existing users/fingerprint templates for this connectivity test.

The device-to-cloud HTTP leg is unencrypted legacy ADMS and identifies terminals
by configured serial. A controlled trial is not a production security deployment.
Before production use, verify device authentication, transport protection, expiry
enforcement, enrollment, template retention/deletion and relay behavior separately.
Never expose TCP 4370 on the local router to make this test work.

## Device release and reallocation

Run `node scripts/migrate-device-allocation.mjs` before deploying device release.
The red Delete action releases the assignment, disables cloud access and cancels
its pending lifecycle/enrollment work. It retains historical rows and encrypted
backups under the old assignment ID. A signed release notification cancels queued
receiver operations only when its allocation hash matches the current private
connection, so a delayed notification cannot cancel a newer assignment.

Superadmin's Device info lists released serials under Available for allocation,
even while offline. Only superadmin can reallocate them. The operator must reset
the physical reader's old users, fingerprints and attendance logs and confirm
this before reallocation. Reallocation creates a new assignment ID and private
connection key. The old company's connection cannot authenticate as that new
assignment. Local receiver queues are separated by connection key; existing
queues are preserved for unchanged allocations and never replayed into a new one.
Delete does not itself factory-reset the reader or erase attendance history.

Trial services can stop when their credit or time allowance ends. Before stopping
the service or removing its volume, verify all acknowledged events reached the
cloud database and return the terminal to a working receiver if needed.

## Faster company updates and copies

The authenticated company-sync endpoint supplies only a company-scoped opaque revision and a fresh public profile. Visible clients check every five seconds and refresh subscribed workspace, attendance and payment views only after a change. Existing API authorization still scopes each account and branch. Biometric attendance uploads immediately after durable local storage instead of waiting for the periodic batch.

Cloud copies batch profile and fingerprint queries in one device poll. Write acknowledgements do not need a query-settling pause; query responses retain their settling window. Each restoration still requires exact read-back. Successful cloud workers immediately claim the next queued job and stop draining on an empty queue or failure. Offline readers and device ADMS polling can still delay completion.

