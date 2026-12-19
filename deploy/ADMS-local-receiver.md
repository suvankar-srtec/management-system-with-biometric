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

Only ATTLOG uploads are accepted. Other tables, including enrollment/templates,
are rejected. No device commands, deletions or clock changes are issued. Device
times are kept verbatim until timezone and check-in/out rules are configured.

## Connect cloud attendance

Superadmin can also configure a device from **Add Admin → Biometric Device**
or **Edit Admin → Biometric Device**, beside Roles & Features. New company,
subscription, branch and device records are saved atomically. After saving a
new device, download its private receiver connection file from the confirmation
dialog. Existing devices can be renamed or enabled/disabled from Edit Admin;
serial and branch assignments remain fixed. User ID mappings and credential
replacement remain on the full Biometric Setup page.

1. Run `node scripts/migrate-biometric.mjs` against the same DATABASE_URL used
   by the deployed app. New installations include this in db:setup.
2. Sign in as an organization admin or superadmin and open `/biometric` (also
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
