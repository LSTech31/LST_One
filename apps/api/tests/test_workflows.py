from __future__ import annotations

from fastapi.testclient import TestClient


def _auth_headers(client: TestClient) -> dict[str, str]:
    resp = client.post(
        "/api/v1/auth/register",
        json={
            "organization_name": "Integrated ERP Co",
            "base_currency": "USD",
            "timezone": "UTC",
            "full_name": "ERP Owner",
            "email": "erp@integrated.test",
            "password": "StrongPassword123!",
        },
    )
    assert resp.status_code == 201, resp.text
    return {"Authorization": f"Bearer {resp.json()['access_token']}"}


def test_double_entry_accounting_invariants(client: TestClient):
    h = _auth_headers(client)
    accts = client.post("/api/v1/finance/accounts/seed-defaults", headers=h)
    assert accts.status_code == 200
    by_code = {a["code"]: a["id"] for a in accts.json()}

    # Unbalanced journal cannot be posted
    bad = client.post(
        "/api/v1/finance/journals",
        headers=h,
        json={
            "entry_date": "2026-12-01",
            "description": "Unbalanced test",
            "lines": [
                {"account_id": by_code["1000"], "debit": "100.00", "credit": "0"},
                {"account_id": by_code["3000"], "debit": "0", "credit": "90.00"},
            ],
        },
    )
    assert bad.status_code == 201
    bad_id = bad.json()["id"]
    post_bad = client.post(f"/api/v1/finance/journals/{bad_id}/post", headers=h)
    assert post_bad.status_code == 422
    assert post_bad.json()["error"]["code"] == "UNBALANCED_JOURNAL"

    # Balanced journal posts and becomes immutable
    good = client.post(
        "/api/v1/finance/journals",
        headers=h,
        json={
            "entry_date": "2026-12-01",
            "description": "Owner capital injection",
            "lines": [
                {"account_id": by_code["1000"], "debit": "1000.00", "credit": "0"},
                {"account_id": by_code["3000"], "debit": "0", "credit": "1000.00"},
            ],
        },
    )
    assert good.status_code == 201
    good_id = good.json()["id"]
    posted = client.post(f"/api/v1/finance/journals/{good_id}/post", headers=h)
    assert posted.status_code == 200
    assert posted.json()["status"] == "posted"

    # Double-posting rejected
    assert client.post(f"/api/v1/finance/journals/{good_id}/post", headers=h).status_code == 422

    # Trial balance balances
    tb = client.get("/api/v1/finance/reports/trial-balance", headers=h)
    assert tb.status_code == 200
    assert tb.json()["is_balanced"] is True

    # Reversal creates posted offsetting entry
    rev = client.post(f"/api/v1/finance/journals/{good_id}/reverse", headers=h)
    assert rev.status_code == 200
    assert rev.json()["reversal_of_id"] == good_id


