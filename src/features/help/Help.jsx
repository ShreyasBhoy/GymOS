import { CalendarCheck, CreditCard, LifeBuoy, Tags, UserPlus } from 'lucide-react'
import { useAuth } from '../../app/AuthProvider'
import { Card, PageHeader } from '../../components/ui'

const GUIDES = [
  { icon: UserPlus, title: 'Register a member', steps: ['Open Members → Register member.', 'Fill in the details and tick the consent box after the member agrees to the privacy policy.', 'After saving you are taken to their profile, ready to assign a plan.'] },
  { icon: Tags, title: 'Assign or renew a plan', steps: ['Open the member’s profile and press Assign plan (or Renew).', 'Pick the plan. The end date and the total due are shown before you confirm.', 'A renewal automatically starts the day after the current membership ends.'] },
  { icon: CreditCard, title: 'Record a payment', steps: ['Press Record payment on the member’s profile or on the Payments page.', 'Enter the amount received. Partial payments are fine; the rest stays pending.', 'Download the receipt straight away, or later from the payment history.', 'Entered something wrong? The owner can reverse it or refund it. Entries are never edited.'] },
  { icon: CalendarCheck, title: 'Mark attendance', steps: ['Open Attendance and type the member’s name, phone or ID.', 'Press Check in. A member can only check in once per day.', 'Expired members are blocked. The owner can allow it with a reason.'] },
]

export default function Help() {
  const { settings, isOwner } = useAuth()
  return (
    <>
      <PageHeader title="Help" subtitle="Quick guides for everyday tasks" />
      <div className="grid gap-4 lg:grid-cols-2">
        {GUIDES.map(({ icon: Icon, title, steps }) => (
          <Card key={title} className="p-5">
            <div className="mb-3 flex items-center gap-3"><span className="rounded-lg border border-accent/30 bg-accent/10 p-2 text-accent"><Icon className="h-4 w-4" /></span><h2 className="font-semibold">{title}</h2></div>
            <ol className="list-decimal space-y-1.5 pl-5 text-sm text-muted">{steps.map((s) => <li key={s}>{s}</li>)}</ol>
          </Card>
        ))}
      </div>
      <Card className="mt-4 p-5">
        <div className="flex items-start gap-3"><LifeBuoy className="mt-0.5 h-5 w-5 text-accent" />
          <div><h2 className="font-semibold">Need help?</h2>
            <p className="mt-1 text-sm text-muted">{settings?.support_contact ? <>Contact support: <span className="text-ink">{settings.support_contact}</span></> : isOwner ? 'Add a support contact under Settings → Gym profile so your team knows who to call.' : 'Ask your gym owner.'}</p>
            <p className="mt-3 text-sm text-muted">Staff can register members, assign plans, record payments and mark attendance. Refunds, plans, reports, settings and staff accounts are for the owner.</p></div></div>
      </Card>
    </>
  )
}
