# Form - Next.js + Neon PostgreSQL

## Biometric attendance

The `/biometric` setup page (superadmin account menu) registers
ADMS receivers, links terminal User IDs to existing members or staff, and shows
cloud event status. Run `node scripts/migrate-biometric.mjs` on an existing
database before deploying. See [local receiver setup](deploy/ADMS-local-receiver.md)
for device settings, private receiver configuration, retries and VPS migration.
Biometric punches supplement QR attendance; fingerprint templates stay on the device.
Saving a verified account automatically queues its name for the linked device
User ID. Device acknowledgements determine the name-sync status.
One registered device can serve the company admin and all member/employee types
in its assigned branch. Each person needs a separate terminal User ID mapping;
staff from other branches and accounts from other companies remain excluded.

Requires Node.js 26, matching package.json. Accounts, members, sessions and login rate limits use PostgreSQL. The old SQLite backup in `data/` is preserved locally and is not used by the app.

## Deployment files

For VPS hosting at mm.digigraptek.com, see [deploy/vps/README.md](deploy/vps/README.md). It preserves the current database and includes standalone server, reverse-proxy, environment and reminder-timer configuration.

Deploy `app/`, `lib/`, `scripts/`, `package.json`, and `package-lock.json`. Install with `npm ci` and build with `npm run build`. Configure `DATABASE_URL` and optional WhatsApp settings in your hosting provider's environment settings.

`.vercelignore` and `.dockerignore` exclude installed dependencies, local build output, caches, browser test profiles, tests and database backups from the upload/build context. `.gitignore` also prevents generated files and temporary browser profiles from being committed. Keep local `.env.local` private. The deployment host installs dependencies and generates its own build. Source tests remain available locally.

## Setup

1. In Neon, open Connect > Node.js > .env. Enable connection pooling and copy the full connection string with its password.
2. Paste the URL into the ignored .env.local file as DATABASE_URL="your-full-neon-url". Keep sslmode=require in the URL. Never use a NEXT_PUBLIC_ prefix for database credentials.
3. Run npm.cmd install, then npm.cmd run db:setup, then npm.cmd run dev.
4. Open http://localhost:3000. Initial main superadmin user ID: sp00; password: sp00. Existing accounts keep their passwords.

Setup is repeatable and preserves existing accounts. Until the connection and schema are ready, the login page shows a database configuration error.

## Existing records

After db:setup, optionally run npm.cmd run db:import-sqlite before creating records in Neon. Requires Node.js with built-in SQLite support (installed Node.js 26 works). Stop other app instances during import. The target must have no admins or members. Import preserves internal account/member keys, password hashes and ownership, and generates the current public ID format in one transaction; it does not delete the SQLite source.

## Commands

The web sign-in screen supports mobile number, email address, and User ID with
the account's existing password. Email matching ignores case and surrounding
spaces. When a contact belongs to multiple accounts, enter the exact User ID
to select the account. Email sign-in retains the existing role, subscription,
membership and password setup checks. Email password recovery uses Resend.

- npm.cmd run dev: development server.
- npm.cmd run build: production build.
- npm.cmd start: run the production build.
- npm.cmd test: password and token tests.

Superadmin creates admins with any nonempty password, without password length rules. Login uses the displayed user ID plus password. Admins add members with database-generated IDs and see only their own members. Members are records, not login accounts. Login and creation password fields have eye buttons.

Passwords use salted scrypt. Session token hashes persist in PostgreSQL, expire after eight hours and survive server restarts. Production cookies require HTTPS. On a production host, configure DATABASE_URL as a server-only variable and initialize its database before use. Replace the initial password before public deployment; password management UI is not included.

## WhatsApp and table actions

Phone fields use a country dropdown with flags, defaulting to India (+91). Staff credential sharing opens a prefilled WhatsApp message. Member Send Whatsapp generates a gate-pass PNG and submits it through WhatsApp Business Cloud API. The preview includes gym logo/initial, member photo/initial, member ID, name, plan, validity, QR and renewal notice. Gate passes can also be downloaded. Passwords for newly created staff remain only in page memory; after refresh the assigned password is verified before sharing. Admins manage their own gym records; superadmins manage across gyms.

