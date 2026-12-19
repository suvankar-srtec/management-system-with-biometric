# Local ADMS receiver

Requires Node 26. This HTTP receiver runs independently of the Next.js app.
It stores attendance in ignored data/biometric/attendance.sqlite using SQLite
FULL synchronous commits. Duplicate uploads do not create duplicate rows.
Keep and back up this directory. It contains personal attendance information.

Start from the project directory in PowerShell:

```powershell
$env:ADMS_DEVICE_SERIAL = 'YOUR_DEVICE_SERIAL'
npm.cmd run biometric:receiver
```

Defaults: bind 0.0.0.0, port 8081. Override with ADMS_HOST, ADMS_PORT and
ADMS_DATABASE_PATH. Do not expose this development listener publicly or forward
router ports. The serial allowlist filters devices but is not authentication.
Limit any Windows firewall rule to the device IP and local network.

For this workstation, set the terminal's Cloud Server settings to:

- ADMS mode
- Enable Domain Name: Off
- Server Address: 192.168.0.27
- Server Port: 8081
- Proxy: Off

Leave the terminal's Ethernet IP 192.168.0.190 and TCP port 4370 unchanged.
If the server port is hidden, turn Domain Name off and look again. Reserve the
computer IP on the router so this address does not change.

Check http://127.0.0.1:8081/health locally. lastContact indicates device contact;
punches counts locally stored events. cloudSync shows configuration, pending
records, last successful synchronization and the last error. The workstation
must stay on.

Only ATTLOG uploads are stored. OPERLOG notifications are acknowledged and
discarded so enrollment notifications do not block attendance uploads. No
fingerprint templates are retained. Device times are kept verbatim locally.

After a verified account is saved, its linked terminal User ID receives a
name-only `DATA UPDATE USERINFO` command. Password, privilege, card, fingerprint,
group and access-time fields are omitted. Device display names are limited to
24 UTF-8 bytes. The queue survives receiver restarts, retries unacknowledged
commands up to five times, and reports actual device return codes to the cloud.
Superadmin sees Name sync pending, Name synced, or Name sync failed on the
mapping list. A successful HTTP delivery alone does not mean the device applied
the name. Existing linked accounts are queued once during migration as well.

## Connect cloud attendance

Superadmin can also configure a device from **Add Admin → Biometric Device**
or **Edit Admin → Biometric Device**, beside Roles & Features. New company,
subscription, branch and device records are saved atomically. After saving a
new device, download its private receiver connection file from the confirmation
dialog. Existing devices can be renamed or enabled/disabled from Edit Admin;
serial and branch assignments remain fixed. User ID mappings and credential
replacement remain on the full Biometric Setup page.

Only superadmin can open device configuration or obtain receiver credentials.
Company admins, managers, employees and members do not see the setup link.

## Fingerprints during account creation

When a company admin or authorized manager creates a member, manager, supervisor
or trainer in a branch with an enabled assigned device, the form includes a
fingerprint-enrollment section. No device connection settings are exposed there.

1. Enroll the person's fingerprint on the terminal under a unique device User ID.
2. Enter that User ID in the form and click **Wait for fingerprint scan**.
3. Ask the person to scan their enrolled finger. The receiver must be running
   and connected to the cloud; a card/password scan does not verify a fingerprint.
4. Once verified, save the account. Its device mapping is created in the same
   transaction as the account. A failed verification cannot leave a partial account.

Verification is actor-, branch- and account-type-specific, expires after 20
minutes, and cannot be reused. IDs already linked to another account are rejected.
Branches without an enabled assigned device keep the ordinary creation workflow.
Remote terminal enrollment prompts are not enabled: firmware support has not been
confirmed for this X2008. Capture is performed on the terminal, and no fingerprint
templates are transferred to the application.

1. Run `node scripts/migrate-biometric.mjs` against the same DATABASE_URL used
   by the deployed app. New installations include this in db:setup.
2. Sign in as superadmin and open `/biometric` (also
   linked from the account menu). Create the organization/branch and accounts
   from the dashboard first if none exist.
3. Register the device using its exact serial, organization and branch.
4. Download its private connection file and save it at
   `data/biometric/cloud-config.json` on the receiver computer. This ignored
   file contains a bearer credential; never share or commit it. Replace the
   connection file from the setup page to revoke a lost credential.
