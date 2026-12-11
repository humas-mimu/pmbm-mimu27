import { Logo } from '@/components/ui';
import { formatRupiah } from '@/lib/pricing';
import { academicYear } from '@/lib/utils';

const fmt = (v) => formatRupiah(v);
const fmtItemPrice = (v) => v == null ? 'Belum diatur' : Number(v) === 0 ? 'GRATIS' : formatRupiah(v);
const getUniformComponents = (item) => {
  if (Array.isArray(item.components) && item.components.length) return item.components;
  // Older saved payment snapshots may still contain accessory-inclusive labels/prices.
  // Do not show an incomplete breakdown that would not reconcile with those historical totals.
  if (/\+\s*(?:ROMPI|JILBAB)$/i.test(String(item.name || ''))) return [];
  if (item.kind === 'pair' || item.atasan_price != null || item.bawahan_price != null) {
    return [
      { label: 'Atasan', size_label: null, price: item.atasan_price },
      { label: 'Bawahan', size_label: null, price: item.bawahan_price },
    ].filter((part) => part.price != null);
  }
  if (item.kind === 'single' && item.base_price != null) return [{ label: item.name, size_label: item.size_label, price: item.base_price }];
  return [];
};
const borderCell = 'border border-emerald-900/50 px-2 py-1.5 align-middle';
const tableHead = 'border border-white px-2 py-2 text-center font-extrabold text-white';

