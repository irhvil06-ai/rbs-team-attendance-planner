# Deployment Notes

## Current supported MVP

The supported MVP is a local/shared Windows PC deployment:

- React/Vite frontend
- FastAPI backend
- SQLite
- temporary local role switch/header
- local development HTTPS not required
- no claim of production Entra authentication

The current local role switch is not secure authentication. It must not be used for a production/internal deployment until server-side identity and authorization are implemented.

## Local run

From the repository root:

```powershell
Set-ExecutionPolicy -Scope Process -ExecutionPolicy RemoteSigned
.\run_local.ps1
```

If npm is not on `PATH`, provide the portable Node directory:

```powershell
.\run_local.ps1 -NodeDirectory "C:\Users\<user>\Tools\node\node-v26.15.1-win-x64"
```

Frontend:

```text
http://127.0.0.1:5173
```

Backend:

```text
http://127.0.0.1:8000
http://127.0.0.1:8000/docs
```

## Environment

Copy `.env.local.example` values into the process environment or deployment configuration:

- `APP_CORS_ORIGINS`
- `VITE_API_BASE_URL`

Vite environment variables must be set before starting/building the frontend.

## SQLite limitations

SQLite is suitable for a low-concurrency local MVP. The requested 16–30 concurrent users needs a performance/concurrency test or PostgreSQL/Azure SQL migration.

- Keep `backend/app.db` outside Git.
- Daily backup and restore test are required.
- A shared/network SQLite file is not recommended.
- One backend process should own writes.

## Entra/DNS/HTTPS not implemented

These items require SGS IT and tenant details:

- approved internal hostname/DNS
- HTTPS certificate
- Entra tenant ID
- app registration/client ID
- redirect URIs
- API scope
- role/group claims
- server-side token validation

Do not enable `entra.production.example.env` as an authentication implementation until values are supplied and approved.

## Production blockers

Do not expose this MVP externally until:

- Entra/SSO replaces the local role switch/header
- backend permissions derive from verified identity claims
- HTTPS is approved/configured
- SQLite capacity/backups are accepted or a server database is used
- real workbook import is reviewed and approved
- 2027 opening balances are reviewed
- 2027 holiday source is verified

## Data privacy

Do not commit:

- Excel workbooks
- `backend/app.db`
- real personal employee data
- secrets or Entra client secrets
