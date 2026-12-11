import { redirect } from 'next/navigation';
import CekClient from '@/components/CekClient';
import { getSettings } from '@/lib/settings';
import { getUser } from '@/lib/auth';
export const dynamic = 'force-dynamic';
export const metadata = { title: 'Cek Pendaftaran' };

export default async function CekPage() {
  const user = await getUser();
  // KEUANGAN dibatasi pada halaman Pelunasan dan Rekap Data.
  if (user?.role === 'KEUANGAN') redirect('/dashboard');
  return <CekClient settings={await getSettings()} />;
}
