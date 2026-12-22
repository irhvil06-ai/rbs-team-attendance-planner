import sqlite3
from pathlib import Path

DATABASE_PATH = Path(__file__).resolve().parent.parent / "app.db"


def get_connection() -> sqlite3.Connection:
    connection = sqlite3.connect(DATABASE_PATH)
    connection.row_factory = sqlite3.Row
    return connection


def initialize_database() -> None:
    with get_connection() as connection:
        connection.execute("PRAGMA foreign_keys = ON")

        connection.execute(
            """
            CREATE TABLE IF NOT EXISTS employees (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL UNIQUE,
                team TEXT NOT NULL,
                role TEXT NOT NULL DEFAULT 'employee',
                active INTEGER NOT NULL DEFAULT 1
            )
            """
        )

        employee_columns = {
            row["name"]
            for row in connection.execute("PRAGMA table_info(employees)").fetchall()
        }
        if "role" not in employee_columns:
            connection.execute(
                "ALTER TABLE employees ADD COLUMN role TEXT NOT NULL DEFAULT 'employee'"
            )
        if "job_title" not in employee_columns:
            connection.execute(
                "ALTER TABLE employees ADD COLUMN job_title TEXT"
            )
        if "entra_object_id" not in employee_columns:
            connection.execute(
                "ALTER TABLE employees ADD COLUMN entra_object_id TEXT"
            )
        if "entra_upn" not in employee_columns:
            connection.execute(
                "ALTER TABLE employees ADD COLUMN entra_upn TEXT"
            )

        title_updates = {
            "Pontigon, Jhoanna": "Data and Application Specialist",
            "Delos Santos, Kyle": "Data and Application Specialist",
            "Villanueva, Ilaine": "Data Tech Team Lead",
        }
        for name, job_title in title_updates.items():
            connection.execute(
                "UPDATE employees SET job_title = ? WHERE name = ?",
                (job_title, name),
            )

        if connection.execute(
            "SELECT COUNT(*) FROM employees"
        ).fetchone()[0] == 0:
            connection.executemany(
                """
                INSERT INTO employees (name, team, role, active)
                VALUES (?, ?, 'employee', 1)
                """,
                [
                    ("Amelia Santos", "DataTech"),
                    ("Ben Cruz", "DataTech"),
                    ("Chloe Reyes", "DataTech"),
                    ("Daniel Mendoza", "DataTech"),
                ],
            )

        connection.execute(
            """
            CREATE TABLE IF NOT EXISTS activities (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                employee_id INTEGER NOT NULL,
                activity_date TEXT NOT NULL,
                code TEXT NOT NULL,
                source TEXT NOT NULL DEFAULT 'planner',
                FOREIGN KEY (employee_id) REFERENCES employees(id),
                UNIQUE(employee_id, activity_date)
            )
            """
        )

        connection.execute(
            """
            CREATE TABLE IF NOT EXISTS reference_2026_employees (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                workbook_row INTEGER NOT NULL,
                name TEXT NOT NULL UNIQUE
            )
            """
        )

        connection.execute(
            """
            CREATE TABLE IF NOT EXISTS reference_2026_allocations (
                employee_id INTEGER PRIMARY KEY,
                unused_2025 REAL,
                days_due_2026 REAL,
                planned_vl REAL,
                sick_emergency REAL,
                days_remaining REAL,
                planned_percent REAL,
                FOREIGN KEY (employee_id)
                    REFERENCES reference_2026_employees(id)
            )
            """
        )

        connection.execute(
            """
            CREATE TABLE IF NOT EXISTS reference_2026_activities (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                employee_id INTEGER NOT NULL,
                activity_date TEXT NOT NULL,
                code TEXT NOT NULL,
                source TEXT NOT NULL DEFAULT '2026 workbook grid',
                FOREIGN KEY (employee_id)
                    REFERENCES reference_2026_employees(id),
                UNIQUE(employee_id, activity_date)
            )
            """
        )

        connection.execute(
            """
            CREATE TABLE IF NOT EXISTS reference_2026_leave_summary (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                activity_date TEXT NOT NULL,
                day_name TEXT,
                employee_name TEXT NOT NULL,
                leave_type TEXT NOT NULL,
                code TEXT
            )
            """
        )

        connection.execute(
            """
            CREATE TABLE IF NOT EXISTS holidays (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                year INTEGER NOT NULL,
                holiday_date TEXT NOT NULL,
                name TEXT NOT NULL,
                kind TEXT NOT NULL,
                code TEXT,
                is_working_day INTEGER NOT NULL DEFAULT 0,
                country TEXT NOT NULL DEFAULT 'Philippines',
                affiliate TEXT,
                source TEXT NOT NULL,
                status TEXT NOT NULL DEFAULT 'verify final proclamation',
                UNIQUE(year, holiday_date, name)
            )
            """
        )

        holiday_columns = {
            row["name"]
            for row in connection.execute("PRAGMA table_info(holidays)").fetchall()
        }
        if "affiliate" not in holiday_columns:
            connection.execute("ALTER TABLE holidays ADD COLUMN affiliate TEXT")

        connection.execute(
            """
            CREATE TABLE IF NOT EXISTS leave_balances (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                employee_id INTEGER NOT NULL,
                year INTEGER NOT NULL,
                conversion_date TEXT,
                remaining_vl REAL,
                remaining_sl_el REAL,
                remaining_bl REAL,
                notes TEXT,
                entered_by_employee INTEGER NOT NULL DEFAULT 1,
                updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (employee_id) REFERENCES employees(id),
                UNIQUE(employee_id, year)
            )
            """
        )

        balance_columns = {
            row["name"]
            for row in connection.execute(
                "PRAGMA table_info(leave_balances)"
            ).fetchall()
        }
        if "manual_override" not in balance_columns:
            connection.execute(
                "ALTER TABLE leave_balances ADD COLUMN manual_override INTEGER NOT NULL DEFAULT 0"
            )
        if "accrual_rate" not in balance_columns:
            connection.execute(
                "ALTER TABLE leave_balances ADD COLUMN accrual_rate REAL NOT NULL DEFAULT 2.5"
            )

        connection.execute(
            """
            CREATE TABLE IF NOT EXISTS leave_balance_audit (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                employee_id INTEGER NOT NULL,
                year INTEGER NOT NULL,
                field_name TEXT NOT NULL,
                old_value REAL,
                new_value REAL,
                source TEXT NOT NULL,
                changed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
            )
            """
        )

        leave_balance_columns = {
            row["name"]
            for row in connection.execute(
                "PRAGMA table_info(leave_balances)"
            ).fetchall()
        }
        if "remaining_sl_el" not in leave_balance_columns:
            connection.execute(
                "ALTER TABLE leave_balances ADD COLUMN remaining_sl_el REAL"
            )
            if "remaining_sl" in leave_balance_columns or "remaining_el" in leave_balance_columns:
                connection.execute(
                    """
                    UPDATE leave_balances
                    SET remaining_sl_el = COALESCE(remaining_sl, 0)
                        + COALESCE(remaining_el, 0)
                    """
                )

        holidays_2027 = [
            (2027, "2027-01-01", "New Year's Day", "Regular holiday", "P", 0, "Philippines", "Attached 2027 holiday schedule", "verify final proclamation"),
            (2027, "2027-03-25", "Maundy Thursday", "Regular holiday", "P", 0, "Philippines", "Attached 2027 holiday schedule", "verify final proclamation"),
            (2027, "2027-03-26", "Good Friday", "Regular holiday", "P", 0, "Philippines", "Attached 2027 holiday schedule", "verify final proclamation"),
            (2027, "2027-03-27", "Black Saturday", "Special non-working day", "P", 0, "Philippines", "Attached 2027 holiday schedule", "verify final proclamation"),
            (2027, "2027-04-09", "Araw ng Kagitingan", "Regular holiday", "P", 0, "Philippines", "Attached 2027 holiday schedule", "verify final proclamation"),
            (2027, "2027-05-01", "Labor Day", "Regular holiday", "P", 0, "Philippines", "Attached 2027 holiday schedule", "verify final proclamation"),
            (2027, "2027-06-12", "Independence Day", "Regular holiday", "P", 0, "Philippines", "Attached 2027 holiday schedule", "verify final proclamation"),
            (2027, "2027-08-21", "Ninoy Aquino Day", "Special non-working day", "P", 0, "Philippines", "Attached 2027 holiday schedule", "verify final proclamation"),
            (2027, "2027-08-30", "National Heroes Day", "Regular holiday", "P", 0, "Philippines", "Attached 2027 holiday schedule", "verify final proclamation"),
            (2027, "2027-11-01", "All Saints' Day", "Special non-working day", "P", 0, "Philippines", "Attached 2027 holiday schedule", "verify final proclamation"),
            (2027, "2027-11-02", "All Souls' Day", "Special non-working day", "P", 0, "Philippines", "Attached 2027 holiday schedule", "verify final proclamation"),
            (2027, "2027-11-30", "Bonifacio Day", "Regular holiday", "P", 0, "Philippines", "Attached 2027 holiday schedule", "verify final proclamation"),
            (2027, "2027-12-08", "Feast of the Immaculate Conception", "Special non-working day", "P", 0, "Philippines", "Attached 2027 holiday schedule", "verify final proclamation"),
            (2027, "2027-12-24", "Christmas Eve", "Special non-working day", "P", 0, "Philippines", "Attached 2027 holiday schedule", "verify final proclamation"),
            (2027, "2027-12-25", "Christmas Day", "Regular holiday", "P", 0, "Philippines", "Attached 2027 holiday schedule", "verify final proclamation"),
            (2027, "2027-12-30", "Rizal Day", "Regular holiday", "P", 0, "Philippines", "Attached 2027 holiday schedule", "verify final proclamation"),
            (2027, "2027-12-31", "Last Day of the Year", "Special non-working day", "P", 0, "Philippines", "Attached 2027 holiday schedule", "verify final proclamation"),
            (2027, "2027-02-06", "Chinese New Year", "Special non-working day", "P", 0, "Philippines", "Attached 2027 holiday schedule", "verify final proclamation"),
            (2027, "2027-02-25", "EDSA People Power Revolution Anniversary", "Special working day", None, 1, "Philippines", "Attached 2027 holiday schedule", "verify final proclamation"),
        ]

        connection.executemany(
            """
            INSERT INTO holidays (
                year, holiday_date, name, kind, code,
                is_working_day, country, source, status
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(year, holiday_date, name) DO UPDATE SET
                kind = excluded.kind,
                code = excluded.code,
                is_working_day = excluded.is_working_day,
                country = excluded.country,
                source = excluded.source,
                status = excluded.status
            """,
            holidays_2027,
        )
