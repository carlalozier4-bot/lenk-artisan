<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

## Architecture
- Each sidebar module is its own route file in src/routes; nav list lives in src/components/app/AppSidebar.tsx (NAV) — keep them in sync.
- Shared page primitives (PageHeader, Kpi, Panel, DataTable, Status) live in src/components/app/ui.tsx; reuse them instead of ad-hoc markup.
- Demo data stays front-end only and is rendered only when demo=true; authenticated workspaces use company-scoped server functions and never fall back to mock rows, to avoid confusing or leaking tenant state.
- Public pages use an isolated theme; the root shell preserves the existing sidebar/header for business URLs and uses WorkspaceBody to choose read-only demo or real company data.
- Private server functions use requireSupabaseAuth and the registered bearer attacher; company ownership and resource permissions are enforced by database RLS, not editable user metadata.
- Financial calculations live in src/utils/btpCalculations.ts with concrete tests; retain VAT bases before guarantee deductions to prevent understating tax.
- Membership write policies use a security-definer owner helper to avoid recursive company/member policies; company owner IDs are plain Auth UUIDs to preserve business data across account lifecycle changes.
- Company URSSAF rates remain in percentage units; document generators validate company/record identity and use company-derived headers and footers.
- Business AI uses the generated Lovable Gateway SDK contracts inside authenticated server functions; PDF receipts are rendered to images client-side and extracted values require human confirmation before persistence.
- Pointage and Extras share one navigation entry while legacy URLs remain available; real mode uses only company-scoped records.
- Factur-X readiness uses shared deterministic data checks; PDF/A-3, CII validation, embedding and transmission remain unverified without final-file evidence, preventing false certification claims.
- Specialized real-workspace modules own CRM, document lines, stock, fleet and team workflows; the existing shell and demo routes stay intact to avoid navigation regressions.
- Stock receipts and consumption use authenticated invoker RPCs with row locks, idempotency keys and immutable ledger entries; supplier invoices do not imply physical movements.
- Issued invoices receive a company-year sequential number in an advisory-locked invoker RPC and become immutable by trigger; issuance is separate from Factur-X validation and delivery.
- Team payroll preparation aggregates dated company-scoped pointages against explicit wage and employer-cost contract rates; paid pointages are excluded from cash reserves to prevent duplicate deductions.
- Invoice receipts are append-only, company-scoped records validated under an invoice row lock; settlement and cash-based fiscal totals are derived without modifying issued invoice contents.
- Sender identity fields are requests only, never verification evidence; reminder drafts cannot imply delivery, and per-user agenda integrations never fall back to shared credentials.
- Document paths must match the dossier company; storage deletion locks match both company prefix and exact object path, only in the company-documents bucket.
- Situation deltas subtract rounded cumulative HT or explicitly supplied historical billed HT after amendments; issued invoice records remain immutable and per-rate VAT bases precede deductions.
- Reminder templates belong to the company and are owner-editable; rendering resolves placeholders once and never enables sending or verifies a domain.
- Client portal capability tokens use 32 random bytes, SHA-256 storage, expiration and revocation; public reads use a narrow scoped RPC and signed photo URLs only after capability validation, never broad anonymous table access.
- Portal invoice visibility and external payment links are owner-managed sharing metadata only; invoice accounting contents remain immutable and payment navigation never records settlement.
- Voice reports use authenticated project/resource checks, bounded browser recordings and server-only Gateway transcription/structuring; automatically persisted reports remain marked for review and private until photos are explicitly shared.
- Signed quotes are database-immutable; first acceptance initializes the company-scoped project budget without silently replacing it on later versions.
- Project disbursements use an RLS-invoker view of expense events plus snapshotted timesheet costs; equipment acquisitions and subcontractor directories are not expense events, and explicitly linked payroll expenses are excluded to avoid double counting.
- Late-payment rates are company-configured and snapshotted on invoice issuance; estimates and professional recovery fees remain separate from immutable invoice balances.
- Auth identity transitions synchronously cancel and evict query data before publishing the session and remount workspace forms; stale session bootstrap must never overwrite a newer auth event.
- Company setup requires an explicitly entered contribution rate and preserves saved rates; the ACRE flag alone must not infer eligibility or automatically replace the rate.
- Bank reconciliation is append-only and row-locked; credits create receipts, debits link existing expenses, and company-scoped keys prevent retries from duplicating settlement.
- Analytical trades assign whole source records without altering issued invoices; unassigned sources remain visible rather than silently distributed.
- Dated allowance rates create immutable daily snapshots and one linked expense; consolidation counts that expense once rather than adding the allowance again.
