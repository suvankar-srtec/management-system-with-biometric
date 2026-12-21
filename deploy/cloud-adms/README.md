# Temporary cloud-only ADMS attendance test

This standalone Node.js service runs on a remote cloud container. The user's PC
is not part of the data path. It reuses the existing serial-specific receiver,
SQLite retry store, private HTTPS cloud sync and server-side attendance mapping.
It does not require the Next.js website to move away from Vercel.

The test accepts attendance and device polling only. It sends no enrollment,
name-change, unlock, fingerprint-deletion or restoration commands. The Windows
SDK cannot run in this Linux container and cannot reach a terminal's LAN address.
Do not describe this test as a completed migration of those features.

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

Trial services can stop when their credit or time allowance ends. Before stopping
the service or removing its volume, verify all acknowledged events reached the
cloud database and return the terminal to a working receiver if needed.