Add Supervisor requires selecting Gym / Branch. Gym admins can select only their own gym; sp00 can select any existing gym owner. The assignment is shown in the supervisor directory. QR attendance checks the stored supervisor assignment against the member's gym on the server; a QR from another gym is rejected even if client-supplied gym fields are altered. This is gym/branch assignment, not GPS tracking.

### WhatsApp Business setup

Set these server-only variables in `.env.local`, then restart the server:

```dotenv
WHATSAPP_ACCESS_TOKEN=your-system-user-access-token
WHATSAPP_PHONE_NUMBER_ID=your-business-phone-number-id
WHATSAPP_GATE_PASS_TEMPLATE=gym_gate_pass
WHATSAPP_TEMPLATE_LANGUAGE=en
WHATSAPP_API_VERSION=v25.0
```

In Meta WhatsApp Manager, create and approve the `gym_gate_pass` template in English (`en`) with an **IMAGE header**. The uploaded header is the generated gate-pass image, including the gym logo and QR. The body has seven positional text parameters in this order: member name, gym name, member ID, plan, valid-from date, valid-to date, renewal message. Suggested body:

```text
Hello {{1}}, your {{2}} gate pass is attached.
Member ID: {{3}}
Plan: {{4}}
Valid from: {{5}}
Valid to: {{6}}
Show this QR code to your supervisor for attendance.
{{7}}
```

If Meta approves a different template name or English locale, set those exact values in the environment variables. Credentials are never sent to the browser. Without credentials the gate pass remains previewable/downloadable and the app explicitly reports that delivery is not configured. A successful send means Meta accepted the message; receipt/delivery is subject to Meta and the recipient's account. The app stores the Meta message ID and does not automatically repeat an ambiguous send. Separate, explicit Send Whatsapp clicks are new send requests.

