import { licensingRepo } from '../repositories/licensing.repo.js';
import { HttpError } from '../utils/http-error.js';

const ALLOWED_PERIODS = new Set([1, 3, 6, 12]);

function extractRows(result) {
  if (Array.isArray(result)) return result;
  if (Array.isArray(result?.rows)) return result.rows;
  return [];
}

function calcPrice(plan, { users, modules, period }) {
  const safeUsers = Math.max(1, Number(users));
  const safePeriod = Math.max(1, Number(period));
  const safeModules = Array.isArray(modules) ? modules : [];
  const included = new Set(Array.isArray(plan.includedModules) ? plan.includedModules : []);
  const base = Number(plan.basePricePerUserMonth || 0) * safeUsers;
  const flat = Number(plan.flatPricePerMonth || 0);
  let addons = 0;
  const addonTable = plan.moduleAddons && typeof plan.moduleAddons === 'object' ? plan.moduleAddons : {};
  for (const m of new Set(safeModules)) {
    if (typeof m !== 'string' || included.has(m)) continue;
    if (Object.hasOwn(addonTable, m) && addonTable[m] != null) {
      addons += Number(addonTable[m]);
    }
  }
  const monthly = base + flat + addons;
  const discounts = plan.periodDiscounts && typeof plan.periodDiscounts === 'object'
    ? plan.periodDiscounts
    : { 1: 0, 3: 0.05, 6: 0.10, 12: 0.20 };
  const periodKey = String(safePeriod);
  const dRate = Object.hasOwn(discounts, periodKey) ? Number(discounts[periodKey]) : 0;
  const clampedDiscount = Number.isFinite(dRate) ? Math.min(Math.max(dRate, 0), 1) : 0;
  const monthlyDiscounted = monthly * (1 - clampedDiscount);
  const total = monthlyDiscounted * safePeriod;
  return {
    base,
    flat,
    addons,
    monthly: Math.round(monthly * 100) / 100,
    monthlyDiscounted: Math.round(monthlyDiscounted * 100) / 100,
    total: Math.round(total * 100) / 100,
    discountRate: clampedDiscount,
  };
}

