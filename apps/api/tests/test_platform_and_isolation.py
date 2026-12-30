from __future__ import annotations

from fastapi.testclient import TestClient


def _register(client: TestClient, org_name: str, email: str, password: str = "StrongPass123!"):
    resp = client.post(
        "/api/v1/auth/register",
        json={
            "organization_name": org_name,
            "base_currency": "USD",
            "timezone": "UTC",
            "full_name": f"{org_name} Admin",
            "email": email,
            "password": password,
        },
    )
    assert resp.status_code == 201, resp.text
    return resp.json()


def test_health_and_ready(client: TestClient):
    h = client.get("/health")
    assert h.status_code == 200
    assert h.json()["status"] == "ok"

    r = client.get("/ready")
    assert r.status_code == 200
    assert r.json()["database"] == "ok"


def test_auth_lifecycle_and_branding(client: TestClient):
    reg = _register(client, "Acme Corp", "owner@acme.test")
    headers = {"Authorization": f"Bearer {reg['access_token']}"}

    me = client.get("/api/v1/auth/me", headers=headers)
    assert me.status_code == 200
    assert me.json()["organization"]["name"] == "Acme Corp"
    assert "finance.post" in me.json()["permissions"]

    # Refresh token rotates cleanly
    ref = client.post("/api/v1/auth/refresh", json={"refresh_token": reg["refresh_token"]})
    assert ref.status_code == 200
    new_access = ref.json()["access_token"]
    new_refresh = ref.json()["refresh_token"]

    # Old refresh token is revoked
    old_ref = client.post("/api/v1/auth/refresh", json={"refresh_token": reg["refresh_token"]})
    assert old_ref.status_code == 401

    # White-label branding update
    b_upd = client.patch(
        "/api/v1/branding",
        headers={"Authorization": f"Bearer {new_access}"},
        json={"app_name": "Acme ERP", "primary_color": "#0f172a"},
    )
    assert b_upd.status_code == 200
    assert b_upd.json()["app_name"] == "Acme ERP"

    # Public branding reflects update
    pub = client.get("/api/v1/branding/public")
    assert pub.status_code == 200
    assert pub.json()["primary_color"] == "#0f172a"

    # Logout revokes refresh token
    out = client.post(
        "/api/v1/auth/logout",
        headers={"Authorization": f"Bearer {new_access}"},
        json={"refresh_token": new_refresh},
    )
    assert out.status_code == 204
    assert client.post("/api/v1/auth/refresh", json={"refresh_token": new_refresh}).status_code == 401


def test_cross_organization_isolation_and_rbac(client: TestClient):
    org_a = _register(client, "Alpha Ltd", "admin@alpha.test")
    org_b = _register(client, "Beta Ltd", "admin@beta.test")
    h_a = {"Authorization": f"Bearer {org_a['access_token']}"}
    h_b = {"Authorization": f"Bearer {org_b['access_token']}"}

    # Org A creates a customer
    c_a = client.post(
        "/api/v1/customers",
        headers=h_a,
        json={"code": "C-001", "name": "Secret Alpha Client"},
    )
    assert c_a.status_code == 201
    cust_id = c_a.json()["id"]

    # Org B cannot list or fetch Org A's customer
    assert client.get("/api/v1/customers", headers=h_b).json() == []
    assert client.get(f"/api/v1/customers/{cust_id}", headers=h_b).status_code == 404

    # RBAC: Employee cannot manage organization or post journals
    roles_a = client.get("/api/v1/roles", headers=h_a).json()
    emp_role_id = next(r["id"] for r in roles_a if r["name"] == "Employee")
    emp_user = client.post(
        "/api/v1/users",
        headers=h_a,
        json={
            "email": "worker@alpha.test",
            "full_name": "Alpha Employee",
            "password": "WorkerPassword123!",
            "role_ids": [emp_role_id],
        },
    )
    assert emp_user.status_code == 201

    login_emp = client.post(
        "/api/v1/auth/login",
        json={"email": "worker@alpha.test", "password": "WorkerPassword123!"},
    )
    assert login_emp.status_code == 200
    h_emp = {"Authorization": f"Bearer {login_emp.json()['access_token']}"}

    assert client.patch("/api/v1/organization", headers=h_emp, json={"name": "Hacked"}).status_code == 403
    assert client.get("/api/v1/finance/accounts", headers=h_emp).status_code == 403


def test_control_plane_tenant_provisioning(client: TestClient):
    reg = _register(client, "Platform Ops", "ops@lst.test")
    headers = {"Authorization": f"Bearer {reg['access_token']}"}

    st = client.get("/api/v1/control-plane/status")
    assert st.status_code == 200
    assert st.json()["control_plane_configured"] is True

    created = client.post(
        "/api/v1/control-plane/tenants",
        headers=headers,
        json={
            "slug": "globex-corp",
            "name": "Globex Corporation",
            "primary_hostname": "globex.lst.local",
        },
    )
    assert created.status_code == 201, created.text
    tid = created.json()["id"]
    assert created.json()["status"] == "provisioning"

    act = client.post(f"/api/v1/control-plane/tenants/{tid}/activate", headers=headers)
    assert act.status_code == 200
    assert act.json()["status"] == "active"

    susp = client.post(f"/api/v1/control-plane/tenants/{tid}/suspend", headers=headers)
    assert susp.status_code == 200
    assert susp.json()["status"] == "suspended"


def test_validation_rejects_bad_email_and_currency(client: TestClient):
    bad_email = client.post(
        "/api/v1/auth/register",
        json={
            "organization_name": "Bad Email Co",
            "base_currency": "IDR",
            "timezone": "Asia/Jakarta",
            "full_name": "Tester",
            "email": "not-an-email",
            "password": "StrongPassword123!",
        },
    )
    assert bad_email.status_code == 422

    bad_currency = client.post(
        "/api/v1/auth/register",
        json={
            "organization_name": "Bad Currency Co",
            "base_currency": "ZZZ",
            "timezone": "Asia/Jakarta",
            "full_name": "Tester",
            "email": "valid@badcurrency.test",
            "password": "StrongPassword123!",
        },
    )
    assert bad_currency.status_code == 422

