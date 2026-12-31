# Reader-camera Face enrollment

Target requested for this rollout: **UDP3261000455**. The serial is not hardcoded
in enrollment logic and does not establish camera capability.

Mixed-reader organizations are supported per device. Face appears only when the
selected reader explicitly reports `methods.face = true` and remote enrollment
is enabled. A fingerprint-only reader never inherits Face from another reader.
Unknown face capability is blocked until the reader reports its support flags.
The same capability check is enforced on the server when starting, dispatching
and verifying a Face job, so hiding the option is not the only protection.
Partial IP/model reports preserve previous flags; explicit unsupported flags
override earlier support. No serial/model-based guesses are used.

The existing workflow is Add/Edit Member > Biometric > Registration method >
Face (or the employee biometric registration section). Choosing Face triggers
the selected reader's enrollment screen. The website does not use the browser
camera. The current receiver command supports Security PUSH visible-light face
enrollment (`ENROLL_BIO`, type 9). Older face protocols are not assumed compatible.

An enrollment is verified only after all of these arrive for its current job:

- User-profile setup succeeds on that reader.
- The Face enrollment command succeeds.
- A fresh, valid type-9 face upload arrives for that User ID.

A success acknowledgement alone, fingerprint scan or another user's upload is
not sufficient. The integration test simulates this complete HTTP receiver flow;
the physical reader camera must still be tested after deployment.

## Deploy and activate

Run on the VPS. This uses the private application environment without printing
credentials. The migration is additive. Activation only enables remote enrollment
for this allocated reader; it does not reset it, delete users, replace templates,
force its capability flags, or change membership expiry enforcement.

```bash
(
  set -e
  cd /var/www/enacsys
  export PATH=/opt/node-v26.14.0-linux-x64/bin:$PATH
  umask 077

  git pull --ff-only
  env -u DATABASE_URL node scripts/migrate-biometric-face.mjs

  npm run build
  mkdir -p .next/standalone/.next
  cp -a public .next/standalone/
  cp -a .next/static .next/standalone/.next/
  sed -i "s/^APP_BUILD_SHA=.*/APP_BUILD_SHA=$(git rev-parse HEAD)/" .env.local
  chmod 600 .env.local
  pm2 restart /etc/enacsys/ecosystem.config.js --only enacsys --update-env
  pm2 restart /etc/enacsys/receiver.config.js --only enacsys-adms --update-env
  curl --retry 10 --retry-delay 1 --retry-connrefused -fsS \
    http://127.0.0.1:3040/api/app-version
  curl -fsS http://127.0.0.1:8083/readyz
  pm2 save

  env -u DATABASE_URL node scripts/diagnose-face-enrollment.mjs UDP3261000455
  env -u DATABASE_URL node scripts/enable-face-enrollment.mjs UDP3261000455
)
```

The activation script exits with code 2 if the reader is not ready; the deployed
application remains running. Its output identifies a missing migration,
unsupported face capability, inactive allocation, offline reader or incomplete
receiver registration. It also stops if the reader has the existing fingerprint-only
expiry restoration guard enabled. Fix the reported condition before retrying. An unknown
capability stops activation with `FACE_CAPABILITIES_UNKNOWN`; it is never rewritten
to supported. Reconnect the reader's ADMS connection so it sends its options, then
run the diagnostic again. Do not manually force face flags to true.

## Physical test

1. Keep UDP3261000455 online and exit any open registration screen on the reader.
2. Open a member without an existing biometric mapping, select this reader and
   choose Face. Existing enrolled accounts are not silently overwritten.
3. Follow the reader camera prompts. The website must wait for actual capture
   evidence before showing Face verified. Save/link the profile as prompted.
4. Check the diagnostic again. A recent Face request should have a zero result,
   a face-upload verification timestamp, and a linked flag after saving.

```bash
cd /var/www/enacsys
env -u DATABASE_URL /opt/node-v26.14.0-linux-x64/bin/node \
  scripts/diagnose-face-enrollment.mjs UDP3261000455
```

The report contains operational metadata only. Do not share connection files,
tokens, template uploads or database dumps. If `fingerprintOnlyExpiryGuard` is
true, activation stops with `FACE_EXPIRY_GUARD_REVIEW_REQUIRED`. That existing
fingerprint restoration feature does not establish Face template backup/restoration
support. This rollout leaves that setting intact; Face expiry/removal/restoration
needs separate hardware validation before enabling Face on a guarded reader.