5. The receiver loads it within 15 seconds, sends up to 100 pending events per
   batch over HTTPS and retries without discarding local records on failure.
6. On `/biometric`, map device User IDs to the existing member/staff accounts.
   Pending unmapped events are retained in the cloud. Mapping reprocesses up to
   1000 pending events; use Process pending events for additional batches.

Mappings and device ownership cannot be silently reassigned. Register a new
device configuration only with an explicit migration plan if ownership changes.
One device supports all company user types: the company admin, managers,
supervisors, trainers, other employee designations and members. Give every
person a unique User ID on the terminal and map it to their existing account.
There is no separate device per role.

Only active, non-archived members with valid membership on the terminal's date
are marked Present. Employees must still belong to the device's assigned
organization and branch. The owning company admin can be explicitly linked to
the device's branch; if that admin has a branch assignment, it must match.
Other companies' admins and the platform superadmin are not company attendance
targets. The attendance report identifies the company admin and trainer roles.
The initial timezone is Asia/Kolkata. Future timestamps are held pending.
The earliest/latest scans at least 60 seconds apart populate the existing timing
report; those scans do not prove door entry or exit. QR attendance remains valid.

Moving this receiver and its private config/database to a VPS removes the need
for the workstation to stay on. A production HTTP device connection needs network
access controls appropriate to the site; device serial matching alone is not
cryptographic device authentication. Do not expose this local test listener by
opening router ports. Fingerprint images/templates are never uploaded.

## Remote enrollment capability test

On 2026-12-19 the connected eSSL X2008 displayed its enrollment screen after a
one-shot ENROLL_FP request for fresh test ID 900731, finger slot 1, retry 1,
and OVERWRITE=2 (the legacy protocol's no-overwrite setting). The operator
pressed ESC without scanning; the device returned CMD=ENROLL_FP and Return=6.
This confirms remote enrollment can be opened; it does not yet prove a complete
new-fingerprint enrollment and account-creation workflow.

The diagnostic is off by default. A local operator can opt in using
ADMS_ENROLLMENT_PROBE_FILE, pointing to a short-lived JSON request containing
serial, six-digit test pin starting with 9, command id from 1900000000 through
1999999999, action (query or enroll), expiresAt (epoch milliseconds), and
state (queued). Requests are sent once and never automatically retried. Only
command results and user-record existence are retained, without passwords or
fingerprint templates. Remove the request and restart without that environment
variable after testing. Other firmware may use different overwrite flags.

## Automatic enrollment during account creation

The member and employee forms now use remote enrollment for devices explicitly
marked remote_enrollment_enabled after a successful hardware capability test.
The company admin selects the branch; a sole assigned device is selected
without another click. Member enrollment begins on Additional Info, while staff
enrollment begins once the branch is selected. The server reserves the website account ID (ME for members, MA for managers,
and EM for other employees) and enrolls that exact ID on the terminal. The saved
account must use that reserved ID. IDs are never recycled, including abandoned
forms. Older numeric enrollment jobs remain supported while in progress.

The receiver receives only typed enrollment jobs, then obtains fresh cloud
authorization immediately before sending each ENROLL_FP command. Closing the
form revokes that ticket. Jobs expire after two minutes and are sent once;
receiver restart does not repeat an enrollment prompt. The device's Return=0
confirms completed enrollment and turns the form green. Cancellation, duplicate
fingerprint and quality errors remain unverified and show a retry message.
Fingerprints remain on the terminal; the receiver discards template uploads.

Saving the account consumes the verified ticket, creates the scoped PIN mapping
and queues the name update in the same transaction. Enrollment does not itself
mark attendance. Normal attendance scans after saving use the new mapping.
Cancelling a form never deletes device fingerprints; an enrollment completed
before cancellation can leave an unlinked terminal user for operator review.

Existing devices default to remote enrollment disabled. Only enable it after
checking their remote enrollment behavior and no-overwrite flag semantics.

The device also confirmed storage of the complete website-style test ID
ME-TEST-99 on 2026-12-19. Its temporary name-only record was removed after
verification. Diagnostic create/remove operations require testOnly=true and
are limited to ME-TEST-xx, with no fingerprint enrollment involved.
