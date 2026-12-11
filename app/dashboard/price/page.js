import { redirect } from 'next/navigation';
import PriceClient from '@/components/PriceClient';
import { getUser } from '@/lib/auth';
export const dynamic = 'force-dynamic';
export const metadata = { title: 'Price' };

export default async function PricePage() {
  const user = await getUser();
  if (!user || !['ADMIN', 'PENANGGUNG_JAWAB', 'KOPERASI'].includes(user.role)) redirect('/dashboard');
  return <PriceClient />;
}