Official reference: [Meta WhatsApp Business Platform: template media messages](https://www.postman.com/meta/whatsapp-business-platform/request/2qbotrb/send-message-template-media).

## Supervisor QR scanner

Supervisor login opens Dashboard with Total Members, Joined This Month and today's checked-in members. The live camera is available only on the separate Scan QR page; Dashboard does not request camera access. Dashboard, Scan QR and Attendance Sheet are available in the sidebar on desktop and bottom navigation on mobile. Scan QR shows today's Present and Absent counts. Counts update after a successful scan. The camera stops when navigating to the read-only attendance sheet. Supervisors cannot access the member directory or management actions. Camera access requests the rear camera and requires permission. Use HTTPS when accessing the app from Android; a plain HTTP LAN address cannot access the camera. Browser localhost is allowed only on the device hosting the browser. Android WebView packaging must grant camera permission and support getUserMedia.

A successful QR read stops the camera and submits the secure gate-pass token to the server. The server resolves current member data, checks the supervisor's gym, member status and today's validity in Asia/Kolkata, then marks Present. Repeated scans keep one attendance row per member/day. Expired, inactive, upcoming or unset memberships are not marked present and show the membership/renewal notice. QR names/dates are informational; the server trusts the stored member record and token. Plain member IDs and unrelated QR data cannot mark attendance. Scan QR Image supports saved gate-pass images. Stop, scan-next, logout and backgrounding release the camera. Physical Android camera verification remains required.

Attendance is read-only outside the QR scanner. The Attendance Sheet starts with today and lists every member registered by the selected date, including members with no scan. Only a supervisor QR scan makes a row Present; all other rows are Absent. Historical ranges show one member/day row, never multiple rows for repeated scans. Counts use those rows. The sheet refreshes every 10 seconds while visible, on focus, and immediately for scan notifications from another tab on the same browser. Manual attendance menus and write endpoints are removed. Existing supervisor scan records are retained as QR attendance; historical manual entries are not treated as scans.

## Membership plans

Admins use Add plan in the sidebar to create named plans. Plans persist in Neon and appear in that admin's Add member dropdown. Plan names must be unique within the admin account. Membership creation verifies plan ownership on the server. Existing member plan labels are backfilled into the plans table during db:setup; existing memberships keep their labels. New admins start without plans.

Plans now include name, duration in days, amount in INR (stored as decimal), and description. View Plan uses searchable cards with Edit and Delete actions. Deleting archives a plan so it cannot be selected for a new member, while existing member records remain intact. Historical name-only plans keep their data; edit them to supply missing duration and amount. Plan edits apply to future member selections; existing membership labels are preserved.

## Member registration

Add Member opens a full registration form: database-generated registration number, name, gender, age, phone with country selector, address, height in feet, weight in kilograms, interested area, Active/Inactive status, membership plan, valid-from/to dates and profile picture. Plan duration pre-fills the end date; it remains editable. Date-only values are returned as YYYY-MM-DD to avoid timezone shifts. Profile images (JPG/PNG/WebP, up to 2 MB) are validated, stripped of metadata and resized to JPEG up to 512 pixels. They are stored separately in Neon and served only to authorized accounts. Existing registrations are preserved.

Registration numbers are reserved from PostgreSQL when Add Member opens and displayed before submission. Reservations are private to the creating admin, expire after two hours and can be consumed only once. Cancellation can leave gaps in registration numbers; no draft member is created. Desktop registration uses three columns, tablet two and phone one. The desktop dashboard uses four summary cards and two content columns, while mobile remains stacked.

## Memberships, payments and reports

Membership contains Assign Membership and Membership Payments. Admins assign or renew plans for their own members; superadmin can review all memberships and payments. Assignments snapshot the plan name, fee and validity dates. New registrations create an initial unpaid assignment when the selected plan has a price; historical registrations are not retroactively billed.

Membership cards show registration number, name, plan, validity, amount, paid, due and payment status. Actions record manual payments (Cash/Online), open printable receipts and show payment history. These controls record payments already received; they do not process external charges. PostgreSQL updates balances atomically and prevents overpayment and duplicate request keys. Membership and payment records protect linked members from deletion.

Reports includes Member Information, Payment Transactions, Payment Due Report and Attendance. Member and payment reports use real scoped records. The attendance report lists all registered members per selected day, with Present derived only from supervisor QR scans and Absent for members without a scan.

## Gym name

Superadmin enters the gym name when creating an admin. Admin and supervisor sidebars and browser titles use that saved name; supervisors inherit it from their creating admin. Existing admin accounts without a gym-name field retain the name supplied when the admin was created. The superadmin platform and unauthenticated login use Gym Management.

## User management

The Users table shows Edit and Delete actions only to superadmin. Server-side PATCH/DELETE /api/users enforce this role. Editing supports name, phone, an admin's gym name and an optional password reset; IDs and roles are immutable. Password resets revoke the edited account's other sessions. Superadmin cannot be deleted. Linked member, supervisor or financial records prevent deleting their parent user.

Payment Transactions Report now provides inclusive from/to date filters and a payment-method filter, responsive transaction cards, the exact filtered total, CSV download, and a print layout. Export and print use only the currently filtered authorized records. CSV values are quoted and escaped, with spreadsheet formulas neutralized.

Payment modes are restricted to Cash and Online in forms, filters, API validation, and the PostgreSQL constraint. Existing non-cash payments are migrated to Online; amounts and balances are preserved. Attendance is recorded exclusively through supervisor gate-pass scans, once per member per day. The read-only sheet lists scanned members as Present and unscanned members as Absent, with member search, status filtering and date ranges. Admins access only their gym; superadmins can review attendance across gyms.

## Public ID format

The only superadmin is sp00, with no gym association. Additional superadmin creation is disabled in the UI, API and database. Setup seeds sp00 with password sp00 only when the account does not exist; existing passwords are preserved. Retired superadmin accounts are removed only after creator and audit references are reassigned to sp00; gym-owned data is preserved. Gym cards contain admins and supervisors only. Admin, supervisor and member IDs use independent PostgreSQL sequences (ad01, sup01 and mem01). Registration, memberships, attendance, reports, CSV, WhatsApp and QR matching use persisted IDs; cancelled creations can leave gaps.

Memberships enforce one active assignment per member, plan and validity period. Exact unpaid duplicates without payment history are retained as superseded audit records, while the paid assignment remains visible. Payment requests cannot target superseded assignments. New duplicate assignments return a clear conflict message; renewals for different dates remain allowed.

Gym locations: select a Gym, then select or type its Location when creating or editing a supervisor. New names are saved under that gym and reused in the dropdown. Members also have a Location. Supervisors can scan gate passes and view attendance only for their assigned gym location. Existing records start under Main location.

WapMonkey WhatsApp delivery (default provider): set WAPMONKEY_API_KEY and WAPMONKEY_DEVICE_TOKEN in .env.local, and APP_URL to the deployed public HTTPS app address. Restart the server after changing settings. The existing Send Whatsapp action sends the member message and an expiring signed QR image URL through /v1/sendmessage. Localhost images cannot be fetched by WapMonkey. No automatic retry is made after an ambiguous send response; check Show API Messages. A successful WapMonkey response example is still needed to confirm its message ID field. Set WHATSAPP_PROVIDER=meta to use the previous Meta Cloud configuration instead.

Audit Report: Notifications is replaced by an append-only history of staff, members, locations, plans, memberships, payments, attendance, photos (metadata only), sessions, and WhatsApp sends. Database triggers preserve sanitized before/after snapshots in the same transaction as writes; no passwords, session tokens, QR secrets, or image bytes are copied to the log. Gym admins read only their own gym history; the superadmin reads all history. Existing records are imported once as Existing record, not reconstructed historical events. No application delete/update endpoint is provided; database triggers reject updates, deletions and truncation of audit history. Run npm run db:setup when installing on a new database.

Supervisor login requires a location step: valid credentials create a five-minute restricted session. Supervisors select their location from the gym location dropdown; only their assigned location is accepted by the server. Until then, dashboard data, attendance and QR scanning are blocked. Confirming the assigned location activates the eight-hour session. Reloading before confirmation keeps the location gate; every protected request rechecks the selection against the current assignment. Admin and superadmin login are unchanged. Existing supervisor sessions also require location confirmation after this migration.

Location dropdowns show every saved real location for the selected gym, refresh on focus, and allow typing a new name that is saved with the member or supervisor. The legacy Main location placeholder is hidden and cannot be selected or recreated. Existing legacy assignments remain intact until an admin explicitly assigns a real location; no member or supervisor is automatically moved to another branch. New setup runs no longer create the placeholder.

## Member videos

Gym admins can open **Videos** to upload MP4, WebM, or MOV files up to 200 MB. Members see their gym's published videos after member login. Playback uses private authenticated streaming; expired or archived accounts cannot access it. Removing a video archives its metadata and retains its audit history.

Create a **Private Vercel Blob** store and connect it to the project. The current integration provides `BLOB_STORE_ID` and `BLOB_WEBHOOK_PUBLIC_KEY`; uploads use Vercel OIDC and presigned multipart URLs. Redeploy after connecting the store. For local Blob testing, link the project and obtain the connected environment using Vercel CLI. Keep all environment credentials out of Git.


### Membership renewal reminders

Members see a renewal notice when they sign in during the final seven days of their membership. A daily Vercel cron (`30 3 * * *`, 09:00 IST) sends reminders three days before expiry to their saved email and WhatsApp number. Configure `CRON_SECRET`, `RESEND_API_KEY`, `RESEND_FROM_EMAIL`, `WHATSAPP_PROVIDER=wapmonkey`, `WAPMONKEY_API_KEY`, `WAPMONKEY_DEVICE_TOKEN`, and `APP_URL` privately in Production.

Reminder delivery is tracked separately by member, expiry date, and channel. Unconfirmed requests are retained without automatic resending, avoiding duplicates after provider timeouts. The endpoint rejects requests without the cron bearer credential. QR pass branding remains separate from the shared dashboard theme.

## Gym subscription limits

Superadmin creates an admin in two parts: **Plan Creation** sets the gym subscription validity and member, manager, supervisor and branch limits; **Admin Creation** captures the account and gym details. These settings apply only to that gym and can be updated through its admin editor.

Blank dates are unrestricted and blank limits mean unlimited. Zero prevents creation in that category. Capacity counts non-archived records across the gym; expired members still count until archived. Database triggers enforce limits for creation, transfers and reactivation, including requests made directly to the API. Limits cannot be reduced below current usage. Subscription validity uses India time and blocks gym account access outside the configured period. Existing gyms remain unrestricted until superadmin configures their plan.

Run `npm run db:setup` before deploying this version to a new database. The subscription migration is additive and does not remove existing records.

### Audit visibility

Superadmin can read all gyms and platform activity. Admin can read all activity in their own gym, including their own actions and those of managers, supervisors and members. Managers can read their own actions and manager, supervisor and member activity within their assigned gym location. All checks are server-side.

Audit triggers cover account and session changes, verification metadata, gym subscription limits, members, measurements, groups, leads and follow-ups, plans and add-ons, memberships and payments, supplements, carts and orders, videos, passes, scans and attendance, and renewal reminders. History remains append-only. Passwords, OTP values, token hashes, QR secrets and image bytes are excluded. Newly covered existing records are labelled Existing record; past unlogged actions cannot be reconstructed.

## Plan packages

Plans start with Gym and Yoga packages. Use + beside Package to add categories such as Pilates or Zumba; a new category is retained when its plan is saved. Existing plans default to Gym. Each category can have its own plan name, price and duration, and appears in member creation, editing and renewal choices.

For an existing database, run `node scripts/migrate-plan-categories.mjs` with the target DATABASE_URL configured before deploying the category-aware API. The migration keeps existing plans and member assignments. New database setup includes the same migration.

Shared phone numbers and email addresses are supported across organizations and locations. Each account keeps its own User ID, permissions, membership and password. Shared-contact login and password recovery require the exact User ID. Deploy the updated backend before running `node scripts/migrate-shared-contacts.mjs` against the existing database; the migration removes global phone uniqueness without deleting accounts. Rebuild the Android app to include the recovery User ID field.

Plan Info supports a fixed plan amount and a rupee discount. The discount reduces the plan charge before add-ons; received payments are never rewritten, and edits cannot lower the total below the paid amount. The + Add field button repeats the full Plan Info row. The primary plan comes from the catalog; added rows use a manually entered plan name, amount and rupee discount, plus a 1, 3, 6 or 12 month duration dropdown. Dates are calculated using calendar months. Up to 20 rows are supported. Registration creates one combined charge and bill with each selected plan itemized; add-ons are charged once. Saved rows reappear when editing the member. Before deploying this update to another database, run `node scripts/migrate-plan-discount.mjs` using that database's existing DATABASE_URL. This additive migration preserves existing account and payment records.

For the tested eSSL X2008, creating a member or employee can open fingerprint
enrollment automatically. No terminal user creation or typed device ID is
required. Device-confirmed enrollment turns the form green; saving links the
account and queues the display name. Remote enrollment is capability-gated.

### Encrypted fingerprint backup and device cleanup

Multiple terminals can use the same receiver address and port (8081). Device
detection lists each serial separately. An unregistered terminal is visible in
detection, but its uploads are rejected until its private cloud connection file
is installed. Save each additional file as
`data/biometric/cloud-config-SERIAL.json`; do not overwrite another terminal's
file. The original `cloud-config.json` remains supported. Each serial has its
own cloud credentials, attendance store and command queues. Allow each terminal's
IP in the receiver firewall and give the terminals different LAN IP addresses.
Configure `deviceSdk.host` separately in each connection file for SDK-based
fingerprint backup and cleanup. Verify the serial before enabling its SDK host.

The receiver backs up newly linked fingerprint templates and refreshes the backup
before removing a deleted member or staff account from its assigned device.
Backups are AES-256-GCM encrypted and stored as hexadecimal text in
`biometric_template_backups`, bound to the company, branch, device and account.
The mobile number snapshot remains associated with the original account; shared
numbers never select a fingerprint automatically. Raw templates are not logged
or exposed to browser sessions.

Configure the server-only `BIOMETRIC_BACKUP_KEY` as 64 random hexadecimal
characters in the deployment environment. Preserve this key securely: encrypted
backups cannot be restored without it. Do not use a `NEXT_PUBLIC_` variable.
Run `node scripts/migrate-biometric-vault.mjs` before deploying to an existing
database. This migration queues initial backups; it does not delete existing
device accounts.

On this Windows receiver, the 32-bit `zkemkeeper.ZKEM.1` SDK must be installed.
Add `"deviceSdk":{"enabled":true,"host":"192.168.0.190","port":4370}`
to the private receiver connection file. The configured serial must match the
device. The receiver must be online for backup, deletion and restoration.
The deletion workflow confirms a durable cloud backup before sending a device
removal command and reads the device back before marking removal complete.
Unavailable devices, unsupported privileged records, changed device users and
failed backups remain pending for retry; they are never reported as removed.
Historical attendance and payments are retained. Restoring a deleted account
queues restoration of its saved fingerprint under the original device User ID.
