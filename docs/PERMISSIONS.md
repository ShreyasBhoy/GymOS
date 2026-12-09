# Permissions (V1)

| Action | Owner | Staff |
|---|---|---|
| Register / edit members, upload photo | Yes | Yes |
| Activate / deactivate members | Yes | No |
| Assign / renew membership | Yes | Yes |
| Adjust membership end date | Yes | No |
| Record payment, download receipt | Yes | Yes |
| Issue refund | Yes | **No** |
| Reverse a payment | Yes | **No** |
| Mark attendance | Yes | Yes |
| Manage plans | Yes | **No** |
| Manage staff | Yes | **No** |
| Gym settings, website, GST, policies | Yes | **No** |
| Dashboard revenue, reports, collections | Yes | No |
| Audit log, data export | Yes | No |
| Enquiries | Yes | Yes |

Enforced in the database (RLS + function checks), not just the UI. Staff can read payment rows (to show receipts) but cannot see revenue totals.
Attendance: one check-in per member per day (`gym_settings.max_checkins_per_day`, fixed at 1 in V1; a database unique index enforces it).
