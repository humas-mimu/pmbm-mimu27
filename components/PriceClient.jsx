'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertCircle, Check, ChevronDown, ChevronUp, Loader2, Plus, Save, Trash2, Gift } from 'lucide-react';
import { formatRupiah } from '@/lib/pricing';
import { useUnsavedChanges } from './UnsavedChangesProvider';

const newId = () => `item-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
const moneyInput = 'input !w-full !py-2';
const GENDER_LABELS = { 'LAKI-LAKI': 'Laki-laki', PEREMPUAN: 'Perempuan' };

function PriceGroups({ title, groups = [], sizes = [], onAdd, onChange, onRemove }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-sm font-extrabold text-slate-800">{title}</h4>
        <button type="button" onClick={onAdd} className="btn-ghost !px-2.5 !py-1.5 !text-xs"><Plus size={14} />Tambah Kelompok</button>
      </div>
      {!groups.length && <p className="rounded-lg border border-dashed border-amber-300 bg-amber-50 p-3 text-xs text-amber-800">Belum ada aturan harga. Tambahkan kelompok dan pilih ukuran yang termasuk di dalamnya.</p>}
      <div className="space-y-3">
        {groups.map((group, index) => {
          const usedElsewhere = new Set(groups.filter((g) => g.id !== group.id).flatMap((g) => g.sizes || []));
          const inactive = (group.sizes || []).filter((s) => !sizes.includes(s));
          return (
            <div key={group.id} className="rounded-xl border border-slate-200 bg-white p-3">
              <div className="mb-2 flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-700">Kelompok {index + 1}{group.sizes?.length ? ` • ${group.sizes.join(', ')}` : ''}</span>
                <button type="button" onClick={() => onRemove(group.id)} className="rounded-lg p-1.5 text-red-600 hover:bg-red-50" aria-label="Hapus kelompok"><Trash2 size={15} /></button>
              </div>
              <div className="mb-3 flex flex-wrap gap-2">
                {sizes.map((size) => {
                  const checked = (group.sizes || []).includes(size);
                  const disabled = !checked && usedElsewhere.has(size);
                  return (
                    <label key={size} className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold ${checked ? 'border-emerald-300 bg-emerald-50 text-emerald-800' : disabled ? 'cursor-not-allowed border-slate-100 bg-slate-100 text-slate-300' : 'border-slate-200 bg-white text-slate-600'}`}>
                      <input type="checkbox" className="accent-emerald-600" checked={checked} disabled={disabled}
                        onChange={(e) => onChange(group.id, { sizes: e.target.checked ? [...(group.sizes || []), size] : (group.sizes || []).filter((x) => x !== size) })} />
                      {size}
                    </label>
                  );
                })}
              </div>
              {inactive.length > 0 && <p className="mb-2 text-[11px] text-amber-700">Ukuran tidak aktif masih tersimpan: {inactive.join(', ')}. Hapus dari kelompok atau aktifkan lagi lewat menu Ukuran Seragam.</p>}
              <label className="label">Harga kelompok (Rupiah)</label>
              <input className={moneyInput} type="number" min="0" step="1000" value={group.price ?? 0} onChange={(e) => onChange(group.id, { price: e.target.value === '' ? '' : Number(e.target.value) })} placeholder="Contoh: 90000" />
              {!group.sizes?.length && <p className="mt-1 text-[11px] text-amber-700">Pilih minimal satu ukuran untuk kelompok ini.</p>}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function getTargetLabel(config, rule) {
  const settings = config?.genders?.[rule.gender];
  if (!settings) return 'Barang tidak ditemukan';
  if (rule.targetType === 'equipment') {
    return settings.equipment.find((item) => item.id === rule.itemId)?.name || 'Perlengkapan sudah dihapus';
  }
  const item = settings.uniforms.find((entry) => entry.id === rule.itemId);
  if (!item) return 'Seragam sudah dihapus';
  if (rule.targetType === 'extra') return `${item.extra?.name || 'Komponen tambahan'} — ${item.name}`;
  return item.name;
}

