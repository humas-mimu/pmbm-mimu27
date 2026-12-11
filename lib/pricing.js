// Konfigurasi harga dan kalkulasi tagihan PMBM.
export const GENDERS = ['LAKI-LAKI', 'PEREMPUAN'];

const maleEquipment = [
  ['tas', 'TAS SEKOLAH', 0],
  ['kaos-kaki', 'KAOS KAKI (2)', 20000],
  ['sabuk', 'SABUK MADRASAH', 15000],
  ['dasi', 'DASI', 10000],
  ['bet-nama', 'BET NAMA SISWA (4)', 8000],
  ['bet-kelas', 'BET KELAS (2)', 8000],
  ['bet-almamater', 'BET ALMAMATER', 6000],
  ['asduk', 'ASDUK + KOLONG SIAGA', 10000],
  ['buku-tulis', 'BUKU TULIS MADRASAH', 38000],
];
const femaleEquipment = [
  ['tas', 'TAS SEKOLAH', 0],
  ['kaos-kaki', 'KAOS KAKI (2)', 20000],
  ['sabuk', 'SABUK MADRASAH', 15000],
  ['bet-nama', 'BET NAMA SISWA (4)', 8000],
  ['bet-kelas', 'BET KELAS (2)', 8000],
  ['bet-almamater', 'BET ALMAMATER', 6000],
  ['asduk', 'ASDUK + KOLONG SIAGA', 10000],
  ['buku-tulis', 'BUKU TULIS MADRASAH', 38000],
];

const neverFree = () => ({ mode: 'never', waves: [] });
const pair = (id, name, extra = null) => ({
  id,
  name,
  kind: 'pair',
  groups: { atasan: [], bawahan: [] },
  extra: extra ? { ...extra } : null,
});

function createExtra(name, price, sizes = []) {
  return {
    name,
    groups: price == null ? [] : [{ id: 'extra-default', sizes: [...sizes], price }],
  };
}

function defaultExtra(gender, id, sizes = []) {
  if (gender === 'LAKI-LAKI' && id === 'seragam-hijau') return createExtra('ROMPI', null, sizes);
  if (gender === 'PEREMPUAN' && ['seragam-hijau', 'seragam-almamater', 'seragam-pramuka', 'olahraga'].includes(id)) {
    return createExtra('JILBAB', id === 'olahraga' ? 0 : null, sizes);
  }
  return null;
}

function cleanRule(value) {
  const mode = ['always', 'waves'].includes(value?.mode) ? value.mode : 'never';
  const waves = [...new Set((Array.isArray(value?.waves) ? value.waves : [])
    .map((name) => String(name || '').trim()).filter(Boolean))];
  return { mode, waves };
}

function legacyFreeRules(genders) {
  const rules = [];
  for (const gender of GENDERS) {
    const settings = genders[gender] || {};
    for (const item of settings.uniforms || []) {
      const oldUniformRule = cleanRule(item.freeRule);
      if (oldUniformRule.mode !== 'never') {
        // Pada versi sebelumnya, aturan gratis seragam juga menggratiskan komponen tambahannya.
        rules.push({ id: `legacy-uniform-${gender}-${item.id}`, gender, targetType: 'uniform', itemId: item.id, includeExtra: true, ...oldUniformRule });
      }
      const oldExtraRule = cleanRule(item.extra?.freeRule);
      if (item.extra && oldExtraRule.mode !== 'never') {
        rules.push({ id: `legacy-extra-${gender}-${item.id}`, gender, targetType: 'extra', itemId: item.id, includeExtra: false, ...oldExtraRule });
      }
    }
    for (const item of settings.equipment || []) {
      const oldRule = cleanRule(item.freeRule);
      if (oldRule.mode !== 'never') {
        rules.push({ id: `legacy-equipment-${gender}-${item.id}`, gender, targetType: 'equipment', itemId: item.id, includeExtra: false, ...oldRule });
      }
    }
  }
  return rules;
}

