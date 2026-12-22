import os
from dataclasses import dataclass
from typing import Iterable

import httpx
import jwt
from fastapi import Header, HTTPException
from jwt import PyJWKClient

from app.database import get_connection


@dataclass(frozen=True)
class Principal:
    subject: str
    role: str
    employee_id: int | None
    team: str | None
    name: str


def _app_env() -> str:
    return os.getenv("APP_ENV", "development").lower()


def _dev_auth_enabled() -> bool:
    return os.getenv("ALLOW_DEV_AUTH", "true").lower() in ("1", "true", "yes")


def require_secure_startup() -> None:
    if _app_env() == "production":
        if _dev_auth_enabled():
            raise RuntimeError("Development authentication is prohibited in production.")
        tenant = os.getenv("ENTRA_TENANT_ID")
        client_id = os.getenv("ENTRA_CLIENT_ID")
        if not tenant or not client_id:
            raise RuntimeError("ENTRA_TENANT_ID and ENTRA_CLIENT_ID are required in production.")


def _normalize_role(value: str) -> str:
    normalized = value.lower().strip().replace("-", "_").replace(" ", "_")
    aliases = {
        "teamlead": "team_lead",
        "team_lead": "team_lead",
        "administrator": "administrator",
        "admin": "administrator",
        "employee": "employee",
    }
    return aliases.get(normalized, normalized)


def _find_employee(subject: str | None, name: str | None) -> tuple[int | None, str | None, str | None]:
    if not subject and not name:
        return None, None, None

    with get_connection() as connection:
        row = None
        if subject:
            row = connection.execute(
                "SELECT id, name, team, role FROM employees WHERE entra_object_id = ? OR entra_upn = ?",
                (subject, subject),
            ).fetchone()
        if row is None and name:
            row = connection.execute(
                "SELECT id, name, team, role FROM employees WHERE name = ? OR entra_upn = ?",
                (name, name),
            ).fetchone()

    if row is None:
        return None, None, None
    return row["id"], row["name"], row["team"]


def _dev_principal(
    identity: str | None,
    role: str | None,
) -> Principal:
    if not _dev_auth_enabled() or _app_env() == "production":
        raise HTTPException(status_code=401, detail="Development authentication is disabled.")
    if not identity:
        raise HTTPException(status_code=401, detail="Missing development identity.")

    employee_id, name, team = _find_employee(None, identity)
    if employee_id is None:
        raise HTTPException(status_code=403, detail="Development identity is not mapped to an employee.")

    requested_role = _normalize_role(role or "employee")
    if requested_role not in ("employee", "team_lead", "administrator"):
        raise HTTPException(status_code=403, detail="Invalid development role.")

    return Principal(
        subject=f"dev:{identity}",
        role=requested_role,
        employee_id=employee_id,
        team=team,
        name=name or identity,
    )


def _entra_principal(
    authorization: str | None,
) -> Principal:
    tenant = os.getenv("ENTRA_TENANT_ID")
    client_id = os.getenv("ENTRA_CLIENT_ID")
    audience = os.getenv("ENTRA_AUDIENCE", client_id or "")
    authority = os.getenv(
        "ENTRA_AUTHORITY",
        f"https://login.microsoftonline.com/{tenant}/v2.0" if tenant else "",
    )
    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(status_code=401, detail="Bearer access token required.")
    if not tenant or not client_id:
        raise HTTPException(status_code=500, detail="Microsoft Entra configuration is incomplete.")

    token = authorization.split(" ", 1)[1].strip()
    try:
        metadata_url = f"https://login.microsoftonline.com/{tenant}/v2.0/.well-known/openid-configuration"
        metadata = httpx.get(metadata_url, timeout=10).json()
        jwks_uri = metadata.get("jwks_uri")
        if not jwks_uri:
            raise RuntimeError("JWKS URI missing.")
        signing_key = PyJWKClient(jwks_uri).get_signing_key_from_jwt(token).key
        claims = jwt.decode(
            token,
            signing_key,
            algorithms=["RS256"],
            audience=audience,
            issuer=authority,
        )
    except Exception as error:
        raise HTTPException(status_code=401, detail="Invalid or unverifiable access token.") from error

    subject = str(claims.get("oid") or claims.get("sub") or "")
    name = str(claims.get("preferred_username") or claims.get("upn") or claims.get("email") or "")
    role_claims: Iterable[str] = claims.get("roles") or claims.get("groups") or ()
    if isinstance(role_claims, str):
        role_claims = (role_claims,)
    roles = {_normalize_role(str(value)) for value in role_claims}
    role = "administrator" if "administrator" in roles else "team_lead" if "team_lead" in roles else "employee"

    employee_id, employee_name, team = _find_employee(subject, name)
    if employee_id is None:
        raise HTTPException(status_code=403, detail="Authenticated identity is not mapped to an employee.")

    return Principal(
        subject=subject,
        role=role,
        employee_id=employee_id,
        team=team,
        name=employee_name or name,
    )


def get_current_principal(
    authorization: str | None = Header(default=None),
    x_dev_identity: str | None = Header(default=None, alias="X-Dev-Identity"),
    x_dev_role: str | None = Header(default=None, alias="X-Dev-Role"),
) -> Principal:
    require_secure_startup()
    if authorization:
        return _entra_principal(authorization)
    if _app_env() == "development" and (x_dev_identity or x_dev_role):
        return _dev_principal(x_dev_identity, x_dev_role)
    raise HTTPException(status_code=401, detail="Authentication required.")


def require_roles(principal: Principal, allowed: tuple[str, ...]) -> None:
    if principal.role not in allowed:
        raise HTTPException(status_code=403, detail="Insufficient role.")
