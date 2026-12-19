# Vercel ADMS connectivity test

This is a connectivity probe, not an attendance integration. No attendance,
enrollment or fingerprint data is read or stored. POST uploads return HTTP 503;
they are deliberately not acknowledged as successfully stored. Keep all records
on the terminal and do not delete or reset it during testing.

Device Cloud Server settings:

- Server mode: ADMS
- Enable domain name: On
- Server address: management-system-with-biometric.vercel.app (no scheme/path)
- Server port: 443
- HTTPS/SSL: On, if the firmware supports it
- Proxy: Off

Leave Ethernet TCP communication port 4370 unchanged. The device needs a valid
gateway and DNS. HTTP-only firmware cannot be assumed to follow Vercel's HTTPS
redirect; use a VPS receiver if HTTPS is absent or incompatible.

The probe supports /iclock/cdata, /iclock/getrequest and /iclock/devicecmd,
including .aspx suffixes. A nonempty SN parameter is required. GET returns plain
text OK without requesting uploads or issuing device commands. This does not
implement the full ADMS initialization/options handshake.

In Vercel runtime logs, look for "ADMS connectivity probe". This proves an HTTP
request reached the app, not authenticated device identity, attendance sync or
full protocol compatibility. A browser test alone does not prove device access.
Deployment protection may need to allow device requests to the production domain.
