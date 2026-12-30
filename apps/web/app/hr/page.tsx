"use client";

import React, { useEffect, useState } from "react";
import { AppShell, StatusBadge } from "@/components/AppShell";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { isValidEmail } from "@/lib/validation";

interface Employee { id: string; employee_code: string; full_name: string; email: string; job_title: string; status: string; }
interface LeaveReq { id: string; leave_type: string; start_date: string; end_date: string; status: string; }

export default function HrPage() {
  const { user, organization } = useAuth();
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [leaves, setLeaves] = useState<LeaveReq[]>([]);
  const [form, setForm] = useState({ employee_code: "", full_name: "", email: "", job_title: "Specialist", hire_date: "2026-01-01" });

  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    const [e, l] = await Promise.all([
      apiFetch<Employee[]>("/api/v1/hr/employees"),
      apiFetch<LeaveReq[]>("/api/v1/hr/leave-requests"),
    ]);
    setEmployees(e);
    setLeaves(l);
  };

  useEffect(() => {
    if (user) void load();
  }, [user]);

  return (
    <AppShell title="Human Resources" subtitle="Employee directory, organizational structure, attendance, leave approvals, and reviews">
      {error && <div className="alert alert-error">{error}</div>}
      <div className="grid" style={{ gap: "1.25rem" }}>
        <form className="card grid grid-4" noValidate onSubmit={async (e) => {
          e.preventDefault();
          setError(null);
          if (!form.employee_code.trim() || form.full_name.trim().length < 2) {
            setError("Employee code and full name (min 2 chars) are required.");
            return;
          }
          if (!isValidEmail(form.email)) {
            setError("Enter a valid employee email address.");
            return;
          }
          try {
            await apiFetch("/api/v1/hr/employees", {
              method: "POST",
              body: JSON.stringify({
                ...form,
                email: form.email.trim().toLowerCase(),
                currency: organization?.base_currency ?? "USD",
              }),
            });
            setForm({ employee_code: "", full_name: "", email: "", job_title: "Specialist", hire_date: "2026-01-01" });
            void load();
          } catch (err) {
            setError((err as Error).message);
          }
        }}>
          <div><label className="label">Code</label><input className="input" required value={form.employee_code} onChange={(e) => setForm({ ...form, employee_code: e.target.value })} placeholder="EMP-01" /></div>
          <div><label className="label">Full Name</label><input className="input" required value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} /></div>
          <div><label className="label">Email</label><input className="input" type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></div>
          <div style={{ display: "flex", alignItems: "flex-end" }}><button className="btn btn-primary" type="submit" style={{ width: "100%" }}>Add Employee</button></div>
        </form>

        <div className="card table-wrap">
          <h3 style={{ marginTop: 0 }}>Employees</h3>
          <table className="table">
            <thead><tr><th>Code</th><th>Name</th><th>Email</th><th>Job Title</th><th>Status</th></tr></thead>
            <tbody>
              {employees.length === 0 ? <tr><td colSpan={5} style={{ color: "var(--muted)" }}>No employees yet.</td></tr> : employees.map((emp) => (
                <tr key={emp.id}><td><strong>{emp.employee_code}</strong></td><td>{emp.full_name}</td><td>{emp.email}</td><td>{emp.job_title}</td><td><StatusBadge status={emp.status} /></td></tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="card table-wrap">
          <h3 style={{ marginTop: 0 }}>Leave Requests</h3>
          <table className="table">
            <thead><tr><th>Type</th><th>Start</th><th>End</th><th>Status</th><th>Action</th></tr></thead>
            <tbody>
              {leaves.length === 0 ? <tr><td colSpan={5} style={{ color: "var(--muted)" }}>No leave requests.</td></tr> : leaves.map((lv) => (
                <tr key={lv.id}>
                  <td style={{ textTransform: "capitalize" }}>{lv.leave_type}</td><td>{lv.start_date}</td><td>{lv.end_date}</td><td><StatusBadge status={lv.status} /></td>
                  <td>{lv.status === "pending" && <button className="btn btn-sm btn-primary" onClick={async () => { await apiFetch(`/api/v1/hr/leave-requests/${lv.id}/approve`, { method: "POST" }); void load(); }}>Approve</button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </AppShell>
  );
}
