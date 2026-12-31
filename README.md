# Enacsys

Membership and attendance management software for organizations with one or more
branches.

## Features

- Member registration, Excel import and membership plans.
- Biometric and QR attendance with reader-specific capabilities.
- Employee, manager and trainer access.
- Payments, renewals, attendance reports and exports.
- Organization and branch access controls.

## Local development

Use Node.js 26 and npm. Configure the server-only environment variables in a local
environment file before connecting to your development database.

```bash
npm ci
npm run dev
```

Open http://localhost:3000. Use a separate development database. Database setup
and migration commands must be reviewed before running them against existing data.

## Verification

```bash
npm test
npm run build
```

## Project structure

- `app/`: pages, API routes and interface components.
- `lib/`: application logic and data access.
- `scripts/`: database migrations and device services.
- `tests/`: automated checks.
- `public/` and `assets/`: application assets and font licences.
- `deploy/`: reusable deployment configuration.

## Private configuration and documentation

Credentials, environment files, biometric data, database backups and internal
operational notes belong outside the published repository. Keep deployment
runbooks locally; they are intentionally excluded from Git and deployment uploads.
Never place secrets in variables prefixed with `NEXT_PUBLIC_`.

Third-party font licence files remain with the distributed fonts.