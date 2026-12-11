import { redirect } from 'next/navigation';
import SosmedClient from '@/components/SosmedClient';
import { getUser } from '@/lib/auth';
export const dynamic = 'force-dynamic';
export const metadata = { title: 'Konten Sosmed' };

export default async function SosmedPage() {
  const user = await getUser();
  if (!user || !['ADMIN', 'PENANGGUNG_JAWAB'].includes(user.role)) redirect('/dashboard/rekap');
  return <SosmedClient />;
}
