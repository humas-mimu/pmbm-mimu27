import { redirect } from 'next/navigation';
import SettlementClient from '@/components/SettlementClient';
import { getUser } from '@/lib/auth';
import { getSettings } from '@/lib/settings';
export const dynamic = 'force-dynamic';
export const metadata = { title: 'Pelunasan' };

export default async function PelunasanPage() {
  const user = await getUser();
  if (!user || !['ADMIN', 'PENANGGUNG_JAWAB', 'GURU', 'KOPERASI', 'KEUANGAN'].includes(user.role)) redirect('/dashboard');
  const settings = await getSettings();
  return <SettlementClient settings={settings} role={user.role} />;
}
