import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

os.environ["APP_ENV"] = "development"
os.environ["ALLOW_DEV_AUTH"] = "true"

from fastapi.testclient import TestClient

from app.main import app


client = TestClient(app)


def dev_headers(identity="Bacani, Karl Jade", role="employee"):
    return {
        "X-Dev-Identity": identity,
        "X-Dev-Role": role,
    }


def test_requires_authentication():
    response = client.get("/api/employees")
    assert response.status_code == 401


def test_employee_cannot_modify_another_employee_activity():
    response = client.post(
        "/api/activities/range",
        headers=dev_headers(role="employee"),
        json={
            "employee_id": 6,
            "start_date": "2027-05-10",
            "end_date": "2027-05-10",
            "code": "X",
            "source": "test",
        },
    )
    assert response.status_code == 403


def test_employee_can_modify_own_activity():
    response = client.post(
        "/api/activities/range",
        headers=dev_headers(role="employee"),
        json={
            "employee_id": 5,
            "start_date": "2027-05-10",
            "end_date": "2027-05-10",
            "code": "X",
            "source": "test",
        },
    )
    assert response.status_code in (200, 201)


def test_team_lead_can_modify_team_leave_balance():
    response = client.put(
        "/api/leave-balances",
        headers=dev_headers(role="team_lead"),
        json={
            "employee_id": 5,
            "year": 2027,
            "remaining_vl": 5,
        },
    )
    assert response.status_code in (200, 201)


def test_administrator_can_manage_holiday():
    response = client.post(
        "/api/holidays",
        headers=dev_headers(role="administrator"),
        json={
            "year": 2027,
            "holiday_date": "2027-09-15",
            "name": "Authorization test holiday",
            "kind": "Affiliate holiday",
            "code": "L",
            "is_working_day": False,
            "country": "Test",
            "affiliate": "Test",
            "source": "test",
            "status": "test",
        },
    )
    assert response.status_code in (200, 201)

    created = response.json()
    delete_response = client.delete(
        f"/api/holidays/{created['id']}",
        headers=dev_headers(role="administrator"),
    )
    assert delete_response.status_code == 200


def test_employee_cannot_read_another_leave_balance():
    response = client.get(
        "/api/leave-balances?year=2027&employee_id=6",
        headers=dev_headers(role="employee"),
    )
    assert response.status_code == 403
