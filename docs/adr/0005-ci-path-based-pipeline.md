# ADR 0005: Enterprise Path-Based CI Pipeline

- Status: Accepted
- Date: 2026-12-29

## Decision
Implement `.github/workflows/ci.yml` on the `[self-hosted, erp]` runner with pure `git diff` path-based change detection:
- Changes in `apps/api/**` run only `test-backend`.
- Changes in `apps/web/**` run only `test-frontend`.
- Changes in both directories (or shared CI/Compose files) run both jobs in parallel.
- A final `ci-gate` job acts as the single required branch-protection check.

## Rationale
Avoids wasting runner time on unrelated suites while maintaining strict quality gates, minimal permissions (`contents: read`), concurrency cancellation, and zero reliance on unpinned third-party path-filter actions.