export function createDefaultPriceConfig(sizes = []) {
  const normalizedSizes = [...new Set((sizes || []).map((x) => String(x).trim()).filter(Boolean))];
  const sports = (name = 'SETELAN OLAHRAGA', extra = null) => ({
    id: 'olahraga',
    name,
    kind: 'single',
    groups: { olahraga: [{ id: 'olahraga-gratis', sizes: normalizedSizes, price: 0 }] },
    extra: extra ? { ...extra } : null,
  });
  return {
    version: 5,
    freeRules: [],
    genders: {
      'LAKI-LAKI': {
        uniforms: [
          pair('seragam-hijau', 'SERAGAM HIJAU-PUTIH', createExtra('ROMPI', null, normalizedSizes)),
          pair('seragam-almamater', 'SERAGAM ALMAMATER'),
          pair('seragam-pramuka', 'SERAGAM PRAMUKA'),
          sports(),
        ],
        equipment: maleEquipment.map(([id, name, price]) => ({ id, name, price })),
      },
      PEREMPUAN: {
        uniforms: [
          pair('seragam-hijau', 'SERAGAM HIJAU-PUTIH', createExtra('JILBAB', null, normalizedSizes)),
          pair('seragam-almamater', 'SERAGAM ALMAMATER', createExtra('JILBAB', null, normalizedSizes)),
          pair('seragam-pramuka', 'SERAGAM PRAMUKA', createExtra('JILBAB', null, normalizedSizes)),
          sports('SETELAN OLAHRAGA', createExtra('JILBAB', 0, normalizedSizes)),
        ],
        equipment: femaleEquipment.map(([id, name, price]) => ({ id, name, price })),
      },
    },
  };
}

function normalizeFreeRules(rawRules, genders, legacySource = genders) {
  const allRules = [
    ...(Array.isArray(rawRules) ? rawRules : []),
    ...legacyFreeRules(legacySource),
  ];
  const seen = new Set();
  const normalized = [];
  for (const raw of allRules) {
    const gender = GENDERS.includes(raw?.gender) ? raw.gender : null;
    const targetType = ['uniform', 'extra', 'equipment'].includes(raw?.targetType) ? raw.targetType : null;
    const itemId = String(raw?.itemId || '').trim();
    const rule = cleanRule(raw);
    if (!gender || !targetType || !itemId || rule.mode === 'never') continue;
    const genderSettings = genders[gender];
    const uniform = genderSettings?.uniforms?.find((item) => item.id === itemId);
    const equipment = genderSettings?.equipment?.find((item) => item.id === itemId);
    if (targetType === 'uniform' && !uniform) continue;
    if (targetType === 'extra' && !uniform?.extra) continue;
    if (targetType === 'equipment' && !equipment) continue;
    const includeExtra = targetType === 'uniform' && raw?.includeExtra === true;
    const signature = [gender, targetType, itemId, includeExtra ? 'set' : 'item', rule.mode, [...rule.waves].sort().join('|')].join('::');
    if (seen.has(signature)) continue;
    seen.add(signature);
    normalized.push({
      id: String(raw.id || `free-${normalized.length + 1}-${itemId}`).slice(0, 100),
      gender,
      targetType,
      itemId,
      includeExtra,
      mode: rule.mode,
      waves: rule.mode === 'waves' ? rule.waves : [],
    });
  }
  return normalized;
}

function normalizeExtraConfig(extra, sizes = []) {
  if (!extra) return null;
  let groups;
  if (Array.isArray(extra.groups)) {
    groups = extra.groups.map((group) => ({ ...group, sizes: Array.isArray(group.sizes) ? group.sizes : [] }));
  } else {
    // Kompatibilitas konfigurasi lama: satu harga flat diterapkan ke semua ukuran
    // yang aktif. Admin kemudian dapat memecah kelompok ini menjadi harga berbeda.
    const legacyPrice = extra.price;
    const validLegacyPrice = legacyPrice != null && String(legacyPrice).trim() !== '' && Number.isSafeInteger(Number(legacyPrice)) && Number(legacyPrice) >= 0;
    groups = validLegacyPrice && sizes.length
      ? [{ id: 'extra-legacy-all-sizes', sizes: [...sizes], price: Number(legacyPrice) }]
      : [];
  }
  return { name: String(extra.name || 'KOMPONEN TAMBAHAN'), groups };
}

