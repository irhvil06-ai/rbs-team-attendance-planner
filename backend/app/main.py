from datetime import date, timedelta
import os

from fastapi import Depends, FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from app.database import get_connection, initialize_database
from app.auth import Principal, get_current_principal, require_roles, require_secure_startup

app = FastAPI(title="RBS Team Attendance & Activity Planner")

cors_origins = [
    origin.strip()
    for origin in os.getenv(
        "APP_CORS_ORIGINS",
        "http://localhost:5173,http://127.0.0.1:5173",
    ).split(",")
    if origin.strip()
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

initialize_database()
require_secure_startup()

def employee_team(employee_id: int) -> str | None:
    with get_connection() as connection:
        row = connection.execute(
            "SELECT team FROM employees WHERE id = ?",
            (employee_id,),
        ).fetchone()
    return row["team"] if row else None


def enforce_employee_scope(
    principal: Principal,
    employee_id: int,
) -> None:
    if principal.role == "administrator":
        return
    if principal.role == "team_lead":
        if principal.team is None or employee_team(employee_id) != principal.team:
            raise HTTPException(status_code=403, detail="Employee is outside your team.")
        return
    if principal.employee_id != employee_id:
        raise HTTPException(status_code=403, detail="Cannot access another employee.")


class ActivityRangeRequest(BaseModel):
    employee_id: int
    start_date: date
    end_date: date
    code: str
    source: str = "planner"


class HolidayRequest(BaseModel):
    year: int
    holiday_date: date
    name: str
    kind: str = "Affiliate holiday"
    code: str = "L"
    is_working_day: bool = False
    country: str | None = None
    affiliate: str | None = None
    source: str = "manual"
    status: str = "draft"


class LeaveBalanceRequest(BaseModel):
    employee_id: int
    year: int
    conversion_date: date | None = None
    remaining_vl: float | None = None
    remaining_sl_el: float | None = None
    remaining_bl: float | None = None
    notes: str | None = None
    entered_by_employee: bool = True
    manual_override: bool = False
    accrual_rate: float = 2.5


def dates_between(start_date: date, end_date: date):
    current = start_date
    while current <= end_date:
        yield current
        current += timedelta(days=1)


@app.get("/api/health")
def health() -> dict:
    with get_connection() as connection:
        connection.execute("SELECT 1").fetchone()
    return {"status": "ok", "database": "sqlite"}


@app.get("/api/employees")
def list_employees(principal: Principal = Depends(get_current_principal)) -> list[dict]:
    require_roles(principal, ("employee", "team_lead", "administrator"))
    with get_connection() as connection:
        rows = connection.execute(
            """
            SELECT id, name, team, role, job_title, active
            FROM employees
            WHERE active = 1
            ORDER BY name
            """
        ).fetchall()
    return [dict(row) for row in rows]


@app.get("/api/holidays")
def list_holidays(
    year: int = Query(...),
    code: str | None = None,
    principal: Principal = Depends(get_current_principal),
) -> list[dict]:
    require_roles(principal, ("employee", "team_lead", "administrator"))
    query = """
        SELECT id, year, holiday_date, name, kind, code,
               is_working_day, country, affiliate, source, status
        FROM holidays
        WHERE year = ?
    """
    parameters: list[object] = [year]

    if code is not None:
        query += " AND code = ?"
        parameters.append(code)

    query += " ORDER BY holiday_date"

    with get_connection() as connection:
        rows = connection.execute(query, parameters).fetchall()

    return [dict(row) for row in rows]


@app.get("/api/leave-balances")
def list_leave_balances(
    year: int = Query(...),
    employee_id: int | None = None,
    principal: Principal = Depends(get_current_principal),
) -> list[dict]:
    require_roles(principal, ("employee", "team_lead", "administrator"))
    if employee_id is not None:
        enforce_employee_scope(principal, employee_id)
    elif principal.role == "employee":
        employee_id = principal.employee_id
    query = """
        SELECT lb.*, e.name AS employee_name, e.team
        FROM leave_balances lb
        JOIN employees e ON e.id = lb.employee_id
        WHERE lb.year = ?
    """
    parameters: list[object] = [year]
    if employee_id is not None:
        query += " AND lb.employee_id = ?"
        parameters.append(employee_id)
    elif principal.role == "team_lead":
        query += " AND e.team = ?"
        parameters.append(principal.team)
    query += " ORDER BY e.name"

    with get_connection() as connection:
        rows = connection.execute(query, parameters).fetchall()
    return [dict(row) for row in rows]


@app.put("/api/leave-balances")
def save_leave_balance(
    request: LeaveBalanceRequest,
    principal: Principal = Depends(get_current_principal),
) -> dict:
    require_roles(principal, ("team_lead", "administrator"))
    enforce_employee_scope(principal, request.employee_id)
    with get_connection() as connection:
        employee = connection.execute(
            "SELECT id FROM employees WHERE id = ?",
            (request.employee_id,),
        ).fetchone()
        if employee is None:
            raise HTTPException(status_code=404, detail="Employee not found.")

        connection.execute(
            """
            INSERT INTO leave_balances (
                employee_id, year, conversion_date,
                remaining_vl, remaining_sl_el,
                remaining_bl, notes,
                entered_by_employee, manual_override, accrual_rate, updated_at
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
            ON CONFLICT(employee_id, year) DO UPDATE SET
                conversion_date = excluded.conversion_date,
                remaining_vl = excluded.remaining_vl,
                remaining_sl_el = excluded.remaining_sl_el,
                remaining_bl = excluded.remaining_bl,
                notes = excluded.notes,
                entered_by_employee = excluded.entered_by_employee,
                manual_override = excluded.manual_override,
                accrual_rate = excluded.accrual_rate,
                updated_at = CURRENT_TIMESTAMP
            """,
            (
                request.employee_id,
                request.year,
                request.conversion_date.isoformat()
                if request.conversion_date
                else None,
                request.remaining_vl,
                request.remaining_sl_el,
                request.remaining_bl,
                request.notes,
                int(request.entered_by_employee),
                int(
                    request.manual_override
                    or any(
                        value is not None
                        for value in (
                            request.remaining_vl,
                            request.remaining_sl_el,
                            request.remaining_bl,
                        )
                    )
                ),
                request.accrual_rate,
            ),
        )
    return {"saved": True}


@app.get("/api/leave-summary")
def leave_calculation_summary(
    year: int = Query(...),
    as_of_date: date | None = None,
    employee_id: int | None = None,
    principal: Principal = Depends(get_current_principal),
) -> list[dict]:
    require_roles(principal, ("employee", "team_lead", "administrator"))
    if employee_id is not None:
        enforce_employee_scope(principal, employee_id)
    elif principal.role == "employee":
        employee_id = principal.employee_id

    if as_of_date is None:
        as_of_date = date.today()

    employee_query = "SELECT id, name, team FROM employees WHERE active = 1"
    parameters: list[object] = []
    if employee_id is not None:
        employee_query += " AND id = ?"
        parameters.append(employee_id)
    employee_query += " ORDER BY name"

    with get_connection() as connection:
        employees = connection.execute(employee_query, parameters).fetchall()
        if principal.role == "team_lead" and employee_id is None:
            employees = [
                employee for employee in employees
                if employee["team"] == principal.team
            ]
        summaries = []

        for employee in employees:
            balance = connection.execute(
                """
                SELECT *
                FROM leave_balances
                WHERE employee_id = ? AND year = ?
                """,
                (employee["id"], year),
            ).fetchone()

            conversion_date = (
                date.fromisoformat(balance["conversion_date"])
                if balance is not None and balance["conversion_date"]
                else None
            )
            accrual_rate = (
                float(balance["accrual_rate"])
                if balance is not None and balance["accrual_rate"] is not None
                else 2.5
            )
            accrued_vl = 0.0
            accrued_sl_el = 0.0
            if as_of_date.year == year:
                accrued_vl = accrual_rate * as_of_date.month
                accrued_sl_el = accrual_rate * as_of_date.month
            elif as_of_date.year > year:
                accrued_vl = accrual_rate * 12
                accrued_sl_el = accrual_rate * 12

            if balance is None:
                vl_base = accrued_vl
                sl_el_base = accrued_sl_el
                bl_base = 1.0
            else:
                vl_base = (
                    float(balance["remaining_vl"])
                    if balance["remaining_vl"] is not None
                    else accrued_vl
                )
                sl_el_base = (
                    float(balance["remaining_sl_el"])
                    if balance["remaining_sl_el"] is not None
                    else accrued_sl_el
                )
                bl_base = float(balance["remaining_bl"]) if balance["remaining_bl"] is not None else 1.0

            activity_query = """
                SELECT activity_date, code
                FROM activities
                WHERE employee_id = ? AND substr(activity_date, 1, 4) = ?
            """
            activity_parameters: list[object] = [employee["id"], str(year)]
            if conversion_date is not None and balance is not None:
                activity_query += " AND activity_date >= ?"
                activity_parameters.append(conversion_date.isoformat())

            activities = connection.execute(
                activity_query,
                activity_parameters,
            ).fetchall()

            used_vl = 0.0
            used_sl_el = 0.0
            used_bl = 0.0
            used_h = 0.0
            for activity in activities:
                code = str(activity["code"]).upper()
                if code == "X":
                    used_vl += 1.0
                elif code == "H":
                    used_h += 0.5
                    used_vl += 0.5
                elif code in ("S", "E"):
                    used_sl_el += 1.0
                elif code == "BL":
                    used_bl += 1.0

            summaries.append(
                {
                    "employee_id": employee["id"],
                    "employee_name": employee["name"],
                    "team": employee["team"],
                    "year": year,
                    "as_of_date": as_of_date.isoformat(),
                    "conversion_date": conversion_date.isoformat() if conversion_date else None,
                    "accrued_vl": accrued_vl,
                    "accrued_sl_el": accrued_sl_el,
                    "vl_base": vl_base,
                    "sl_el_base": sl_el_base,
                    "bl_base": bl_base,
                    "used_vl": used_vl,
                    "used_sl_el": used_sl_el,
                    "used_bl": used_bl,
                    "remaining_vl": vl_base - used_vl,
                    "remaining_sl_el": sl_el_base - used_sl_el,
                    "remaining_bl": bl_base - used_bl,
                    "manual_override": bool(balance and (balance["manual_override"] or balance["remaining_vl"] is not None or balance["remaining_sl_el"] is not None or balance["remaining_bl"] is not None)),
                }
            )

    return summaries


@app.post("/api/holidays")
def create_holiday(
    request: HolidayRequest,
    principal: Principal = Depends(get_current_principal),
) -> dict:
    require_roles(principal, ("administrator",))
    with get_connection() as connection:
        cursor = connection.execute(
            """
            INSERT INTO holidays (
                year, holiday_date, name, kind, code,
                is_working_day, country, affiliate, source, status
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                request.year,
                request.holiday_date.isoformat(),
                request.name,
                request.kind,
                request.code,
                int(request.is_working_day),
                request.country or "",
                request.affiliate,
                request.source,
                request.status,
            ),
        )
    return {"id": cursor.lastrowid}


@app.delete("/api/holidays/{holiday_id}")
def delete_holiday(
    holiday_id: int,
    principal: Principal = Depends(get_current_principal),
) -> dict:
    require_roles(principal, ("administrator",))
    with get_connection() as connection:
        cursor = connection.execute(
            "DELETE FROM holidays WHERE id = ?",
            (holiday_id,),
        )
    if cursor.rowcount == 0:
        raise HTTPException(status_code=404, detail="Holiday not found.")
    return {"deleted": cursor.rowcount}


@app.get("/api/reference/2026/employees")
def list_2026_reference_employees(
    principal: Principal = Depends(get_current_principal),
) -> list[dict]:
    require_roles(principal, ("team_lead", "administrator"))
    with get_connection() as connection:
        rows = connection.execute(
            """
            SELECT id, workbook_row, name
            FROM reference_2026_employees
            ORDER BY workbook_row
            """
        ).fetchall()
    return [dict(row) for row in rows]


@app.get("/api/reference/2026/allocations")
def list_2026_reference_allocations(
    principal: Principal = Depends(get_current_principal),
) -> list[dict]:
    require_roles(principal, ("team_lead", "administrator"))
    with get_connection() as connection:
        rows = connection.execute(
            """
            SELECT e.id, e.workbook_row, e.name,
                   a.unused_2025, a.days_due_2026, a.planned_vl,
                   a.sick_emergency, a.days_remaining, a.planned_percent
            FROM reference_2026_employees e
            JOIN reference_2026_allocations a ON a.employee_id = e.id
            ORDER BY e.workbook_row
            """
        ).fetchall()
    return [dict(row) for row in rows]


@app.get("/api/reference/2026/activities")
def list_2026_reference_activities(
    employee_id: int | None = None,
    principal: Principal = Depends(get_current_principal),
) -> list[dict]:
    require_roles(principal, ("team_lead", "administrator"))
    query = """
        SELECT id, employee_id, activity_date, code, source
        FROM reference_2026_activities
    """
    parameters: list[object] = []
    if employee_id is not None:
        query += " WHERE employee_id = ?"
        parameters.append(employee_id)
    query += " ORDER BY activity_date, employee_id"

    with get_connection() as connection:
        rows = connection.execute(query, parameters).fetchall()
    return [dict(row) for row in rows]


@app.get("/api/reference/2026/leave-summary")
def list_2026_leave_summary(
    principal: Principal = Depends(get_current_principal),
) -> list[dict]:
    require_roles(principal, ("team_lead", "administrator"))
    with get_connection() as connection:
        rows = connection.execute(
            """
            SELECT id, activity_date, day_name, employee_name,
                   leave_type, code
            FROM reference_2026_leave_summary
            ORDER BY activity_date, employee_name
            """
        ).fetchall()
    return [dict(row) for row in rows]


SUMMARY_TYPE_CODES = {
    "Vacation Leave": "X",
    "Philippine Holiday": "P",
    "PH Holiday": "P",
    "Emergency Leave": "E",
    "Half-Day Leave": "H",
    "Sick Leave": "S",
    "Birthday Leave": "BL",
    "Training": "T",
    "Internal Training": "I",
    "Affiliate Holiday": "L",
}


@app.get("/api/reference/2026/reconciliation")
def reconcile_2026_reference(
    principal: Principal = Depends(get_current_principal),
) -> dict:
    require_roles(principal, ("team_lead", "administrator"))
    with get_connection() as connection:
        grid_rows = connection.execute(
            """
            SELECT e.name, a.activity_date, UPPER(TRIM(a.code)) AS code
            FROM reference_2026_activities a
            JOIN reference_2026_employees e ON e.id = a.employee_id
            """
        ).fetchall()
        summary_rows = connection.execute(
            """
            SELECT activity_date, employee_name, leave_type
            FROM reference_2026_leave_summary
            """
        ).fetchall()

    grid = {
        (row["name"], row["activity_date"], str(row["code"]).upper())
        for row in grid_rows
    }

    summary = set()
    unmapped_summary_types = set()
    for row in summary_rows:
        code = SUMMARY_TYPE_CODES.get(str(row["leave_type"]).strip())
        if code is None:
            unmapped_summary_types.add(str(row["leave_type"]).strip())
            continue
        summary.add(
            (
                str(row["employee_name"]).strip(),
                str(row["activity_date"])[:10],
                code,
            )
        )

    matched = grid & summary

    grid_by_position = {(name, activity_date): code for name, activity_date, code in grid}
    summary_by_position = {(name, activity_date): code for name, activity_date, code in summary}

    code_mismatches = []
    mismatch_positions = set(grid_by_position) & set(summary_by_position)
    for name, activity_date in mismatch_positions:
        grid_code = grid_by_position[(name, activity_date)]
        summary_code = summary_by_position[(name, activity_date)]
        if grid_code != summary_code:
            code_mismatches.append(
                {
                    "employee_name": name,
                    "activity_date": activity_date,
                    "grid_code": grid_code,
                    "leave_summary_code": summary_code,
                }
            )

    mismatch_positions_with_different_codes = {
        (item["employee_name"], item["activity_date"])
        for item in code_mismatches
    }
    summary_only = sorted(
        (
            item
            for item in summary
            if item not in matched
            and (item[0], item[1]) not in mismatch_positions_with_different_codes
        )
    )
    grid_only = sorted(
        (
            item
            for item in grid
            if item not in matched
            and (item[0], item[1]) not in mismatch_positions_with_different_codes
        )
    )

    def serialize(items):
        return [
            {
                "employee_name": name,
                "activity_date": activity_date,
                "code": code,
            }
            for name, activity_date, code in items
        ]

    return {
        "authority": "LeaveSummary primary; grid audit",
        "grid_primary_source": "2026 workbook grid",
        "leave_summary_primary_source": "2026 workbook LeaveSummary",
        "normalization_note": (
            "Comparison normalizes P/PH Holiday only; 2026 source values "
            "remain unchanged."
        ),
        "counts": {
            "grid_records": len(grid),
            "leave_summary_records": len(summary),
            "matched": len(matched),
            "code_mismatches": len(code_mismatches),
            "leave_summary_only": len(summary_only),
            "grid_only": len(grid_only),
        },
        "code_mismatches": sorted(
            code_mismatches,
            key=lambda item: (item["activity_date"], item["employee_name"]),
        ),
        "leave_summary_only": serialize(summary_only),
        "grid_only": serialize(grid_only),
        "unmapped_summary_types": sorted(unmapped_summary_types),
    }


@app.get("/api/activities")
def list_activities(
    year: int = Query(...),
    employee_id: int | None = None,
    principal: Principal = Depends(get_current_principal),
) -> list[dict]:
    require_roles(principal, ("employee", "team_lead", "administrator"))
    if employee_id is not None:
        enforce_employee_scope(principal, employee_id)
    elif principal.role == "employee":
        employee_id = principal.employee_id

    query = """
        SELECT id, employee_id, activity_date, code, source
        FROM activities
        WHERE substr(activity_date, 1, 4) = ?
    """
    parameters: list[object] = [str(year)]

    if employee_id is not None:
        query += " AND employee_id = ?"
        parameters.append(employee_id)

    query += " ORDER BY activity_date, employee_id"

    with get_connection() as connection:
        rows = connection.execute(query, parameters).fetchall()

    results = [dict(row) for row in rows]
    if principal.role == "team_lead":
        results = [
            row for row in results
            if employee_team(row["employee_id"]) == principal.team
        ]
    return results


@app.get("/api/activities/overlaps")
def list_activity_overlaps(
    year: int = Query(...),
    minimum_employees: int = Query(2, ge=2),
    principal: Principal = Depends(get_current_principal),
) -> list[dict]:
    require_roles(principal, ("employee", "team_lead", "administrator"))
    leave_codes = ("X", "H", "S", "E", "BL")
    placeholders = ",".join("?" for _ in leave_codes)

    query = f"""
        SELECT a.activity_date,
               e.id AS employee_id,
               e.name AS employee_name,
               UPPER(TRIM(a.code)) AS code
        FROM activities a
        JOIN employees e ON e.id = a.employee_id
        WHERE substr(a.activity_date, 1, 4) = ?
          AND UPPER(TRIM(a.code)) IN ({placeholders})
        ORDER BY a.activity_date, e.name
    """
    parameters: list[object] = [str(year), *leave_codes]

    with get_connection() as connection:
        rows = connection.execute(query, parameters).fetchall()

    grouped: dict[str, list[dict]] = {}
    for row in rows:
        grouped.setdefault(row["activity_date"], []).append(dict(row))

    overlaps = []
    for activity_date, entries in sorted(grouped.items()):
        if principal.role == "employee":
            entries = [
                entry for entry in entries
                if entry["employee_id"] == principal.employee_id
            ]
            if len(entries) == 0:
                continue
        elif principal.role == "team_lead":
            entries = [
                entry for entry in entries
                if employee_team(entry["employee_id"]) == principal.team
            ]
        unique_employees = {
            entry["employee_id"]: entry["employee_name"]
            for entry in entries
        }
        if len(unique_employees) < minimum_employees:
            continue

        overlaps.append(
            {
                "activity_date": activity_date,
                "employee_count": len(unique_employees),
                "employees": [
                    {
                        "employee_id": employee_id,
                        "employee_name": employee_name,
                        "codes": sorted(
                            {
                                entry["code"]
                                for entry in entries
                                if entry["employee_id"] == employee_id
                            }
                        ),
                    }
                    for employee_id, employee_name in unique_employees.items()
                ],
            }
        )

    return overlaps


@app.post("/api/activities/range")
def save_activity_range(
    request: ActivityRangeRequest,
    principal: Principal = Depends(get_current_principal),
) -> dict:
    require_roles(principal, ("employee", "team_lead", "administrator"))
    enforce_employee_scope(principal, request.employee_id)
    if request.end_date < request.start_date:
        raise HTTPException(status_code=400, detail="End date cannot precede start date.")

    with get_connection() as connection:
        employee = connection.execute(
            "SELECT id FROM employees WHERE id = ?",
            (request.employee_id,),
        ).fetchone()
        if employee is None:
            raise HTTPException(status_code=404, detail="Employee not found.")

        records = [
            (request.employee_id, activity_date.isoformat(), request.code, request.source)
            for activity_date in dates_between(request.start_date, request.end_date)
        ]

        connection.executemany(
            """
            INSERT INTO activities (employee_id, activity_date, code, source)
            VALUES (?, ?, ?, ?)
            ON CONFLICT(employee_id, activity_date)
            DO UPDATE SET code = excluded.code, source = excluded.source
            """,
            records,
        )

    return {"saved": len(records)}


@app.delete("/api/activities/range")
def delete_activity_range(
    request: ActivityRangeRequest,
    principal: Principal = Depends(get_current_principal),
) -> dict:
    require_roles(principal, ("employee", "team_lead", "administrator"))
    enforce_employee_scope(principal, request.employee_id)
    if request.end_date < request.start_date:
        raise HTTPException(status_code=400, detail="End date cannot precede start date.")

    with get_connection() as connection:
        deleted = 0
        for activity_date in dates_between(request.start_date, request.end_date):
            cursor = connection.execute(
                """
                DELETE FROM activities
                WHERE employee_id = ? AND activity_date = ?
                """,
                (request.employee_id, activity_date.isoformat()),
            )
            deleted += cursor.rowcount

    return {"deleted": deleted}