function extraGroupsSnapshot(config) {
  const genders = config?.genders || {};
  return ['LAKI-LAKI', 'PEREMPUAN'].flatMap((gender) =>
    (genders[gender]?.uniforms || []).map((item) => ({
      gender,
      itemId: String(item.id || ''),
      extraName: item.extra == null ? null : String(item.extra.name || ''),
      groups: (Array.isArray(item.extra?.groups) ? item.extra.groups : []).map((group) => ({
        id: String(group.id || ''),
        sizes: (Array.isArray(group.sizes) ? group.sizes : []).map(String),
        price: Number(group.price),
      })),
    })),
  );
}

export default function PriceClient() {
  const [config, setConfig] = useState(null);
  const [savedConfig, setSavedConfig] = useState(null);
  const [sizes, setSizes] = useState([]);
  const [waves, setWaves] = useState([]);
  const [gender, setGender] = useState('LAKI-LAKI');
  const [activePanel, setActivePanel] = useState('prices');
  const [ruleGender, setRuleGender] = useState('LAKI-LAKI');
  const [ruleTarget, setRuleTarget] = useState('');
  const [ruleScope, setRuleScope] = useState('item');
  const [ruleMode, setRuleMode] = useState('waves');
  const [ruleWaves, setRuleWaves] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [expanded, setExpanded] = useState({});

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/prices', { cache: 'no-store' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Gagal memuat pengaturan harga.');
      setConfig(data.config); setSavedConfig(data.config); setSizes(data.sizes || []); setWaves(data.waves || []); setError('');
    } catch (e) { setError(e.message || 'Tidak dapat terhubung ke server.'); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { load(); }, [load]);

  const current = config?.genders?.[gender];
  const updateCurrent = (updater) => setConfig((prev) => ({
    ...prev,
    genders: { ...prev.genders, [gender]: updater(prev.genders[gender]) },
  }));
  const updateUniform = (id, updater) => updateCurrent((g) => ({ ...g, uniforms: g.uniforms.map((item) => item.id === id ? updater(item) : item) }));
  const addGroup = (id, key) => updateUniform(id, (item) => ({ ...item, groups: { ...item.groups, [key]: [...(item.groups?.[key] || []), { id: newId(), sizes: [], price: 0 }] } }));
  const changeGroup = (id, key, groupId, patch) => updateUniform(id, (item) => ({
    ...item,
    groups: { ...item.groups, [key]: item.groups[key].map((g) => g.id === groupId ? { ...g, ...patch } : g) },
  }));
  const removeGroup = (id, key, groupId) => updateUniform(id, (item) => ({ ...item, groups: { ...item.groups, [key]: item.groups[key].filter((g) => g.id !== groupId) } }));

  function changeUniformName(id, name) { updateUniform(id, (item) => ({ ...item, name })); }
  function changeExtra(id, patch) {
    updateUniform(id, (item) => ({ ...item, extra: { ...(item.extra || { name: 'KOMPONEN TAMBAHAN', groups: [] }), ...patch } }));
  }
  function addExtra(id) { changeExtra(id, { name: 'KOMPONEN TAMBAHAN', groups: [] }); }
  function addExtraGroup(id) {
    updateUniform(id, (item) => ({ ...item, extra: { ...item.extra, groups: [...(item.extra?.groups || []), { id: newId(), sizes: [], price: 0 }] } }));
  }
  function changeExtraGroup(id, groupId, patch) {
    updateUniform(id, (item) => ({ ...item, extra: { ...item.extra, groups: (item.extra?.groups || []).map((group) => group.id === groupId ? { ...group, ...patch } : group) } }));
  }
  function removeExtraGroup(id, groupId) {
    updateUniform(id, (item) => ({ ...item, extra: { ...item.extra, groups: (item.extra?.groups || []).filter((group) => group.id !== groupId) } }));
  }
  function removeExtra(id) {
    updateUniform(id, (item) => ({ ...item, extra: null }));
    setConfig((prev) => ({ ...prev, freeRules: (prev.freeRules || []).filter((rule) => !(rule.gender === gender && rule.itemId === id && rule.targetType === 'extra')) }));
  }
  function removeUniform(id) {
    updateCurrent((g) => ({ ...g, uniforms: g.uniforms.filter((x) => x.id !== id) }));
    setConfig((prev) => ({ ...prev, freeRules: (prev.freeRules || []).filter((rule) => !(rule.gender === gender && rule.itemId === id && ['uniform', 'extra'].includes(rule.targetType))) }));
  }
  function addUniform() {
    updateCurrent((g) => ({ ...g, uniforms: [...g.uniforms, { id: newId(), name: 'SERAGAM BARU', kind: 'pair', groups: { atasan: [], bawahan: [] }, extra: null }] }));
  }
  function addEquipment() {
    updateCurrent((g) => ({ ...g, equipment: [...g.equipment, { id: newId(), name: 'PERLENGKAPAN BARU', price: 0 }] }));
  }
  function changeEquipment(id, patch) {
    updateCurrent((g) => ({ ...g, equipment: g.equipment.map((x) => x.id === id ? { ...x, ...patch } : x) }));
  }
  function removeEquipment(id) {
    updateCurrent((g) => ({ ...g, equipment: g.equipment.filter((x) => x.id !== id) }));
    setConfig((prev) => ({ ...prev, freeRules: (prev.freeRules || []).filter((rule) => !(rule.gender === gender && rule.itemId === id && rule.targetType === 'equipment')) }));
  }

  const freeTargets = useMemo(() => {
    const settings = config?.genders?.[ruleGender];
    if (!settings) return [];
    return [
      ...(settings.uniforms || []).map((item) => ({ value: `uniform::${item.id}`, targetType: 'uniform', itemId: item.id, label: `Seragam: ${item.name}`, hasExtra: !!item.extra })),
      ...(settings.uniforms || []).filter((item) => item.extra).map((item) => ({ value: `extra::${item.id}`, targetType: 'extra', itemId: item.id, label: `${item.extra.name}: ${item.name}`, hasExtra: false })),
      ...(settings.equipment || []).map((item) => ({ value: `equipment::${item.id}`, targetType: 'equipment', itemId: item.id, label: `Perlengkapan: ${item.name}`, hasExtra: false })),
    ];
  }, [config, ruleGender]);
  const selectedFreeTarget = freeTargets.some((target) => target.value === ruleTarget) ? ruleTarget : (freeTargets[0]?.value || '');
  const selectedTargetInfo = freeTargets.find((target) => target.value === selectedFreeTarget);

  function addFreeRule() {
    if (!selectedTargetInfo) {
      setError('Pilih barang yang akan diberikan gratis.');
      return;
    }
    if (ruleMode === 'waves' && ruleWaves.length === 0) {
      setError('Pilih minimal satu gelombang atau ubah cakupan menjadi semua pendaftar.');
      return;
    }
    const [targetType, itemId] = selectedFreeTarget.split('::');
    const nextRule = {
      id: newId(),
      gender: ruleGender,
      targetType,
      itemId,
      includeExtra: targetType === 'uniform' && ruleScope === 'set',
      mode: ruleMode,
      waves: ruleMode === 'waves' ? ruleWaves : [],
    };
    setConfig((prev) => ({ ...prev, freeRules: [...(prev.freeRules || []), nextRule] }));
    setRuleWaves([]);
    setRuleScope('item');
    setError('');
    setMessage('Aturan gratis ditambahkan. Klik Simpan Pengaturan agar diterapkan.');
  }
  function updateFreeRule(id, patch) {
    setConfig((prev) => ({ ...prev, freeRules: (prev.freeRules || []).map((rule) => rule.id === id ? { ...rule, ...patch } : rule) }));
  }
  function removeFreeRule(id) {
    setConfig((prev) => ({ ...prev, freeRules: (prev.freeRules || []).filter((rule) => rule.id !== id) }));
  }
  function toggleRuleWave(rule, name, checked) {
    const selected = Array.isArray(rule.waves) ? rule.waves : [];
    updateFreeRule(rule.id, { waves: checked ? [...new Set([...selected, name])] : selected.filter((value) => value !== name) });
  }
  async function save() {
    if (!config || saving) return false;
    // Kirim snapshot yang konsisten agar perubahan komponen/kelompok tidak berubah
    // di tengah proses request ketika pengguna masih berinteraksi dengan halaman.
    const configToSave = JSON.parse(JSON.stringify(config));
    setSaving(true); setError(''); setMessage('');
    try {
      const r = await fetch('/api/prices', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ config: configToSave }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || 'Gagal menyimpan pengaturan.');
      if (!j.config?.genders?.['LAKI-LAKI'] || !j.config?.genders?.PEREMPUAN || j.verified !== true) {
        throw new Error('Server belum dapat memverifikasi konfigurasi harga yang tersimpan. Isian tetap dipertahankan; jangan muat ulang halaman dahulu.');
      }
      const submittedExtraGroups = JSON.stringify(extraGroupsSnapshot(configToSave));
      const persistedExtraGroups = JSON.stringify(extraGroupsSnapshot(j.config));
      if (submittedExtraGroups !== persistedExtraGroups) {
        throw new Error('Kelompok harga komponen tambahan tidak sama dengan data yang dibaca kembali dari server. Isian tetap dipertahankan dan belum dianggap tersimpan.');
      }
      setConfig(j.config);
      setSavedConfig(j.config);
      setMessage('Pengaturan harga, komponen tambahan, kelompok ukuran, dan barang gratis berhasil disimpan ke database.');
      return true;
    } catch (e) {
      setError(e.message || 'Gagal menyimpan pengaturan.');
      return false;
    } finally { setSaving(false); }
  }
  const dirty = !!config && !!savedConfig && JSON.stringify(config) !== JSON.stringify(savedConfig);
  function discardChanges() { setConfig(savedConfig); setError(''); setMessage('Perubahan yang belum disimpan dibatalkan.'); }
  useUnsavedChanges('price-configuration', { dirty, save, discard: discardChanges, label: 'Pengaturan harga dan barang gratis' });

  const totalEquipment = useMemo(() => (current?.equipment || []).reduce((sum, item) => sum + (Number.isFinite(Number(item.price)) ? Number(item.price) : 0), 0), [current]);
  const freeRules = config?.freeRules || [];

  if (loading) return <p className="flex items-center gap-2 p-6 text-slate-500"><Loader2 size={18} className="animate-spin" />Memuat konfigurasi harga…</p>;
  if (!config) return <div className="rounded-xl bg-red-50 p-4 text-sm text-red-700">{error || 'Konfigurasi harga tidak tersedia.'}</div>;

  return (
    <div className="space-y-5 pb-24">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-heading text-2xl font-extrabold sm:text-3xl">Price</h1>
          <p className="mt-1 text-sm text-slate-600">Kelola harga dan aturan barang gratis dalam satu menu.</p>
        </div>
        <button onClick={save} disabled={saving} className="btn-primary">{saving ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}Simpan Pengaturan</button>
      </div>

      {error && <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700"><AlertCircle size={17} className="mt-0.5 shrink-0" />{error}</div>}
      {message && <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm font-semibold text-emerald-800"><Check size={17} />{message}</div>}

      <div className="flex flex-wrap gap-2 border-b border-slate-200">
        <button onClick={() => setActivePanel('prices')} className={`-mb-px inline-flex items-center gap-2 border-b-2 px-4 py-3 text-sm font-extrabold ${activePanel === 'prices' ? 'border-emerald-600 text-emerald-700' : 'border-transparent text-slate-500 hover:text-slate-800'}`}>Pengaturan Harga</button>
        <button onClick={() => setActivePanel('free')} className={`-mb-px inline-flex items-center gap-2 border-b-2 px-4 py-3 text-sm font-extrabold ${activePanel === 'free' ? 'border-emerald-600 text-emerald-700' : 'border-transparent text-slate-500 hover:text-slate-800'}`}><Gift size={16} />Pengaturan Gratis <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px]">{freeRules.length}</span></button>
      </div>

      {activePanel === 'prices' ? (
        <>
          <div className="rounded-xl border border-blue-200 bg-blue-50 p-4 text-sm text-blue-900">
            <b>Pengaturan harga:</b> tentukan harga atasan dan bawahan berdasarkan ukuran, lalu tambahkan komponen seperti rompi atau jilbab bila diperlukan. Total seragam dihitung otomatis dari seluruh komponennya. Aturan gratis dikelola terpisah pada tab <b>Pengaturan Gratis</b>.
          </div>
          <div className="flex gap-2 border-b border-slate-200">
            {['LAKI-LAKI', 'PEREMPUAN'].map((g) => <button key={g} onClick={() => setGender(g)} className={`-mb-px border-b-2 px-4 py-3 text-sm font-extrabold ${gender === g ? 'border-emerald-600 text-emerald-700' : 'border-transparent text-slate-500 hover:text-slate-800'}`}>{GENDER_LABELS[g]}</button>)}
          </div>

          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-heading text-lg font-extrabold">A. Seragam Madrasah</h2>
              <button onClick={addUniform} className="btn-ghost !py-2"><Plus size={15} />Tambah Item Seragam</button>
            </div>
            {(current.uniforms || []).map((item) => {
              const isOpen = expanded[item.id] !== false;
              const mainGroups = item.kind === 'single' ? item.groups?.olahraga || [] : [...(item.groups?.atasan || []), ...(item.groups?.bawahan || [])];
              const totalGroups = [...mainGroups, ...(item.extra?.groups || [])];
              return (
                <div key={item.id} className="card !p-0 overflow-hidden">
                  <div className="flex items-center gap-2 p-4">
                    <button type="button" onClick={() => setExpanded((p) => ({ ...p, [item.id]: !isOpen }))} className="flex min-w-0 flex-1 items-center gap-2 text-left">
                      <span className="font-heading font-bold">{item.name}</span>
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-500">{item.kind === 'single' ? '1 ukuran' : 'Atasan + bawahan'}</span>
                      <span className="text-xs text-slate-400">{totalGroups.length} kelompok</span>
                    </button>
                    <button type="button" onClick={() => removeUniform(item.id)} className="rounded-lg p-2 text-red-600 hover:bg-red-50" title="Hapus item seragam"><Trash2 size={16} /></button>
                    {isOpen ? <ChevronUp size={17} className="text-slate-400" /> : <ChevronDown size={17} className="text-slate-400" />}
                  </div>
                  {isOpen && <div className="space-y-3 border-t border-slate-100 p-4">
                    <div><label className="label">Nama Item Seragam</label><input className="input" value={item.name} maxLength={120} onChange={(e) => changeUniformName(item.id, e.target.value)} /></div>
                    {item.kind === 'single' ? (
                      <PriceGroups title="Harga berdasarkan Ukuran Olahraga" groups={item.groups?.olahraga || []} sizes={sizes}
                        onAdd={() => addGroup(item.id, 'olahraga')} onChange={(groupId, patch) => changeGroup(item.id, 'olahraga', groupId, patch)} onRemove={(groupId) => removeGroup(item.id, 'olahraga', groupId)} />
                    ) : (
                      <div className="grid gap-3 xl:grid-cols-2">
                        <PriceGroups title="Harga Atasan (Baju)" groups={item.groups?.atasan || []} sizes={sizes}
                          onAdd={() => addGroup(item.id, 'atasan')} onChange={(groupId, patch) => changeGroup(item.id, 'atasan', groupId, patch)} onRemove={(groupId) => removeGroup(item.id, 'atasan', groupId)} />
                        <PriceGroups title="Harga Bawahan (Celana/Rok)" groups={item.groups?.bawahan || []} sizes={sizes}
                          onAdd={() => addGroup(item.id, 'bawahan')} onChange={(groupId, patch) => changeGroup(item.id, 'bawahan', groupId, patch)} onRemove={(groupId) => removeGroup(item.id, 'bawahan', groupId)} />
                      </div>
                    )}
                    {item.extra ? (
                      <div className="rounded-xl border border-violet-200 bg-violet-50/70 p-3">
                        <div className="mb-2 flex items-center justify-between gap-2">
                          <h4 className="text-sm font-extrabold text-violet-900">Komponen tambahan (harga terpisah)</h4>
                          <button type="button" onClick={() => removeExtra(item.id)} className="rounded-lg p-1.5 text-red-600 hover:bg-red-50" title="Hapus komponen tambahan"><Trash2 size={15} /></button>
                        </div>
                        <div className="mb-3"><label className="label">Nama komponen</label><input className="input" maxLength={120} value={item.extra.name || ''} onChange={(e) => changeExtra(item.id, { name: e.target.value })} placeholder="Contoh: JILBAB / ROMPI" /></div>
                        <PriceGroups title={`Harga ${item.extra.name || 'komponen'} berdasarkan ukuran`} groups={item.extra.groups || []} sizes={sizes}
                          onAdd={() => addExtraGroup(item.id)} onChange={(groupId, patch) => changeExtraGroup(item.id, groupId, patch)} onRemove={(groupId) => removeExtraGroup(item.id, groupId)} />
                        <p className="mt-2 text-[11px] text-violet-800">Acuan ukuran saat menghitung tagihan adalah ukuran baju siswa pada formulir. Contoh: jika ukuran baju siswa M, sistem mengambil harga dari kelompok komponen yang mencakup ukuran M. Kelompok dan nominal komponen ini tetap diatur terpisah dari harga atasan/bawahan seragam.</p>
                      </div>
                    ) : (
                      <button type="button" onClick={() => addExtra(item.id)} className="btn-ghost !py-2 !text-xs"><Plus size={14} />Tambah Komponen Tambahan</button>
                    )}
                  </div>}
                </div>
              );
            })}
            {!current.uniforms.length && <p className="rounded-xl border border-dashed p-6 text-center text-sm text-slate-500">Belum ada item seragam.</p>}
          </section>

          <section className="card space-y-3 !p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div><h2 className="font-heading text-lg font-extrabold">B. Perlengkapan dan Atribut Tambahan</h2><p className="text-xs text-slate-500">Harga tetap per item, tidak mengikuti ukuran.</p></div>
              <button onClick={addEquipment} className="btn-ghost !py-2"><Plus size={15} />Tambah Perlengkapan</button>
            </div>
            <div className="overflow-x-auto">
              <table className="min-w-full">
                <thead><tr><th className="th">No.</th><th className="th">Nama Barang</th><th className="th">Harga (Rp)</th><th className="th">Aksi</th></tr></thead>
                <tbody className="divide-y divide-slate-100">
                  {(current.equipment || []).map((item, i) => <tr key={item.id}>
                    <td className="td w-12">{i + 1}.</td>
                    <td className="td min-w-[240px]"><input className="input !py-2" value={item.name} onChange={(e) => changeEquipment(item.id, { name: e.target.value })} /></td>
                    <td className="td min-w-[180px]"><input className="input !py-2" type="number" min="0" step="1000" value={item.price ?? 0} onChange={(e) => changeEquipment(item.id, { price: e.target.value === '' ? '' : Number(e.target.value) })} /></td>
                    <td className="td"><button onClick={() => removeEquipment(item.id)} className="rounded-lg p-2 text-red-600 hover:bg-red-50" aria-label="Hapus perlengkapan"><Trash2 size={16} /></button></td>
                  </tr>)}
                  {!current.equipment.length && <tr><td colSpan={4} className="p-6 text-center text-sm text-slate-500">Belum ada perlengkapan.</td></tr>}
                </tbody>
              </table>
            </div>
            <div className="flex justify-end border-t border-slate-100 pt-3 text-sm"><span className="mr-3 text-slate-500">Subtotal harga normal:</span><b className="text-emerald-700">{formatRupiah(totalEquipment)}</b></div>
          </section>
        </>
      ) : (
        <section className="space-y-4">
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-950">
            <div className="flex items-center gap-2 font-extrabold"><Gift size={18} />Panel Pengaturan Gratis</div>
            <p className="mt-1">Atur barang apa yang gratis dan kapan fasilitas tersebut berlaku. Pengaturan harga normal tetap berada di tab Pengaturan Harga, sehingga tidak tercampur dengan aturan gratis.</p>
          </div>

          <div className="card space-y-4 !p-4">
            <div><h2 className="font-heading text-lg font-extrabold">Tambah Aturan Gratis</h2><p className="text-xs text-slate-500">Pilih jenis kelamin dan barang yang akan diberikan gratis.</p></div>
            <div className="grid gap-3 md:grid-cols-2">
              <div><label className="label">Diterapkan untuk</label><select className="input" value={ruleGender} onChange={(e) => { setRuleGender(e.target.value); setRuleTarget(''); setRuleScope('item'); }}><option value="LAKI-LAKI">Laki-laki</option><option value="PEREMPUAN">Perempuan</option></select></div>
              <div><label className="label">Barang yang dibuat gratis</label><select className="input" value={selectedFreeTarget} onChange={(e) => { setRuleTarget(e.target.value); setRuleScope('item'); }}>
                {!freeTargets.length && <option value="">Belum ada barang</option>}
                {freeTargets.map((target) => <option key={target.value} value={target.value}>{target.label}</option>)}
              </select></div>
            </div>
            {selectedTargetInfo?.targetType === 'uniform' && <div className="rounded-xl border border-violet-200 bg-violet-50 p-3">
              <label className="label">Cakupan gratis untuk seragam</label>
              <div className="grid gap-2 sm:grid-cols-2">
                <label className={`flex cursor-pointer items-start gap-2 rounded-lg border p-3 ${ruleScope === 'item' ? 'border-violet-400 bg-white' : 'border-violet-100 bg-white/60'}`}><input type="radio" name="freeScope" className="mt-1 accent-violet-700" checked={ruleScope === 'item'} onChange={() => setRuleScope('item')} /><span><b className="block text-sm">Seragam saja</b><span className="text-xs text-slate-500">Hanya atasan dan bawahan, komponen tambahan tetap berbayar.</span></span></label>
                <label className={`flex cursor-pointer items-start gap-2 rounded-lg border p-3 ${ruleScope === 'set' ? 'border-violet-400 bg-white' : 'border-violet-100 bg-white/60'}`}><input type="radio" name="freeScope" className="mt-1 accent-violet-700" checked={ruleScope === 'set'} onChange={() => setRuleScope('set')} /><span><b className="block text-sm">Satu set</b><span className="text-xs text-slate-500">Seragam beserta komponen tambahan seperti jilbab atau rompi ikut gratis.</span></span></label>
              </div>
              {!selectedTargetInfo.hasExtra && <p className="mt-2 text-[11px] text-amber-700">Barang ini belum memiliki komponen tambahan. Pilihan Satu Set saat ini hasilnya sama dengan Seragam Saja.</p>}
            </div>}
            <div><label className="label">Kapan aturan gratis berlaku?</label><select className="input" value={ruleMode} onChange={(e) => setRuleMode(e.target.value)}><option value="always">Gratis untuk semua pendaftar</option><option value="waves">Hanya untuk gelombang tertentu</option></select></div>
            {ruleMode === 'waves' && <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
              <p className="mb-2 text-xs font-bold text-slate-700">Pilih satu atau beberapa gelombang:</p>
              {waves.length ? <div className="flex flex-wrap gap-2">{waves.map((name) => <label key={name} className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold ${ruleWaves.includes(name) ? 'border-emerald-300 bg-emerald-50 text-emerald-800' : 'border-slate-200 bg-white text-slate-600'}`}><input type="checkbox" className="accent-emerald-600" checked={ruleWaves.includes(name)} onChange={(e) => setRuleWaves((prev) => e.target.checked ? [...new Set([...prev, name])] : prev.filter((wave) => wave !== name))} />{name}</label>)}</div> : <p className="text-xs text-amber-700">Belum ada gelombang. Tambahkan gelombang melalui menu Settings terlebih dahulu.</p>}
              {!ruleWaves.length && <p className="mt-2 text-[11px] text-amber-700">Pilih minimal satu gelombang sebelum menambahkan aturan.</p>}
            </div>}
            <div className="flex justify-end"><button type="button" onClick={addFreeRule} className="btn-primary" disabled={!selectedTargetInfo || (ruleMode === 'waves' && !ruleWaves.length)}><Plus size={16} />Tambah Aturan Gratis</button></div>
          </div>

          <div className="card space-y-3 !p-4">
            <div className="flex flex-wrap items-center justify-between gap-2"><div><h2 className="font-heading text-lg font-extrabold">Daftar Aturan Gratis</h2><p className="text-xs text-slate-500">Aturan di sini akan mengubah harga barang menjadi Rp0 bagi pendaftar yang memenuhi kondisi.</p></div><span className="rounded-full bg-emerald-100 px-3 py-1 text-xs font-extrabold text-emerald-800">{freeRules.length} aturan</span></div>
            {!freeRules.length && <div className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500">Belum ada aturan gratis. Tambahkan aturan melalui panel di atas.</div>}
            <div className="space-y-3">
              {freeRules.map((rule) => {
                const targetLabel = getTargetLabel(config, rule);
                const selectedWaves = Array.isArray(rule.waves) ? rule.waves : [];
                const inactiveWaves = selectedWaves.filter((name) => !waves.includes(name));
                const uniform = rule.targetType === 'uniform';
                return <div key={rule.id} className="rounded-xl border border-slate-200 p-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2"><span className="rounded-full bg-slate-100 px-2.5 py-1 text-[10px] font-bold text-slate-700">{GENDER_LABELS[rule.gender]}</span><span className="text-sm font-extrabold text-slate-900">{targetLabel}</span>{uniform && <span className={`rounded-full px-2 py-1 text-[10px] font-bold ${rule.includeExtra ? 'bg-violet-100 text-violet-800' : 'bg-slate-100 text-slate-600'}`}>{rule.includeExtra ? 'Satu Set' : 'Seragam Saja'}</span>}</div>
                      <p className="mt-1 text-xs text-slate-500">{rule.targetType === 'extra' ? 'Komponen tambahan saja' : rule.targetType === 'equipment' ? 'Perlengkapan' : 'Item seragam'}</p>
                    </div>
                    <button type="button" onClick={() => removeFreeRule(rule.id)} className="rounded-lg p-2 text-red-600 hover:bg-red-50" title="Hapus aturan gratis"><Trash2 size={16} /></button>
                  </div>
                  {uniform && <div className="mt-3"><label className="label">Cakupan gratis</label><select className="input !py-2" value={rule.includeExtra ? 'set' : 'item'} onChange={(e) => updateFreeRule(rule.id, { includeExtra: e.target.value === 'set' })}><option value="item">Seragam saja</option><option value="set">Satu set (termasuk rompi/jilbab jika ada)</option></select></div>}
                  <div className="mt-3"><label className="label">Berlaku kapan?</label><select className="input !py-2" value={rule.mode} onChange={(e) => updateFreeRule(rule.id, { mode: e.target.value, waves: e.target.value === 'always' ? [] : (rule.waves || []) })}><option value="always">Gratis untuk semua pendaftar</option><option value="waves">Hanya gelombang tertentu</option></select></div>
                  {rule.mode === 'always' ? <p className="mt-2 rounded-lg bg-emerald-50 p-2 text-xs font-semibold text-emerald-800">Berlaku untuk semua pendaftar {rule.gender === 'PEREMPUAN' ? 'perempuan' : 'laki-laki'}.</p> : <div className="mt-2 rounded-lg bg-slate-50 p-3">
                    <p className="mb-2 text-xs font-bold text-slate-700">Gelombang yang mendapatkan gratis:</p>
                    {waves.length ? <div className="flex flex-wrap gap-2">{waves.map((name) => <label key={name} className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold ${selectedWaves.includes(name) ? 'border-emerald-300 bg-emerald-50 text-emerald-800' : 'border-slate-200 bg-white text-slate-600'}`}><input type="checkbox" className="accent-emerald-600" checked={selectedWaves.includes(name)} onChange={(e) => toggleRuleWave(rule, name, e.target.checked)} />{name}</label>)}</div> : <p className="text-xs text-amber-700">Belum ada gelombang yang tersedia.</p>}
                    {inactiveWaves.length > 0 && <p className="mt-2 text-[11px] text-amber-700">Gelombang lama tetap tersimpan: {inactiveWaves.join(', ')}.</p>}
                    {!selectedWaves.length && <p className="mt-2 text-[11px] text-amber-700">Pilih minimal satu gelombang untuk mengaktifkan aturan.</p>}
                  </div>}
                </div>;
              })}
            </div>
          </div>
        </section>
      )}

      <div className="sticky bottom-3 z-20 flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white/95 p-3 shadow-lg backdrop-blur">
        <p className="text-xs text-slate-500">Perubahan harga dan aturan gratis berlaku setelah disimpan.</p>
        <button onClick={save} disabled={saving} className="btn-primary">{saving ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}Simpan Pengaturan</button>
      </div>
    </div>
  );
}
