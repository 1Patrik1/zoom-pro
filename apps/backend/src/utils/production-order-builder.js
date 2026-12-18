export function normalizeBomItems(rawItems = []) {
  if (!Array.isArray(rawItems) || rawItems.length === 0) {
    return { ok: false, error: 'Kusovník (BOM) nesmí být prázdný.' };
  }
  const normalized = [];
  for (const raw of rawItems) {
    if (!raw || typeof raw !== 'object') continue;
    const qty = Number(raw.qty ?? raw.count ?? raw.quantity ?? 1);
    const areaPerUnit = Number(raw.surfaceArea ?? raw.areaM2 ?? raw.area ?? 0);
    const weightPerUnit = Number(raw.weight ?? raw.weightKg ?? raw.kg ?? 0);
    if (!Number.isFinite(qty) || qty <= 0 || qty > 10000) {
      return { ok: false, error: 'Neplatné množství položky v BOM.' };
    }
    const name = String(raw.name || raw.label || raw.type || raw.part || 'VZT díl').trim().slice(0, 140);
    const sku = String(raw.sku || raw.code || '').trim().slice(0, 64);
    const discipline = String(raw.discipline || raw.medium || 'vzt').trim().toLowerCase().slice(0, 24);
    const shape = String(raw.shape || 'round').trim().toLowerCase().slice(0, 24);
    const areaM2 = Number.isFinite(areaPerUnit) && areaPerUnit > 0 ? Number((areaPerUnit * qty).toFixed(3)) : 0;
    const weightKg = Number.isFinite(weightPerUnit) && weightPerUnit > 0 ? Number((weightPerUnit * qty).toFixed(2)) : 0;
    normalized.push({ name, sku, discipline, shape, qty, areaM2, weightKg });
  }
  if (!normalized.length) {
    return { ok: false, error: 'Kusovník neobsahuje žádné platné položky.' };
  }
  const totalAreaM2 = Number(normalized.reduce((s, x) => s + x.areaM2, 0).toFixed(2));
  const totalWeightKg = Number(normalized.reduce((s, x) => s + x.weightKg, 0).toFixed(2));
  const orderNumber = 'VZ-' + new Date().toISOString().slice(0, 10).replace(/-/g, '') + '-' + Math.floor(1000 + Math.random() * 9000);
  return { ok: true, items: normalized, totalAreaM2, totalWeightKg, orderNumber };
}