export function normalizePriceConfig(value, sizes = []) {
  if (!value || typeof value !== 'object' || !value.genders) return createDefaultPriceConfig(sizes);
  const fallback = createDefaultPriceConfig(sizes);
  const genders = {};
  for (const gender of GENDERS) {
    const src = value.genders[gender] || fallback.genders[gender];
    const uniforms = Array.isArray(src.uniforms) ? src.uniforms : fallback.genders[gender].uniforms;
    genders[gender] = {
      uniforms: uniforms.map((item) => {
        const hasExtraSetting = Object.prototype.hasOwnProperty.call(item, 'extra');
        const extra = hasExtraSetting ? item.extra : defaultExtra(gender, item.id, sizes);
        const name = !hasExtraSetting && extra
          ? String(item.name || '').replace(/\s*\+\s*(?:ROMPI|JILBAB)$/i, '').trim()
          : item.name;
        const normalized = { ...item, name, extra: normalizeExtraConfig(extra, sizes) };
        delete normalized.freeRule;
        if (normalized.extra) delete normalized.extra.freeRule;
        return normalized;
      }),
      equipment: (Array.isArray(src.equipment) ? src.equipment : fallback.genders[gender].equipment)
        .map((item) => {
          const normalized = { ...item };
          delete normalized.freeRule;
          return normalized;
        }),
    };
  }
  return {
    version: 5,
    genders,
    freeRules: normalizeFreeRules(value.freeRules, genders, value.genders),
  };
}

// Kelompok harga komponen tambahan disimpan dalam kolom JSONB tersendiri agar
// keberadaan dan hasil simpan dapat diverifikasi tanpa bergantung pada nested
// property di price_config. Struktur: { GENDER: { uniformId: { name, groups } } }.
export function extractPriceComponentGroups(rawConfig) {
  const config = normalizePriceConfig(rawConfig, []);
  const output = {};
  for (const gender of GENDERS) {
    output[gender] = {};
    for (const item of config.genders[gender]?.uniforms || []) {
      if (!item.extra) continue;
      output[gender][item.id] = {
        name: String(item.extra.name || 'KOMPONEN TAMBAHAN'),
        groups: (Array.isArray(item.extra.groups) ? item.extra.groups : []).map((group) => ({
          id: String(group.id || ''),
          sizes: (Array.isArray(group.sizes) ? group.sizes : []).map(String),
          price: Number(group.price),
        })),
      };
    }
  }
  return output;
}

export function mergePriceComponentGroups(rawConfig, rawComponentGroups, sizes = []) {
  const config = normalizePriceConfig(rawConfig, sizes);
  if (!rawComponentGroups || typeof rawComponentGroups !== 'object' || Array.isArray(rawComponentGroups)) return config;
  for (const gender of GENDERS) {
    const entries = rawComponentGroups[gender];
    if (!entries || typeof entries !== 'object' || Array.isArray(entries)) continue;
    for (const item of config.genders[gender]?.uniforms || []) {
      const stored = entries[item.id];
      if (!stored || typeof stored !== 'object') continue;
      item.extra = {
        name: String(stored.name || item.extra?.name || 'KOMPONEN TAMBAHAN'),
        groups: (Array.isArray(stored.groups) ? stored.groups : []).map((group) => ({
          id: String(group.id || ''),
          sizes: (Array.isArray(group.sizes) ? group.sizes : []).map(String),
          price: group.price,
        })),
      };
    }
  }
  return config;
}

function findSizePrice(groups, size) {
  if (!size) return { price: null, reason: 'Ukuran belum diisi.' };
  const group = (Array.isArray(groups) ? groups : []).find((g) => Array.isArray(g.sizes) && g.sizes.includes(String(size)));
  if (!group) return { price: null, reason: `Harga ukuran ${size} belum diatur.` };
  const n = Number(group.price);
  if (String(group.price ?? '').trim() === '' || !Number.isFinite(n) || n < 0) {
    return { price: null, reason: `Harga ukuran ${size} tidak valid.` };
  }
  return { price: Math.round(n), reason: null };
}

function readExtraPrice(extra, itemName, size) {
  if (!extra) return { price: 0, reason: null };
  const result = findSizePrice(extra.groups, size);
  if (result.reason) {
    return { price: null, reason: `Harga ${extra.name || 'komponen tambahan'} pada ${itemName}: ${result.reason}` };
  }
  return result;
}

