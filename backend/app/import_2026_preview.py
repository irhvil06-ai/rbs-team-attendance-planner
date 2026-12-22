import calendar
from collections import Counter
from datetime import date
from pathlib import Path

import openpyxl


WORKBOOK_PATH = (
    Path.home()
    / "Downloads"
    / "RBS DataTech Team 2026 Planner.xlsx"
)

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

ACTIVITY_TYPE_TO_CODE = {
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


def main() -> None:
    if not WORKBOOK_PATH.exists():
        raise FileNotFoundError(WORKBOOK_PATH)

    workbook = openpyxl.load_workbook(WORKBOOK_PATH, data_only=False)
    data_workbook = openpyxl.load_workbook(WORKBOOK_PATH, data_only=True)
    planner = workbook["2026"]
    data_planner = data_workbook["2026"]
    summary = workbook["LeaveSummary"]

    dates = calendar_dates(planner)
    print(f"Workbook: {WORKBOOK_PATH}")
    print(f"Calendar date columns: {len(dates)}")
    print(f"Calendar range: {dates[0][1]} to {dates[-1][1]}")

    employees = []
    grid_codes = Counter()
    for row in range(4, planner.max_row + 1):
        name = planner.cell(row, 2).value
        if not isinstance(name, str) or not name.strip():
            if row >= 17:
                break
            continue

        employees.append((row, name))
        allocations = [
            data_planner.cell(row, column).value
            for column in range(3, 9)
        ]
        print(
            f"Employee row {row}: {name} | "
            f"allocations C:H={allocations}"
        )

        for column, _ in dates:
            code = planner.cell(row, column).value
            if code is not None:
                grid_codes[str(code).strip().upper()] += 1

    print(f"Employee count: {len(employees)}")
    print(f"Grid activity code counts: {dict(sorted(grid_codes.items()))}")

    summary_names = set()
    summary_types = Counter()
    summary_rows = 0
    for row in range(2, summary.max_row + 1):
        summary_date = summary.cell(row, 1).value
        name = summary.cell(row, 3).value
        leave_type = summary.cell(row, 4).value
        if summary_date is None:
            continue
        summary_rows += 1
        if isinstance(name, str):
            summary_names.add(name)
        if isinstance(leave_type, str):
            summary_types[leave_type] += 1

    grid_names = {name for _, name in employees}
    print(f"LeaveSummary rows: {summary_rows}")
    print(f"LeaveSummary names: {len(summary_names)}")
    print(f"LeaveSummary types: {dict(sorted(summary_types.items()))}")
    print(f"Names in summary but not grid: {sorted(summary_names - grid_names)}")
    print(f"Names in grid but not summary: {sorted(grid_names - summary_names)}")

    unmapped = sorted(set(summary_types) - set(ACTIVITY_TYPE_TO_CODE))
    print(f"LeaveSummary types not mapped: {unmapped}")


if __name__ == "__main__":
    main()
