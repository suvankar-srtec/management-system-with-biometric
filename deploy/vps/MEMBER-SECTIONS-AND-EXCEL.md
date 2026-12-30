# Member form sections and Excel transfer

In Add/Edit Admin > Roles & Features, Basic Info is followed by Additional Info,
Plan Info and Payment Info. Each section has an Enabled checkbox and required /
optional field switches. Generated plan amounts and durations remain calculated.
The settings use the existing organization_access JSONB column. No schema
migration or database setup command is needed.

Disabled sections are hidden in Add/Edit Member. Existing saved details and
financial history are retained when a section is disabled. Changes to membership
values still require valid dates and calculated prices; a receipt requires a
valid amount and payment mode.

Members can be saved without biometric enrollment, even when their branch has a
reader. Register biometrics now is optional. Existing enrollment ticket checks
still apply when a ticket is supplied; staff enrollment behavior is unchanged.
No reader users or templates are removed by this change.

If Plan Info is disabled, or its Plan field is optional and left blank, a new
member is saved as an Inactive profile with no plan, membership assignment or
payment. Assigning the first membership activates the profile. If Payment Info
is disabled or Record payment later is selected, the selected membership is
recorded with zero paid; no receipt or payment row is invented. The balance can
be paid later. A required payment cannot be deferred while Payment Info is enabled.

Admin > Members now includes Import and Export below View Plan. Import supports
.xlsx files up to 5 MB, with at most 200 rows per upload. Download the template,
fill the Members sheet and upload it. Review validation results, then explicitly
click Import. Rows are saved sequentially through the existing scoped member
creation API. Successful rows are committed individually, not as one transaction.
The result shows each completed row. If a network outcome cannot be confirmed,
processing stops; check the directory before retrying. This prevents automatic
replay of an uncertain member creation.

Existing Member IDs are never overwritten. Imported members receive generated
IDs. Duplicate IDs or phone/branch combinations in the current directory are
flagged; server constraints remain authoritative. Plan references are resolved
within the signed-in organization. Required-field settings are rechecked on the
server. Dates must be YYYY-MM-DD or Excel date cells. Phone and identity numbers
should be text cells to preserve leading zeros. Formulas and linked cells are
rejected. Additional details may be supplied as a JSON array of key/value pairs.
A required profile picture must be made optional before using spreadsheet import,
since this template does not carry images.

Export downloads the current organization member directory, including profile,
branch, identity, plan and date fields. It is not a financial backup or biometric
migration format. It excludes passwords, sessions, encryption keys and biometric
templates. Biometric registration can be completed later from the member editor.

Deploy with the normal git pull, npm run build, standalone asset copy, and PM2
restart of enacsys only. Keep the current DATABASE_URL, DATABASE_DRIVER and all
biometric keys unchanged. No receiver restart is required for this update.
