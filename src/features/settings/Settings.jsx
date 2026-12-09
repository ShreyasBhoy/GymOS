import { lazy, Suspense, useState } from 'react'
import { Tabs, PageHeader, PageLoader } from '../../components/ui'

const GymProfile = lazy(() => import('./GymProfile'))
const WebsiteEditor = lazy(() => import('./WebsiteEditor'))
const SettingsForms = lazy(() => import('./SettingsForms'))
const Team = lazy(() => import('./Team'))
const SecurityData = lazy(() => import('./SecurityData'))

export default function Settings() {
  const [tab, setTab] = useState('profile')
  return (
    <>
      <PageHeader title="Settings" subtitle="Branding, website, billing rules and your team" />
      <Tabs value={tab} onChange={setTab} tabs={[
        { id: 'profile', label: 'Gym profile' }, { id: 'website', label: 'Website' }, { id: 'rules', label: 'Rules & numbering' }, { id: 'gst', label: 'Billing & GST' },
        { id: 'policies', label: 'Policies' }, { id: 'team', label: 'Team' }, { id: 'security', label: 'Security & data' },
      ]} />
      <Suspense fallback={<PageLoader />}>
        {tab === 'profile' && <GymProfile />}
        {tab === 'website' && <WebsiteEditor />}
        {(tab === 'rules' || tab === 'gst' || tab === 'policies') && <SettingsForms which={tab} />}
        {tab === 'team' && <Team />}
        {tab === 'security' && <SecurityData />}
      </Suspense>
    </>
  )
}
