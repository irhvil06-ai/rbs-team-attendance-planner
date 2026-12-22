from pathlib import Path

import openpyxl

from .database import get_connection, initialize_database


DEFAULT_WORKBOOK = (
    Path.home()
    / "Downloads"
    / "RBS DataTech Team 2026 Planner.xlsx"
)

SYNTHETIC_EMPLOYEE_NAMES = {
    "Amelia Santos",
    "Ben Cruz",
    "Chloe Reyes",
    "Daniel Mendoza",
}


def numeric(value):
    if isinstance(value, (int, float)):
        return float(value)
    return None


def main(workbook_path: Path = DEFAULT_WORKBOOK) -> None:
    if not workbook_path.exists():
        raise FileNotFoundError(workbook_path)

    workbook = openpyxl.load_workbook(workbook_path, data_only=True)
    planner = workbook["2026"]

    initialize_database()

    with get_connection() as connection:
        synthetic_placeholders = [
            row["id"]
            for row in connection.execute(
                """
                SELECT id
                FROM employees
                WHERE name IN (?, ?, ?, ?)
                """,
                tuple(sorted(SYNTHETIC_EMPLOYEE_NAMES)),
            ).fetchall()
        ]
        connection.executemany(
            "UPDATE employees SET active = 0 WHERE id = ?",
            [(employee_id,) for employee_id in synthetic_placeholders],
        )

        seeded = 0
        balance_review = 0
        for row in range(4, 17):
            name = planner.cell(row, 2).value
            if not isinstance(name, str) or not name.strip():
                continue
            name = name.strip()

            existing = connection.execute(
                "SELECT id FROM employees WHERE name = ?",
                (name,),
            ).fetchone()

            if existing is None:
                cursor = connection.execute(
                    """
                    INSERT INTO employees (name, team, role, active)
                    VALUES (?, 'DataTech', 'employee', 1)
                    """,
                    (name,),
                )
                employee_id = cursor.lastrowid
            else:
                employee_id = existing["id"]
                connection.execute(
                    """
                    UPDATE employees
                    SET team = 'DataTech', active = 1
                    WHERE id = ?
                    """,
                    (employee_id,),
                )

            seeded += 1
            suggested_vl = numeric(planner.cell(row, 7).value)

            if suggested_vl is not None:
                connection.execute(
                    """
                    INSERT INTO leave_balances (
                        employee_id, year, conversion_date,
                        remaining_vl, remaining_sl_el, remaining_bl,
                        notes, entered_by_employee, manual_override,
                        accrual_rate, updated_at
                    )
                    VALUES (?, 2027, NULL, ?, NULL, 1,
                            'Suggested 2027 opening balance based on 2026 workbook remaining; review required',
                            1, 1, 2.5, CURRENT_TIMESTAMP)
                    ON CONFLICT(employee_id, year) DO NOTHING
                    """,
                    (employee_id, suggested_vl),
                )
                balance_review += 1

    print(f"Workbook: {workbook_path}")
    print(f"Operational 2027 employees active/seeded: {seeded}")
    print(
        "Suggested 2027 leave balances inserted for review: "
        f"{balance_review}"
    )


if __name__ == "__main__":
    main()
