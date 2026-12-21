// Lead CRM board columns, in pipeline order. Same shape as lib/tickets.js COLUMNS.
export const CRM_STAGE = { NEW: 'NEW', CONTACTED: 'CONTACTED', DEMO: 'DEMO', CONVERTED: 'CONVERTED', LOST: 'LOST' };

export const CRM_COLUMNS = [
  { key: CRM_STAGE.NEW, label: 'New', accent: 'border-t-blue-500', chip: 'bg-blue-100 text-blue-800', dot: 'bg-blue-500' },
  { key: CRM_STAGE.CONTACTED, label: 'Contacted', accent: 'border-t-amber-500', chip: 'bg-amber-100 text-amber-800', dot: 'bg-amber-500' },
  { key: CRM_STAGE.DEMO, label: 'Demo', accent: 'border-t-violet-500', chip: 'bg-violet-100 text-violet-800', dot: 'bg-violet-500' },
  { key: CRM_STAGE.CONVERTED, label: 'Converted', accent: 'border-t-emerald-500', chip: 'bg-emerald-100 text-emerald-800', dot: 'bg-emerald-500' },
  { key: CRM_STAGE.LOST, label: 'Lost', accent: 'border-t-slate-400', chip: 'bg-slate-200 text-slate-700', dot: 'bg-slate-400' },
];

export const STAGE_BY_KEY = Object.fromEntries(CRM_COLUMNS.map((c) => [c.key, c]));

export const LOST_REASONS = ['Not interested', 'Already uses another software', 'Too expensive', 'Clinic closed', 'Wrong number', 'Not reachable'];

/** "+91 89287 00300", or the landline as stored. */
export const fmtLeadPhone = (p) => (p && p.length === 10 ? `+91 ${p.slice(0, 5)} ${p.slice(5)}` : p || '');

export const isOverdue = (d) => Boolean(d) && new Date(d) < new Date();