function freeRuleApplies(rule, waveName) {
  if (rule?.mode === 'always') return true;
  if (rule?.mode !== 'waves' || !waveName) return false;
  const current = String(waveName).trim().toLocaleLowerCase('id-ID');
  return (rule.waves || []).some((name) => String(name).trim().toLocaleLowerCase('id-ID') === current);
}

function isFreeFor(config, gender, targetType, itemId, waveName, includeExtra = false) {
  return (config.freeRules || []).some((rule) =>
    rule.gender === gender &&
    rule.targetType === targetType &&
    rule.itemId === itemId &&
    (targetType !== 'uniform' || !!rule.includeExtra === !!includeExtra) &&
    freeRuleApplies(rule, waveName)
  );
}

export function calculateInvoice(registrant, rawConfig, sizes = []) {
  const config = normalizePriceConfig(rawConfig, sizes);
  const gender = registrant?.jenis_kelamin === 'PEREMPUAN' ? 'PEREMPUAN' : 'LAKI-LAKI';
  const settings = config.genders[gender];
  const waveName = registrant?.gelombang || null;
  const errors = [];

  const uniforms = (settings.uniforms || []).map((item) => {
    const itemFree = isFreeFor(config, gender, 'uniform', item.id, waveName, false);
    const setFree = isFreeFor(config, gender, 'uniform', item.id, waveName, true);
    let basePrice = null;
    let sizeLabel = '-';
    let atasanPrice = null;
    let bawahanPrice = null;
    let baseError = null;
    const components = [];

    if (item.kind === 'single') {
      const size = registrant.ukuran_olahraga;
      sizeLabel = size || '-';
      const isBaseFree = itemFree || setFree;
      const result = isBaseFree ? { price: 0, reason: null } : findSizePrice(item.groups?.olahraga, size);
      basePrice = result.price;
      baseError = result.reason;
      components.push({ label: item.name, size_label: size || null, price: result.price, is_free: isBaseFree });
    } else {
      const isBaseFree = itemFree || setFree;
      const top = isBaseFree ? { price: 0, reason: null } : findSizePrice(item.groups?.atasan, registrant.ukuran_baju);
      const bottom = isBaseFree ? { price: 0, reason: null } : findSizePrice(item.groups?.bawahan, registrant.ukuran_bawahan);
      atasanPrice = top.price;
      bawahanPrice = bottom.price;
      sizeLabel = `${registrant.ukuran_baju || '-'} + ${registrant.ukuran_bawahan || '-'}`;
      if (top.reason) errors.push(`${item.name} (atasan): ${top.reason}`);
      if (bottom.reason) errors.push(`${item.name} (bawahan): ${bottom.reason}`);
      baseError = top.reason || bottom.reason || null;
      basePrice = top.price == null || bottom.price == null ? null : top.price + bottom.price;
      components.push(
        { label: 'Atasan', size_label: registrant.ukuran_baju || null, price: top.price, is_free: isBaseFree },
        { label: 'Bawahan', size_label: registrant.ukuran_bawahan || null, price: bottom.price, is_free: isBaseFree },
      );
    }

    // Rompi/jilbab menggunakan ukuran atasan (ukuran_baju) siswa.
    // Tiap komponen dapat memiliki kelompok harga yang berbeda dari kelompok atasan seragam.
    const extraSize = registrant.ukuran_baju || null;
    const extraFree = !!item.extra && (setFree || isFreeFor(config, gender, 'extra', item.id, waveName));
    const extra = !item.extra
      ? { price: 0, reason: null }
      : extraFree
        ? { price: 0, reason: null }
        : readExtraPrice(item.extra, item.name, extraSize);
    if (extra.reason) errors.push(extra.reason);
    if (item.extra) {
      components.push({ label: item.extra.name || 'Komponen tambahan', size_label: extraSize, price: extra.price, is_free: extraFree });
    }
    if (baseError && item.kind === 'single') errors.push(`${item.name}: ${baseError}`);
    const price = basePrice == null || extra.price == null ? null : basePrice + extra.price;
    return {
      id: item.id,
      name: item.name,
      kind: item.kind === 'single' ? 'single' : 'pair',
      size_label: sizeLabel,
      atasan_price: atasanPrice,
      bawahan_price: bawahanPrice,
      base_price: basePrice,
      extra_name: item.extra?.name || null,
      extra_price: item.extra ? extra.price : null,
      extra_size: item.extra ? extraSize : null,
      components,
      is_free: itemFree || setFree,
      set_is_free: setFree,
      price,
      error: baseError || extra.reason || null,
    };
  });

  const equipment = (settings.equipment || []).map((item) => {
    const isFree = isFreeFor(config, gender, 'equipment', item.id, waveName);
    const price = Number(item.price);
    const valid = isFree || (item.price != null && String(item.price).trim() !== '' && Number.isSafeInteger(price) && price >= 0);
    if (!valid) errors.push(`${item.name}: harga belum valid.`);
    return { id: item.id, name: item.name, price: isFree ? 0 : valid ? price : null, is_free: isFree };
  });

  const uniformsComplete = uniforms.every((x) => x.price != null);
  const equipmentComplete = equipment.every((x) => x.price != null);
  const uniformTotal = uniformsComplete ? uniforms.reduce((sum, x) => sum + x.price, 0) : null;
  const equipmentTotal = equipmentComplete ? equipment.reduce((sum, x) => sum + x.price, 0) : null;
  const grandTotal = uniformTotal == null || equipmentTotal == null ? null : uniformTotal + equipmentTotal;
  return {
    gender,
    wave: waveName,
    sizes: { atasan: registrant.ukuran_baju || null, bawahan: registrant.ukuran_bawahan || null, olahraga: registrant.ukuran_olahraga || null },
    uniforms,
    equipment,
    uniform_total: uniformTotal,
    equipment_total: equipmentTotal,
    grand_total: grandTotal,
    complete: grandTotal != null,
    errors,
  };
}