export const licensingService = {
  async listPlans(user) {
    const plans = extractRows(await licensingRepo.listPlans());
    if (user?.role === 'SUPERADMIN') return plans;
    return plans.filter((p) => p.isPublic);
  },

  async savePlan(user, payload) {
    if (user.role !== 'SUPERADMIN') throw new HttpError(403, 'Pouze SUPERADMIN může upravovat tarify.');
    if (!payload?.code || !payload?.name) throw new HttpError(400, 'Vyplň code a name.');
    const rows = extractRows(await licensingRepo.upsertPlan(payload));
    return rows[0] || null;
  },

  async deletePlan(user, code) {
    if (user.role !== 'SUPERADMIN') throw new HttpError(403, 'Pouze SUPERADMIN.');
    await licensingRepo.deletePlan(code);
    return { ok: true };
  },

  async getMyLicense(user) {
    const [license] = extractRows(await licensingRepo.getTenantLicense(user.companyId));
    const [{ count } = { count: 0 }] = extractRows(await licensingRepo.countActiveUsers(user.companyId));
    const isExpired = Boolean(license?.validTo && new Date(license.validTo).getTime() < Date.now());
    return { license: license || null, activeUsers: count, isExpired };
  },

  async quote(_user, payload) {
    const { planCode } = payload || {};
    const users = Number(payload?.users);
    const period = Number(payload?.period);
    const modules = Array.isArray(payload?.modules) ? payload.modules : [];
    if (!planCode) throw new HttpError(400, 'Vyberte balíček.');
    if (!Number.isInteger(users) || users < 1) throw new HttpError(400, 'Počet členů musí být kladné celé číslo.');
    if (!ALLOWED_PERIODS.has(period)) throw new HttpError(400, 'Délka licence musí být 1, 3, 6 nebo 12 měsíců.');
    const [plan] = extractRows(await licensingRepo.getPlanByCode(planCode));
    if (!plan) throw new HttpError(404, `Tarif ${planCode} neexistuje.`);
    const pricing = calcPrice(plan, { users, modules, period });
    return { plan, pricing };
  },

  async subscribe(user) {
    if (user.role !== 'SUPERADMIN') throw new HttpError(403, 'Balíček ani příplatkové moduly může aktivovat pouze SUPERADMIN. Odešlete žádost přes Chat podpory.');
    throw new HttpError(403, 'Licenci přidělujte firmě v modulu Platforma.');
  },

  async assignToCompany(user, payload) {
    if (user.role !== 'SUPERADMIN') throw new HttpError(403, 'Pouze SUPERADMIN může přidělit licenci.');
    const { companyId, planCode } = payload || {};
    const users = Number(payload?.users);
    const period = Number(payload?.period);
    if (!companyId || !planCode) throw new HttpError(400, 'Vyberte firmu a balíček.');
    if (!Number.isInteger(users) || users < 1) throw new HttpError(400, 'Počet členů musí být kladné celé číslo.');
    if (!ALLOWED_PERIODS.has(period)) throw new HttpError(400, 'Délka licence musí být 1, 3, 6 nebo 12 měsíců.');
    const [company] = extractRows(await licensingRepo.getCompany(companyId));
    if (!company) throw new HttpError(404, 'Firma nebyla nalezena.');
    const [plan] = extractRows(await licensingRepo.getPlanByCode(planCode));
    if (!plan) throw new HttpError(404, 'Tarif nenalezen.');
    if (plan.maxUsers && users > plan.maxUsers) throw new HttpError(400, `Tento tarif umožňuje nejvýše ${plan.maxUsers} členů.`);
    const requestedModules = Array.isArray(payload.modules) ? payload.modules : [];
    const includedModules = Array.isArray(plan.includedModules) ? plan.includedModules : [];
    const addonTable = plan.moduleAddons && typeof plan.moduleAddons === 'object' ? plan.moduleAddons : {};
    const addonModules = Array.from(new Set(requestedModules));
    for (const module of addonModules) {
      if (typeof module !== 'string' || !Object.hasOwn(addonTable, module)) {
        throw new HttpError(400, `Modul ${module} není v tomto tarifu dostupný jako příplatek.`);
      }
    }
    const modules = addonModules.filter((module) => !includedModules.includes(module));
    const pricing = calcPrice(plan, { users, modules, period });
    const validFrom = payload.validFrom ? new Date(payload.validFrom) : new Date();
    if (Number.isNaN(validFrom.getTime())) throw new HttpError(400, 'Neplatné datum začátku licence.');
    const validTo = new Date(validFrom);
    validTo.setMonth(validTo.getMonth() + period);

    const [row] = extractRows(await licensingRepo.saveTenantLicense({
      companyId,
      planCode,
      maxUsers: users,
      enabledModules: Array.from(new Set([...includedModules, ...modules])),
      billingPeriod: period,
      priceMonthly: pricing.monthlyDiscounted,
      priceTotal: pricing.total,
      currency: 'CZK',
      validFrom,
      validTo,
      status: 'active',
    }));
    return { license: row, pricing, plan, companyId };
  },

  async getPublicBranding() {
    const rows = extractRows(await licensingRepo.listPlatformSettings());
    const b = rows.find((x) => x.key === 'branding');
    return { name: 'Zoom Pro', primaryColor: '#2563eb', logoUrl: '', ...(b?.value || {}) };
  },

  async listPlatformSettings(user) {
    if (user.role !== 'SUPERADMIN') throw new HttpError(403, 'Pouze SUPERADMIN.');
    return licensingRepo.listPlatformSettings();
  },

  async savePlatformSetting(user, { key, value }) {
    if (user.role !== 'SUPERADMIN') throw new HttpError(403, 'Pouze SUPERADMIN.');
    if (!key) throw new HttpError(400, 'key je povinný.');
    const rows = extractRows(await licensingRepo.setPlatformSetting(key, value));
    return rows[0] || null;
  },
};