def test_end_to_end_cross_module_workflows(client: TestClient):
    h = _auth_headers(client)

    # 1. CRM Lead -> Customer -> Opportunity -> Quotation -> Accept (creates Project)
    lead = client.post("/api/v1/crm/leads", headers=h, json={"name": "Jane Doe", "company": "Northwind"})
    assert lead.status_code == 201
    conv = client.post(f"/api/v1/crm/leads/{lead.json()['id']}/convert", headers=h)
    assert conv.status_code == 200
    customer_id = conv.json()["customer_id"]

    opp = client.post(
        "/api/v1/crm/opportunities",
        headers=h,
        json={"title": "ERP Rollout", "customer_id": customer_id, "expected_value": "5000.00"},
    )
    assert opp.status_code == 201

    quote = client.post(
        "/api/v1/crm/quotations",
        headers=h,
        json={"customer_id": customer_id, "opportunity_id": opp.json()["id"], "total_amount": "5000.00"},
    )
    assert quote.status_code == 201
    acc = client.post(f"/api/v1/crm/quotations/{quote.json()['id']}/accept", headers=h)
    assert acc.status_code == 200
    project_id = acc.json()["converted_project_id"]
    assert project_id is not None

    # 2. Task + Timesheet + Expense approval (posts JE) + Invoice issue + Idempotent payment
    task = client.post(
        f"/api/v1/projects/{project_id}/tasks",
        headers=h,
        json={"title": "Discovery workshop", "priority": "high"},
    )
    assert task.status_code == 201

    ts = client.post(
        "/api/v1/timesheets",
        headers=h,
        json={
            "project_id": project_id,
            "task_id": task.json()["id"],
            "work_date": "2026-12-10",
            "duration_minutes": 120,
            "hourly_rate": "100.00",
        },
    )
    assert ts.status_code == 201
    assert client.post(f"/api/v1/timesheets/{ts.json()['id']}/approve", headers=h).status_code == 200

    exp = client.post(
        "/api/v1/expenses",
        headers=h,
        json={
            "category": "Travel",
            "description": "Client site visit",
            "amount": "300.00",
            "expense_date": "2026-12-11",
            "project_id": project_id,
        },
    )
    assert exp.status_code == 201
    exp_app = client.post(f"/api/v1/expenses/{exp.json()['id']}/approve", headers=h)
    assert exp_app.status_code == 200
    assert exp_app.json()["journal_entry_id"] is not None

    inv = client.post(
        "/api/v1/invoices",
        headers=h,
        json={
            "customer_id": customer_id,
            "project_id": project_id,
            "issue_date": "2026-12-15",
            "due_date": "2026-12-30",
            "lines": [{"description": "Phase 1 Delivery", "quantity": "1", "unit_price": "2000.00", "tax_rate": "0.1"}],
        },
    )
    assert inv.status_code == 201
    inv_id = inv.json()["id"]
    assert inv.json()["total_amount"] == "2200.0000"

    issued = client.post(f"/api/v1/invoices/{inv_id}/issue", headers=h)
    assert issued.status_code == 200
    assert issued.json()["status"] == "issued"

    # Idempotent payment
    pay_payload = {
        "amount": "1200.00",
        "payment_date": "2026-12-20",
        "idempotency_key": "pay-idem-001",
    }
    p1 = client.post(f"/api/v1/invoices/{inv_id}/payments", headers=h, json=pay_payload)
    p2 = client.post(f"/api/v1/invoices/{inv_id}/payments", headers=h, json=pay_payload)
    assert p1.status_code == 200 and p2.status_code == 200
    assert p2.json()["paid_amount"] == "1200.0000"
    assert p2.json()["status"] == "partially_paid"

    prof = client.get(f"/api/v1/projects/{project_id}/profitability", headers=h)
    assert prof.status_code == 200
    assert prof.json()["billed_revenue"] == "2200.0000"
    assert prof.json()["labor_cost"] == "200.0000"
    assert prof.json()["expense_cost"] == "300.0000"

    # 3. Procurement -> Inventory movement ledger -> Valuation + negative stock guard
    vendor = client.post("/api/v1/vendors", headers=h, json={"code": "V-01", "name": "TechSupply"})
    prod = client.post(
        "/api/v1/inventory/products",
        headers=h,
        json={"sku": "LAP-01", "name": "Laptop", "unit_cost": "800.00", "sale_price": "1200.00"},
    )
    wh = client.post("/api/v1/inventory/warehouses", headers=h, json={"code": "WH-1", "name": "Main WH"})
    pr = client.post("/api/v1/procurement/requests", headers=h, json={"title": "Buy laptops", "estimated_total": "1600"})
    assert client.post(f"/api/v1/procurement/requests/{pr.json()['id']}/approve", headers=h).status_code == 200

    po = client.post(
        "/api/v1/procurement/orders",
        headers=h,
        json={
            "vendor_id": vendor.json()["id"],
            "purchase_request_id": pr.json()["id"],
            "order_date": "2026-12-12",
            "lines": [{"product_id": prod.json()["id"], "description": "Laptop", "quantity": "2", "unit_cost": "800.00"}],
        },
    )
    assert po.status_code == 201
    assert client.post(f"/api/v1/procurement/orders/{po.json()['id']}/approve", headers=h).status_code == 200

    grn = client.post(
        "/api/v1/procurement/receipts",
        headers=h,
        json={"purchase_order_id": po.json()["id"], "warehouse_id": wh.json()["id"], "received_date": "2026-12-13"},
    )
    assert grn.status_code == 201
    assert grn.json()["journal_entry_id"] is not None

    val = client.get("/api/v1/inventory/valuation", headers=h)
    assert val.status_code == 200
    assert val.json()["total_value"] == "1600.0000"

    # Cannot issue more stock than on hand
    neg = client.post(
        "/api/v1/inventory/movements",
        headers=h,
        json={
            "product_id": prod.json()["id"],
            "warehouse_id": wh.json()["id"],
            "movement_type": "out",
            "quantity": "99",
        },
    )
    assert neg.status_code == 422

    # 4. Asset lifecycle + depreciation posting
    asset = client.post(
        "/api/v1/assets",
        headers=h,
        json={
            "asset_tag": "AST-001",
            "name": "Server Rack",
            "category": "IT",
            "purchase_cost": "3600.00",
            "salvage_value": "0.00",
            "useful_life_months": 36,
        },
    )
    assert asset.status_code == 201
    dep = client.post(f"/api/v1/assets/{asset.json()['id']}/depreciate", headers=h)
    assert dep.status_code == 200
    assert dep.json()["accumulated_depreciation"] == "100.0000"

    # 5. HR employee + leave approval
    emp = client.post(
        "/api/v1/hr/employees",
        headers=h,
        json={
            "employee_code": "EMP-001",
            "full_name": "Alex Rivera",
            "email": "alex@integrated.test",
            "job_title": "Engineer",
            "hire_date": "2026-01-15",
            "base_salary": "4500.00",
        },
    )
    assert emp.status_code == 201
    lv = client.post(
        "/api/v1/hr/leave-requests",
        headers=h,
        json={
            "employee_id": emp.json()["id"],
            "leave_type": "annual",
            "start_date": "2026-12-22",
            "end_date": "2026-12-24",
        },
    )
    assert lv.status_code == 201
    assert client.post(f"/api/v1/hr/leave-requests/{lv.json()['id']}/approve", headers=h).status_code == 200

    # 6. Analytics & CSV Export
    dash = client.get("/api/v1/analytics/dashboard", headers=h)
    assert dash.status_code == 200
    assert dash.json()["kpis"]["total_billed"] == "2200.0000"
    assert dash.json()["counts"]["customers"] == 1
    assert dash.json()["counts"]["employees"] == 1

    csv_resp = client.get("/api/v1/analytics/exports/invoices.csv", headers=h)
    assert csv_resp.status_code == 200
    assert "INV-" in csv_resp.text

    # 7. Trial balance remains strictly balanced across all automated domain postings
    tb = client.get("/api/v1/finance/reports/trial-balance", headers=h)
    assert tb.status_code == 200
    assert tb.json()["is_balanced"] is True