function validateRule(rule, index) {
  const id = String(rule?.id || '').trim();
  const gender = String(rule?.gender || '');
  const targetType = String(rule?.targetType || '');
  const itemId = String(rule?.itemId || '').trim();
  const mode = String(rule?.mode || '');
  const waves = [...new Set((Array.isArray(rule?.waves) ? rule.waves : [])
    .map((name) => String(name || '').trim()).filter(Boolean))];
  if (!id || id.length > 100 || !GENDERS.includes(gender) || !['uniform', 'extra', 'equipment'].includes(targetType) || !itemId || itemId.length > 80 || !['always', 'waves'].includes(mode)) {
    return { error: `Aturan gratis nomor ${index + 1} tidak valid.` };
  }
  if (waves.length > 50 || waves.some((name) => name.length > 60)) return { error: `Daftar gelombang pada aturan gratis nomor ${index + 1} tidak valid.` };
  if (mode === 'waves' && waves.length === 0) return { error: `Pilih minimal satu gelombang pada aturan gratis nomor ${index + 1}.` };
  return {
    rule: {
      id,
      gender,
      targetType,
      itemId,
      includeExtra: targetType === 'uniform' && rule.includeExtra === true,
      mode,
      waves: mode === 'waves' ? waves : [],
    },
  };
}

