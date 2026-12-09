# Payment integrity

- Amounts are integer paise. Payments are an **append-only ledger** (`payment`, `refund`, `reversal`); update/delete/truncate are blocked by triggers.
- paid = payments − reversals. pending = max(due − paid, 0). Overpayment is rejected (under a row lock).
- **Refund**: returns money, does *not* reopen the due. **Reversal** (owner, full amount, only if not refunded): voids a mistaken payment and reopens the due.
- Net revenue = payments − refunds − reversals, counted in the month the entry was made.
- Receipts `RCP/<FY>/0001`, credit notes `CRN/<FY>/0001`; gap-free sequences; Indian FY (Apr–Mar).
- Duplicate prevention: idempotency key per submit + warning on look-alike payment within 2 minutes.
- GST: prices are inclusive; taxable = round(amount×100/(100+rate)); split snapshotted per payment so later settings changes never alter old receipts. Confirm rate/format with an accountant.
- Corrections never silently change history; everything is in `audit_logs`.
- Gym-member payments here are separate from GymOS's own subscription billing (V3).
