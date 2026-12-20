import { asList, asObject } from './list.js';

const ZERO_TOTALS = {
  revenue: 0, cash: 0, upi: 0, card: 0, pettyCash: 0, pettyCount: 0,
  receipts: 0, completed: 0, booked: 0, clinicsWithActivity: 0, activeClinics: 0,
};

/**
 * /api/superadmin/network, shaped once at the boundary so the Super Admin
 * dashboard and the financial audit can read it without guarding every line:
 * lists are always arrays and totals always numbers. Null while there is no
 * usable answer (loading, failed, or not an object).
 */
export const normalizeNetwork = (raw) => {
  const o = asObject(raw);
  if (!o) return null;
  return {
    ...o,
    totals: { ...ZERO_TOTALS, ...(asObject(o.totals) ?? {}) },
    series: asList(o.series),
    byVisitType: asList(o.byVisitType),
    byClinic: asList(o.byClinic),
  };
};