export function validatePriceConfig(input) {
  if (!input || typeof input !== 'object' || !input.genders) return { error: 'Format konfigurasi harga tidak valid.' };
  const normalized = normalizePriceConfig(input, []);
  const out = { version: 5, genders: {} };
  for (const gender of GENDERS) {
    const src = normalized.genders[gender];
    if (!src || !Array.isArray(src.uniforms) || !Array.isArray(src.equipment)) return { error: `Konfigurasi ${gender} tidak lengkap.` };
    if (src.uniforms.length > 30 || src.equipment.length > 100) return { error: 'Jumlah item terlalu banyak.' };
    const uniformIds = new Set();
    const uniforms = [];
    for (const item of src.uniforms) {
      const id = String(item.id || '').trim();
      const name = String(item.name || '').trim().replace(/\s+/g, ' ');
      if (!id || id.length > 80 || !name || name.length > 120 || uniformIds.has(id)) return { error: `Nama atau ID item seragam ${gender} tidak valid.` };
      uniformIds.add(id);
      const kind = item.kind === 'single' ? 'single' : 'pair';
      const groupKeys = kind === 'single' ? ['olahraga'] : ['atasan', 'bawahan'];
      const groups = {};
      for (const key of groupKeys) {
        const list = Array.isArray(item.groups?.[key]) ? item.groups[key] : [];
        if (list.length > 100) return { error: `Terlalu banyak kelompok harga pada ${name}.` };
        const used = new Set();
        groups[key] = [];
        for (const g of list) {
          const gid = String(g.id || '').trim();
          const groupSizes = [...new Set((Array.isArray(g.sizes) ? g.sizes : []).map((s) => String(s).trim()).filter(Boolean))];
          const price = Number(g.price);
          if (!gid || gid.length > 80 || groupSizes.some((s) => s.length > 10) || groupSizes.some((s) => used.has(s)) || String(g.price ?? '').trim() === '' || !Number.isSafeInteger(price) || price < 0 || price > 1000000000) {
            return { error: `Kelompok harga ${key} pada ${name} tidak valid. Periksa ukuran dan nominal.` };
          }
          groupSizes.forEach((s) => used.add(s));
          groups[key].push({ id: gid, sizes: groupSizes, price });
        }
      }

      let extra = null;
      if (item.extra != null) {
        const extraName = String(item.extra.name || '').trim().replace(/\s+/g, ' ');
        const extraGroupsInput = Array.isArray(item.extra.groups) ? item.extra.groups : [];
        if (!extraName || extraName.length > 120) return { error: `Nama komponen tambahan ${name} tidak valid.` };
        if (extraGroupsInput.length > 100) return { error: `Terlalu banyak kelompok harga untuk ${extraName} pada ${name}.` };
        const usedExtraSizes = new Set();
        const extraGroups = [];
        for (const group of extraGroupsInput) {
          const groupId = String(group.id || '').trim();
          const groupSizes = [...new Set((Array.isArray(group.sizes) ? group.sizes : []).map((size) => String(size).trim()).filter(Boolean))];
          const price = Number(group.price);
          if (!groupId || groupId.length > 80 || groupSizes.some((size) => size.length > 10) || groupSizes.some((size) => usedExtraSizes.has(size)) || String(group.price ?? '').trim() === '' || !Number.isSafeInteger(price) || price < 0 || price > 1000000000) {
            return { error: `Kelompok harga ${extraName} pada ${name} tidak valid. Periksa ukuran dan nominal.` };
          }
          groupSizes.forEach((size) => usedExtraSizes.add(size));
          extraGroups.push({ id: groupId, sizes: groupSizes, price });
        }
        extra = { name: extraName, groups: extraGroups };
      }
      uniforms.push({ id, name, kind, groups, extra });
    }
    const equipmentIds = new Set();
    const equipment = [];
    for (const item of src.equipment) {
      const id = String(item.id || '').trim();
      const name = String(item.name || '').trim().replace(/\s+/g, ' ');
      const price = Number(item.price);
      if (!id || id.length > 80 || !name || name.length > 120 || equipmentIds.has(id) || String(item.price ?? '').trim() === '' || !Number.isSafeInteger(price) || price < 0 || price > 1000000000) {
        return { error: `Item perlengkapan ${gender} tidak valid.` };
      }
      equipmentIds.add(id);
      equipment.push({ id, name, price });
    }
    out.genders[gender] = { uniforms, equipment };
  }

  const rules = Array.isArray(normalized.freeRules) ? normalized.freeRules : [];
  if (rules.length > 300) return { error: 'Jumlah aturan gratis terlalu banyak.' };
  out.freeRules = [];
  for (let i = 0; i < rules.length; i += 1) {
    const checked = validateRule(rules[i], i);
    if (checked.error) return checked;
    const rule = checked.rule;
    const settings = out.genders[rule.gender];
    const uniform = settings.uniforms.find((item) => item.id === rule.itemId);
    const equipment = settings.equipment.find((item) => item.id === rule.itemId);
    if (rule.targetType === 'uniform' && !uniform) return { error: `Barang seragam pada aturan gratis nomor ${i + 1} tidak ditemukan.` };
    if (rule.targetType === 'extra' && !uniform?.extra) return { error: `Komponen tambahan pada aturan gratis nomor ${i + 1} tidak ditemukan.` };
    if (rule.targetType === 'equipment' && !equipment) return { error: `Barang perlengkapan pada aturan gratis nomor ${i + 1} tidak ditemukan.` };
    out.freeRules.push(rule);
  }
  return { config: out };
}

export const formatRupiah = (value) => value == null ? 'Belum diatur' : new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(value);
