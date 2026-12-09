'use client';
import { useTransition } from 'react';
import { useRouter } from 'next/navigation';

/**
 * Navigasi yang BISA DITUNGGU.
 *
 * `router.push()` / `router.refresh()` biasa langsung kembali walau halaman tujuan belum selesai dimuat,
 * sehingga animasi loading yang hanya mengikuti `await fetch()` sudah hilang padahal user masih di halaman lama.
 * Dibungkus transition, `pending` baru bernilai false setelah halaman tujuan benar-benar siap ditampilkan.
 *
 *   const { go, refresh, pending } = useNavigate();
 *   <LoadingOverlay open={fetching || pending} />
 *
 * Panggil go()/refresh() LEBIH DULU, baru matikan state `fetching`, supaya tidak ada celah tanpa animasi.
 */
export function useNavigate() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const go = (href, { refresh = true } = {}) => start(() => {
    router.push(href);
    if (refresh) router.refresh();
  });
  const refresh = () => start(() => { router.refresh(); });
  return { go, refresh, pending, router };
}
