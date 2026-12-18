const dailyCounters = new Map();

function todayKey(now = new Date()) {
  return now.toISOString().slice(0, 10);
}

export function checkAndConsumeAiQuota(companyId, limit = Number(process.env.AI_DAILY_QUOTA_PER_TENANT || 200), now = new Date()) {
  const tenant = String(companyId || 'global').trim();
  const safeLimit = Number.isFinite(limit) && limit > 0 ? Math.floor(limit) : 200;
  const day = todayKey(now);
  const key = `${tenant}:${day}`;

  const current = dailyCounters.get(key) || 0;
  const nextReset = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1)).toISOString();

  if (current >= safeLimit) {
    return { allowed: false, used: current, limit: safeLimit, remaining: 0, resetAt: nextReset };
  }

  const used = current + 1;
  dailyCounters.set(key, used);
  return { allowed: true, used, limit: safeLimit, remaining: safeLimit - used, resetAt: nextReset };
}

export function resetAiQuotaCounters() {
  dailyCounters.clear();
}
