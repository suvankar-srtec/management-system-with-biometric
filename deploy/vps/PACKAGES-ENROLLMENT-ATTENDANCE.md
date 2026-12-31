# Packages, existing-member enrollment and out-time refresh

This release adds durable package storage. A small additive migration is required:

```bash
cd /var/www/enacsys
export PATH=/opt/node-v26.14.0-linux-x64/bin:$PATH
env -u DATABASE_URL -u DATABASE_DRIVER node scripts/migrate-plan-packages.mjs
```

It creates gym_plan_packages and copies the names of existing active plan
categories into it. School remains School. The migration does not rename,
archive or delete any existing plan, member, membership or payment. Repeating
it does not reactivate a removed package. Do not run db:setup on the live server.

Adding a package in the plan editor saves it immediately, including when no plan
has yet been saved under it. The plan page groups these saved packages and
existing plan categories. The minus button beside the package selector removes
the selected package; the minus beside each package heading does the same. Both
ask for confirmation. Removal archives the organization's plans in that package,
hiding them from future selection; existing financial and membership history is
retained. It never removes School unless an administrator explicitly removes
School. Deliberately adding the same package again reopens the name without
restoring its old archived plans. Stale plan forms cannot save into a removed
package. Plan mutations remain restricted to organization admins.

Existing imported member profiles that are inactive and have no membership
assignment can enroll using their existing generated Member ID. Existing active
members must still have current membership dates. Expired or inactive assigned
memberships remain blocked until renewal/reactivation. Organization, branch,
device ownership, busy-device locks, lifecycle jobs and existing biometric links
remain enforced. No database mapping is silently deleted or reassigned.

Enrollment failures now distinguish disabled/unassigned readers, saved links,
pending lifecycle work, unsupported IDs/methods and another active enrollment.
Deleting a user on the reader does not remove the database link. Read-only
troubleshooting, without printing templates, tokens or passwords:

```bash
cd /var/www/enacsys
env -u DATABASE_URL -u DATABASE_DRIVER /opt/node-v26.14.0-linux-x64/bin/node scripts/diagnose-member-enrollment.mjs MEMBER_ID
```

Replace MEMBER_ID with the member's displayed ME-... ID. Enrollment is separate
from attendance entitlement; registering a biometric does not activate a plan.

The open Attendance today dialog refreshes every three seconds, on attendance
change notifications and when the tab regains focus. Hidden tabs pause reads,
and requests do not overlap. This removes the former 15-second screen refresh
delay. The reader must still upload the punch before it can appear; existing
repeated-scan rules are unchanged. No artificial out-time is created.

Deploy: git pull, run the additive migration above, npm run build, copy public
and .next/static into the standalone output, then restart only enacsys using its
existing ecosystem configuration. Keep database and email settings and biometric
keys unchanged. Receiver restart is not needed for these web-side changes.
