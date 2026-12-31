# Public homepage contact form

The contact form uses the existing server-only `RESEND_API_KEY` and
`RESEND_FROM_EMAIL` settings. Enquiries are emailed to `info@digigraptek.com`.
Set `CONTACT_TO_EMAIL` in the private application environment to use another
inbox. Visitor input never controls the recipient or sender. The visitor's
email is used as Reply-To so the team can reply directly.

No database migration is required. Enquiries are not written to the application
database. The form has server validation, a honeypot, a 4 KB request limit,
same-origin checks and a bounded in-memory rate limit (four submissions per
15 minutes per address). The rate limit is process-local and resets on restart;
use proxy-level limiting if the public endpoint needs stronger abuse protection.
The VPS proxy must overwrite X-Real-IP with the client address.

Deploy with the normal production build, standalone asset copy and restart of
`enacsys`. The biometric receiver does not need a restart. Check a real enquiry
from the deployed site and confirm receipt in the destination inbox. Local
automated checks mock the provider and do not send mail.

The mobile section contains illustrative browser workspace previews, not store
download links. Footer email and telephone details are from Digigraptek's public
homepage; the copyright attribution links to Digigraptek.
