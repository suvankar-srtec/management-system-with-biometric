# Multimodal reader integration and expiry verification

Requested reader: `UDP3261000455`; supplied firmware `ZMM510-NF28VA-Ver2.1.5`.

The app should discover the model and firmware itself; operators should not have to send these for every new reader. A local receiver change now requests whitelisted PUSH options, parses device-reported capabilities without hardcoded serial/model assumptions, persists them across receiver restarts, and forwards them to the company-scoped cloud record. Missing options remain unknown. This metadata path has synthetic receiver tests but is not deployed or verified on the real face reader yet. A firmware-family string does not prove that a particular remote command, template format or access-validity field is supported.

## Current implementation boundaries

- Remote registration offers Fingerprint and Face. Known unsupported methods are hidden; unknown face capability permits a controlled compatibility test rather than assuming support from a firmware name.
- Fingerprint uses `ENROLL_FP`. Face prepares the reserved device user and sends `ENROLL_BIO type=9` (security PUSH lowercase fields) with upload mode enabled and overwrite disabled. The first physical test with uppercase fields opened the wrong prompt and timed out; lowercase format must be retested on the reader. Face verification requires successful profile and enrollment acknowledgements plus a fresh matching Type 9 upload from that reader. A command acknowledgement alone cannot verify a face.
- Legacy automatic scan matching remains fingerprint-only. Face requires remote enrollment. The additive migration is `scripts/migrate-biometric-face.mjs`; old jobs default to fingerprint.
- The template vault and ADMS copy transport currently validate the `zk-finger-vx10` fingerprint format. The profile snapshot includes device card/PIN fields, but this does not establish face-template backup or face enrollment support.
- Ordinary attendance ingestion already stores the device's verification code. A requested per-device/per-user method policy is not yet implemented.
- Do not label fingerprint copying as face copying or send an unverified face command based only on this firmware name.

## Work required for the selector

1. Read the product model, firmware, PUSH protocol version, supported biometric types and remote-enrollment flags from the reader or its vendor SDK documentation. Store capabilities by serial and company assignment.
2. Keep separate enrollment-method and allowed-attendance-method settings. The two hardware families should offer only the methods actually supported by the assigned reader: fingerprint/card/PIN, optionally face. "Biometric" in this UI means fingerprint; do not duplicate it as a second method.
3. Persist the chosen method in registration tickets and remote jobs. Validate it again at dispatch; a missing/unsupported capability must produce an explicit unsupported status rather than opening the fingerprint scanner for a face request.
4. Implement and test the appropriate face-enrollment command/acknowledgement and uploaded template format. For card/PIN use the documented capture/write workflow; these credentials must never be confused with the website login password.
5. Extend the encrypted vault, template validation, copy verification and deletion handling for supported face formats. Refuse incompatible cross-device template transfers instead of endlessly retrying or reporting success.
6. Enforce allowed attendance verification methods in the server projection and, where supported, in the reader's own verification mode. A server-only filter cannot prevent a reader's autonomous relay operation.
7. Conduct controlled registration and scan tests for every selected method, including unsupported methods, cancellation, duplicate enrollment, expiry, company isolation and failed acknowledgements. Device success and template read-back must be checked before declaring enrollment/copy complete.

## Expiry enforcement

The server already filters attendance by membership dates and company access. Local changes also prohibit new enrollment of an expired existing member and strengthen the restore-eligibility schema function with company subscription checks. The changed schema function still needs a reviewed migration; it has not been applied to production.

Physical entry denial remains unverified. For a strict guarantee, confirm device-native validity/disable behavior for each supported credential and configure it before expiry. Otherwise a cloud receiver can only revoke credentials once the device communicates and confirms removal. An offline reader can still authenticate credentials it retains. Do not claim immediate offline denial from delayed attendance upload filtering.

The face reader must not lose unbacked face data through a fingerprint-only cleanup path. Verify encrypted face backup/disable support before implementing automated multimodal revocation.

## Pending release checks

- Publish the local mobile/loader/identity/password changes after the execution approval service is available again.
- Recheck the mobile identity layout in the browser, particularly at 320px.
- Apply `scripts/migrate-biometric-reader-metadata.mjs` before deploying receiver/API metadata changes; then verify actual device-reported options. The migration has not been run.
- Apply `scripts/migrate-biometric-access-eligibility.mjs` for the strengthened restoration guard after review; it has not been run.
- Verify target reader capabilities automatically from its reported options. Do not require users to maintain a manual list of firmware strings.
- Complete controlled Face camera testing on the physical reader before claiming compatibility. Card/PIN registration and attendance-method restrictions remain separate pending work. Encrypted face uploads are retained in the receiver inbox; face-template cloud restoration and copying are not implemented by the fingerprint vault.
- Verify physical expiry denial while online and offline before describing gate access as enforced.
