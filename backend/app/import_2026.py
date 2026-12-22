import sys
from datetime import date
from pathlib import Path

import openpyxl

from .database import DATABASE_PATH, get_connection, initialize_database


MONTH_NUMBERS = {
    "January": 1,
    "February": 2,
    "March": 3,
    "April": 4,
    "May": 5,
    "June": 6,
    "July": 7,
    "August": 8,
    "September": 9,
    "October": 10,
    "November": 11,
    "December": 12,
}

TYPE_TO_CODE = {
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


def calendar_dates(sheet) -> list[tuple[int, date]]:
    month = None
    dates = []
    for column in range(9, 374):
        month_header = sheet.cell(2, column).value
        if month_header in MONTH_NUMBERS:
            month = MONTH_NUMBERS[month_header]
        day = sheet.cell(3, column).value
        if month is not None and day is not None:
            dates.append((column, date(2026, month, int(day))))
    return dates


def numeric(value):
    if isinstance(value, (int, float)):
        return float(value)
    return None


def parse_summary_date(value) -> str:
    if isinstance(value, date):
        return value.isoformat()
    if isinstance(value, str):
        return value[:10]
    return str(value)[:10]


def main(workbook_path: Path) -> None:
    if not workbook_path.exists():
        raise FileNotFoundError(workbook_path)

    formula_workbook = openpyxl.load_workbook(workbook_path, data_only=False)
    value_workbook = openpyxl.load_workbook(workbook_path, data_only=True)
    planner = formula_workbook["2026"]
    value_planner = value_workbook["2026"]
    summary = formula_workbook["LeaveSummary"]
    dates = calendar_dates(planner)

    if len(dates) != 365:
        raise ValueError(f"Expected 365 calendar columns, found {len(dates)}")

    initialize_database()

    with get_connection() as connection:
        connection.execute("PRAGMA foreign_keys = ON")
        connection.execute("DELETE FROM reference_2026_leave_summary")
        connection.execute("DELETE FROM reference_2026_activities")
        connection.execute("DELETE FROM reference_2026_allocations")
        connection.execute("DELETE FROM reference_2026_employees")

        employee_ids = {}
        for row in range(4, 17):
            name = planner.cell(row, 2).value
            if not isinstance(name, str) or not name.strip():
                continue

            cursor = connection.execute(
                """
                INSERT INTO reference_2026_employees (workbook_row, name)
                VALUES (?, ?)
                """,
                (row, name.strip()),
            )
            employee_id = cursor.lastrowid
            employee_ids[row] = employee_id

            allocations = [
                numeric(value_planner.cell(row, column).value)
                for column in range(3, 9)
            ]
            connection.execute(
                """
                INSERT INTO reference_2026_allocations (
                    employee_id,
                    unused_2025,
                    days_due_2026,
                    planned_vl,
                    sick_emergency,
                    days_remaining,
                    planned_percent
                )
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (employee_id, *allocations),
            )

            activity_records = []
            for column, activity_date in dates:
                code = planner.cell(row, column).value
                if code is None:
                    continue
                code = str(code).strip().upper()
                if code:
                    activity_records.append(
                        (employee_id, activity_date.isoformat(), code)
                    )

            connection.executemany(
                """
                INSERT INTO reference_2026_activities (
                    employee_id,
                    activity_date,
                    code
                )
                VALUES (?, ?, ?)
                """,
                activity_records,
            )

        summary_records = []
        for row in range(2, summary.max_row + 1):
            raw_date = summary.cell(row, 1).value
            if raw_date is None:
                continue
            day_name = summary.cell(row, 2).value
            employee_name = summary.cell(row, 3).value
            leave_type = summary.cell(row, 4).value
            code = TYPE_TO_CODE.get(str(leave_type).strip())
            summary_records.append(
                (
                    parse_summary_date(raw_date),
                    str(day_name).strip() if day_name is not None else None,
                    str(employee_name).strip()
                    if employee_name is not None
                    else "",
                    str(leave_type).strip()
                    if leave_type is not None
                    else "",
                    code,
                )
            )

        connection.executemany(
            """
            INSERT INTO reference_2026_leave_summary (
                activity_date,
                day_name,
                employee_name,
                leave_type,
                code
            )
            VALUES (?, ?, ?, ?, ?)
            """,
            summary_records,
        )

    print(f"Imported workbook: {workbook_path}")
    print(f"Database: {DATABASE_PATH}")
    print(f"Reference employees: {len(employee_ids)}")
    print(f"Calendar date columns: {len(dates)}")
    print(f"LeaveSummary rows: {len(summary_records)}")


if __name__ == "__main__":
    default_path = (
        Path.home()
        / "Downloads"
        / "RBS DataTech Team 2026 Planner.xlsx"
    )
    workbook_path = Path(sys.argv[1]) if len(sys.argv) > 1 else default_path
    main(workbook_path)