export default function SettlementSheet({ row, settings = {} }) {
  const invoice = row.invoice || {};
  const male = (invoice.gender || row.jenis_kelamin) === 'LAKI-LAKI';
  const sizes = invoice.sizes || {};
  const uniformRows = invoice.uniforms || [];
  const equipmentRows = invoice.equipment || [];
  const paid = Number(row.paid_total || 0);
  const remaining = invoice.grand_total == null ? null : Math.max(0, Number(invoice.grand_total) - paid);
  const status = invoice.grand_total == null ? 'HARGA BELUM LENGKAP' : remaining === 0 ? 'LUNAS' : paid > 0 ? 'BELUM LUNAS' : 'BELUM BAYAR';
  const schoolName = settings.school_name || "MI Terpadu Manba'ul 'Ulum Buntaran";
  const yearLabel = academicYear(row.created_at).label;
  const accent = male ? 'bg-emerald-900' : 'bg-amber-600';

  return (
    <div className="settlement-sheet print-sheet mx-auto flex flex-col bg-white text-slate-950">
      <div className={`h-2 shrink-0 ${accent}`} />
      <div className="flex items-center gap-3 px-7 pt-5">
        <Logo settings={settings} size={54} />
        <div className="min-w-0 flex-1">
          <div className="text-[9px] font-bold uppercase tracking-[.18em] text-emerald-900">MADRASAH IBTIDAIYAH TERPADU</div>
          <div className="font-heading text-[17px] font-extrabold uppercase leading-tight text-emerald-950">{schoolName}</div>
          <div className="mt-0.5 text-[9px] font-semibold text-slate-600">{settings.school_address || 'Buntaran'}</div>
        </div>
        <div className="rounded-lg border-2 border-emerald-800 px-3 py-1.5 text-center text-emerald-900">
          <div className="text-[8px] font-bold tracking-widest">MADRASAH</div>
          <div className="font-heading text-[18px] font-black leading-none tracking-tight">BERKAH</div>
        </div>
      </div>

      <div className="mx-7 mt-3 border-y-2 border-emerald-900 py-2 text-center">
        <h1 className="font-heading text-[16px] font-extrabold uppercase leading-tight text-emerald-900">Daftar Harga Seragam dan Peralatan Sekolah</h1>
        <p className="mt-0.5 text-[12px] font-extrabold text-emerald-900">PPDB TAHUN PELAJARAN {yearLabel}</p>
      </div>

      <div className="mx-7 mt-3 grid grid-cols-[1fr_38mm] gap-3">
        <div className="space-y-2 text-[11px]">
          <div className="grid grid-cols-[28mm_1fr] items-end gap-2"><b>NAMA SISWA</b><span className="min-h-6 border-b border-slate-800 px-1 font-bold uppercase">{row.nama_siswa}</span></div>
          <div className="grid grid-cols-[28mm_1fr] items-end gap-2"><b>L/P</b><span className="min-h-6 border-b border-slate-800 px-1 font-bold">{male ? 'LAKI-LAKI' : 'PEREMPUAN'}</span></div>
          <div className="grid grid-cols-[28mm_1fr] items-end gap-2"><b>GELOMBANG</b><span className="min-h-6 border-b border-slate-800 px-1 font-bold uppercase">{row.gelombang || invoice.wave || '-'}</span></div>
          <div className="mt-2 grid grid-cols-3 border border-emerald-900 bg-emerald-900 text-center text-[9px] font-extrabold uppercase text-white">
            <div className="border-r border-white p-2">Ukuran Seragam</div>
            <div className="border-r border-white p-2">Atasan / Bawahan</div>
            <div className="p-2">Kaos Olahraga</div>
            <div className="border-r border-t border-white bg-white p-2 text-[14px] text-slate-900">UKURAN</div>
            <div className="border-r border-t border-white bg-white p-2 text-[14px] text-slate-900">{sizes.atasan || '-'} + {sizes.bawahan || '-'}</div>
            <div className="border-t border-white bg-white p-2 text-[14px] text-slate-900">{sizes.olahraga || '-'}</div>
          </div>
        </div>
        <div className="relative h-[55mm] overflow-hidden">
          {/* Ilustrasi berbeda mengikuti halaman laki-laki/perempuan pada PDF sumber. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={male ? '/illustrations/price-male.jpg' : '/illustrations/price-female.jpg'} alt={male ? 'Ilustrasi siswa laki-laki' : 'Ilustrasi siswi perempuan'} className="absolute inset-0 h-full w-full object-contain" />
          <div className="absolute bottom-0 left-0 right-0 rounded border-2 border-emerald-800 bg-white px-2 py-1.5 text-center">
            <div className="text-[7px] font-bold uppercase text-emerald-900">Nomor ID Pendaftaran</div>
            <div className="mt-0.5 break-all font-mono text-[10px] font-extrabold">{row.registration_id}</div>
            <div className={`mt-1 rounded px-1 py-0.5 text-[8px] font-extrabold ${status === 'LUNAS' ? 'bg-emerald-100 text-emerald-900' : 'bg-amber-100 text-amber-900'}`}>{status}</div>
          </div>
        </div>
      </div>

      <div className="mx-7 mt-4">
        <h2 className="mb-1.5 text-[12px] font-extrabold uppercase">Seragam Madrasah</h2>
        <table className="w-full table-fixed border-collapse text-[9px]">
          <colgroup><col style={{ width: '7%' }} /><col style={{ width: '43%' }} /><col style={{ width: '22%' }} /><col style={{ width: '28%' }} /></colgroup>
          <thead><tr className="bg-emerald-900"><th className={tableHead}>No</th><th className={tableHead}>Nama Barang</th><th className={tableHead}>Ukuran</th><th className={tableHead}>Harga</th></tr></thead>
          <tbody>
            {uniformRows.map((item, i) => {
              const components = getUniformComponents(item);
              return <tr key={item.id || i}>
                <td className={`${borderCell} text-center font-bold`}>{i + 1}.</td>
                <td className={`${borderCell} font-bold uppercase`}>
                  <div>{item.name}</div>
                  {components.length > 0 && <div className="mt-1 space-y-0.5 text-[7px] font-semibold normal-case text-slate-700">
                    {components.map((part, partIndex) => <div key={`${part.label}-${partIndex}`}>{part.label}{part.size_label ? ` (${part.size_label})` : ''}: {fmtItemPrice(part.price)}</div>)}
                  </div>}
                </td>
                <td className={`${borderCell} text-center`}>{item.size_label || '-'}</td>
                <td className={`${borderCell} text-center font-bold`}>{fmtItemPrice(item.price)}</td>
              </tr>;
            })}
            {!uniformRows.length && <tr><td colSpan={4} className={`${borderCell} text-center`}>Belum ada item seragam.</td></tr>}
            <tr className="bg-emerald-900 font-extrabold text-white"><td colSpan={3} className="border border-emerald-900 px-2 py-1.5 text-right">TOTAL HARGA SERAGAM</td><td className="border border-emerald-900 px-2 py-1.5 text-center">{fmt(invoice.uniform_total)}</td></tr>
          </tbody>
        </table>
      </div>

      <div className="mx-7 mt-4">
        <h2 className="mb-1.5 text-[12px] font-extrabold uppercase">Perlengkapan dan Atribut Tambahan</h2>
        <table className="w-full table-fixed border-collapse text-[9px]">
          <colgroup><col style={{ width: '7%' }} /><col style={{ width: '53%' }} /><col style={{ width: '20%' }} /><col style={{ width: '20%' }} /></colgroup>
          <thead><tr className="bg-emerald-900"><th className={tableHead}>No</th><th className={tableHead}>Nama Barang</th><th className={tableHead}>Harga</th><th className={tableHead}>Keterangan</th></tr></thead>
          <tbody>
            {equipmentRows.map((item, i) => <tr key={item.id || i}>
              <td className={`${borderCell} text-center font-bold`}>{i + 1}.</td>
              <td className={`${borderCell} font-bold uppercase`}>{item.name}</td>
              <td className={`${borderCell} text-center font-bold`}>{fmtItemPrice(item.price)}</td>
              <td className={borderCell}></td>
            </tr>)}
            {!equipmentRows.length && <tr><td colSpan={4} className={`${borderCell} text-center`}>Belum ada perlengkapan.</td></tr>}
            <tr className="bg-emerald-900 font-extrabold text-white"><td colSpan={2} className="border border-emerald-900 px-2 py-1.5 text-right">TOTAL HARGA PERLENGKAPAN</td><td className="border border-emerald-900 px-2 py-1.5 text-center">{fmt(invoice.equipment_total)}</td><td className="border border-emerald-900" /></tr>
          </tbody>
        </table>
      </div>

      <div className="mx-7 mt-4 grid grid-cols-[1fr_auto] overflow-hidden rounded-md border-2 border-emerald-900">
        <div className="bg-emerald-900 p-2.5 text-[12px] font-extrabold uppercase text-white">Total Pembayaran</div>
        <div className="flex min-w-[48mm] items-center justify-center bg-white px-4 py-1.5 font-heading text-[21px] font-black text-emerald-900">{fmt(invoice.grand_total)}</div>
      </div>
      <div className="mx-7 mt-2 grid grid-cols-2 gap-3 text-[10px]">
        <div className="flex justify-between border-b border-slate-400 pb-1"><span>Sudah Dibayar</span><b>{fmt(paid)}</b></div>
        <div className="flex justify-between border-b border-slate-400 pb-1"><span>Sisa Pembayaran</span><b>{fmt(remaining)}</b></div>
      </div>
      <div className="mx-7 mt-auto pb-3 pt-4 text-[9px] italic font-semibold text-slate-800">
        <p>Pembayaran dilakukan di KSPPS RIZWA MANBA'UL 'ULUM Buntaran.</p>
        <p className="mt-1">Narahubung KOPSIM MI: Bu Widya (0851 7973 2125)</p>
      </div>
      <div className={`h-3 shrink-0 ${accent}`} />
    </div>
  );
}
