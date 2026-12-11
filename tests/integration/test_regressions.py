"""Regression tests for bugs found in the code review (each one failed before the fix)."""

import io

import pytest

from app import create_app
from app.extensions import db
from app.models.customer import Customer

FULL = (
    "external_id,name,email,tenure_months,monthly_charges,contract_type,is_active,churned_at,gender,partner,plan\n"
    "X1,Ann,ann@x.com,10,50,month-to-month,false,2024-01-01,Female,Yes,Fiber optic\n"
)
PARTIAL = "external_id,name,email,tenure_months,monthly_charges,contract_type\nX1,Ann,ann@x.com,11,55,month-to-month\n"


def _upload(client, headers, csv, mode):
    data = {"file": (io.BytesIO(csv.encode()), "a.csv"), "mode": mode, "score_after": "false"}
    return client.post("/imports", headers=headers, content_type="multipart/form-data", data=data)


def test_partial_update_csv_keeps_profile_and_churn_status(client, admin_headers, app):
    assert _upload(client, admin_headers, FULL, "skip").status_code == 202
    assert _upload(client, admin_headers, PARTIAL, "update").status_code == 202
    with app.app_context():
        c = db.session.scalar(db.select(Customer).where(Customer.external_id == "X1"))
        assert (c.tenure_months, c.monthly_charges) == (11, 55.0)  # supplied columns ARE updated
        assert c.is_active is False and c.churned_at is not None  # not re-activated
        assert (c.gender, c.partner, c.plan) == ("Female", "Yes", "Fiber optic")  # profile not wiped


def test_update_csv_can_still_reactivate_explicitly(client, admin_headers, app):
    _upload(client, admin_headers, FULL, "skip")
    csv = (
        "external_id,name,email,tenure_months,monthly_charges,contract_type,is_active\n"
        "X1,Ann,ann@x.com,10,50,month-to-month,true\n"
    )
    _upload(client, admin_headers, csv, "update")
    with app.app_context():
        assert db.session.scalar(db.select(Customer.is_active).where(Customer.external_id == "X1")) is True


@pytest.mark.parametrize("scope", ["all", "active"])
def test_batch_scoring_skips_churned_customers(client, admin_headers, make_customer, mocked_predict, scope):
    make_customer()
    gone = make_customer()
    client.put(f"/customers/{gone['id']}", json={"is_active": False}, headers=admin_headers)
    body = client.post("/predict/batch", json={"scope": scope, "limit": 50}, headers=admin_headers).get_json()
    assert body["scored"] == 1
    total = client.get(f"/predictions?customer_id={gone['id']}", headers=admin_headers).get_json()["total"]
    assert total == 0


def test_unknown_environment_name_is_rejected():
    with pytest.raises(RuntimeError, match="Unknown FLASK_ENV"):
        create_app("prod")


def test_oversized_upload_is_rejected(app, client, admin_headers):
    app.config["MAX_CONTENT_LENGTH"] = 200
    try:
        resp = _upload(client, admin_headers, "a,b\n" + "x,y\n" * 500, "skip")
        assert resp.status_code == 413
    finally:
        app.config["MAX_CONTENT_LENGTH"] = 50 * 1024 * 1024


def test_failed_import_message_mentions_saved_rows(app):
    from app.models.import_job import ImportJob
    from app.services.import_service import ImportService

    job = ImportJob(filename="a.csv", mode="skip", score_after=True, created_count=5, updated_count=2)
    msg = ImportService._failure_message(job, "boom")
    assert "boom" in msg and "7" in msg and "already saved" in msg


def test_development_mode_prints_the_server_url():
    """Without this, `flask run` showed only 'Debug mode: off' and looked frozen."""
    import logging

    create_app("development")
    assert logging.getLogger("werkzeug").level == logging.INFO
    create_app("testing")
    assert logging.getLogger("werkzeug").level == logging.WARNING
