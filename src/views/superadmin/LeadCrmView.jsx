import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import clsx from 'clsx';
import { api, unwrap } from '../../lib/api.js';
import { useApi } from '../../hooks/useApi.js';
import { useToast } from '../../context/ToastContext.jsx';
import { asList } from '../../lib/list.js';
import { initials } from '../../lib/format.js';
import { CRM_COLUMNS, CRM_STAGE, fmtLeadPhone, isOverdue } from '../../lib/crm.js';
import { AdminPageHeader } from '../../components/superadmin/AdminKpi.jsx';
import { KanbanBoard } from '../../components/ui/KanbanBoard.jsx';
import { CrmLeadDrawer, LostReasonDialog } from '../../components/superadmin/CrmLeadDrawer.jsx';
import { SkeletonRows } from '../../components/ui/Skeleton.jsx';
import { EmptyState } from '../../components/ui/EmptyState.jsx';

/**
 * Lead CRM: every scraped clinic with a phone, on a Jira-style board.
 * New -> Contacted -> Demo -> Converted, or Lost (with a reason). Drag a card
 * to move it, within a column to reorder it; click it for the details, calls,
 * notes and hand-off to a field agent.
 */

const daysSince = (d) => (d ? Math.floor((Date.now() - new Date(d).getTime()) / 86400000) : null);
const shortDay = (d) => new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });

/** The order value that puts a card before `beforeId` (or last) in a column. */
const orderFor = (list, beforeId) => {
  if (!list.length) return 0;
  if (!beforeId) return list[list.length - 1].crmOrder + 1;
  const i = list.findIndex((x) => x._id === beforeId);
  if (i <= 0) return list[0].crmOrder - 1;
  return (list[i - 1].crmOrder + list[i].crmOrder) / 2;
};

function LeadCard({ lead }) {
  const overdue = lead.crmStage !== CRM_STAGE.CONVERTED && lead.crmStage !== CRM_STAGE.LOST && isOverdue(lead.nextFollowUpAt);
  const age = daysSince(lead.stageChangedAt);
  return (
    <>
      <div className="flex items-start justify-between gap-2">
        <p className="text-xs font-semibold text-slate-900 leading-snug line-clamp-2">{lead.name}</p>
        {lead.assignedTo && (
          <span title={`Field agent: ${lead.assignedTo.name}`} className="w-6 h-6 shrink-0 rounded-full bg-mg-blue text-white text-[9px] font-semibold grid place-items-center">
            {initials(lead.assignedTo.name)}
          </span>
        )}
      </div>
      <div className="mt-1.5 flex items-center gap-1.5 flex-wrap text-[10px]">
        {lead.specialtyGuess && <span className="px-1.5 py-0.5 rounded bg-teal-50 text-mg-teal font-semibold">{lead.specialtyGuess}</span>}
        {lead.city && <span className="text-slate-500"><i className="fa-solid fa-location-dot mr-0.5" aria-hidden="true" />{lead.city}</span>}
        {lead.rating != null && <span className="text-slate-500"><i className="fa-solid fa-star text-amber-400 mr-0.5" aria-hidden="true" />{lead.rating}</span>}
      </div>
      {lead.primaryPhone && (
        <p className="mt-1.5 text-[11px] text-slate-700">
          <i className="fa-solid fa-phone text-[9px] mr-1 text-slate-400" aria-hidden="true" />{fmtLeadPhone(lead.primaryPhone)}
          {lead.phoneKind === 'LANDLINE' && <span className="ml-1.5 px-1 py-0.5 rounded bg-slate-100 text-slate-500 text-[9px] font-semibold">Landline</span>}
        </p>
      )}
      {lead.crmStage === CRM_STAGE.LOST && lead.lostReason && <p className="mt-1.5 text-[10px] text-slate-500 italic truncate">{lead.lostReason}</p>}
      <div className="flex items-center justify-between mt-2 pt-2 border-t border-slate-100 text-[10px]">
        {lead.nextFollowUpAt ? (
          <span className={clsx(overdue ? 'text-rose-600 font-semibold' : 'text-slate-500')}>
            <i className="fa-regular fa-calendar mr-1" aria-hidden="true" />{overdue ? 'Overdue · ' : ''}{shortDay(lead.nextFollowUpAt)}
          </span>
        ) : <span className="text-slate-300">No follow-up</span>}
        {age != null && <span className="text-slate-400" title="Days in this column">{age === 0 ? 'today' : `${age}d`}</span>}
      </div>
    </>
  );
}

export default function LeadCrmView() {
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const openId = params.get('lead');
  const [q, setQ] = useState('');
  const [debouncedQ, setDebouncedQ] = useState('');
  const [city, setCity] = useState('');
  const [assignedTo, setAssignedTo] = useState('');
  const [pendingLost, setPendingLost] = useState(null); // { id, order, resolve }

  useEffect(() => {
    const t = setTimeout(() => setDebouncedQ(q.trim()), 300);
    return () => clearTimeout(t);
  }, [q]);

  const query = new URLSearchParams({ ...(debouncedQ && { q: debouncedQ }), ...(city && { city }), ...(assignedTo && { assignedTo }) }).toString();
  const { data, loading, refetch, setData } = useApi(`/api/leads/crm/board${query ? `?${query}` : ''}`);
  const { data: facets } = useApi('/api/leads/facets');
  const { data: agentsData } = useApi('/api/leads/crm/agents');
  const items = asList(data?.items);
  const agents = asList(agentsData);

  // Fresh numbers when coming back to the tab: someone else may have moved cards.
  useEffect(() => {
    const onFocus = () => refetch();
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [refetch]);

  const byColumn = useMemo(() => {
    const m = Object.fromEntries(CRM_COLUMNS.map((c) => [c.key, []]));
    for (const i of items) m[i.crmStage]?.push(i);
    return m;
  }, [items]);

  const send = useCallback(async (id, stage, order, lostReason) => {
    const before = data;
    // Optimistic: the card moves now; a failure puts it back.
    setData((d) => d && ({
      ...d,
      items: asList(d.items)
        .map((i) => (i._id === id ? { ...i, crmStage: stage, crmOrder: order, ...(lostReason && { lostReason }), stageChangedAt: i.crmStage === stage ? i.stageChangedAt : new Date().toISOString() } : i))
        .sort((a, b) => a.crmOrder - b.crmOrder),
    }));
    try {
      const updated = unwrap(await api.patch(`/api/leads/crm/${id}/stage`, { stage, order, ...(lostReason && { lostReason }) }));
      setData((d) => d && ({ ...d, items: asList(d.items).map((i) => (i._id === id ? { ...i, ...updated } : i)) }));
      return true;
    } catch (e) {
      setData(before);
      toast.error(e.message);
      return false;
    }
  }, [data, setData, toast]);

  /** Move a card; Lost asks for a reason first. Resolves true when it moved. */
  const move = useCallback((id, stage, beforeId = null) => {
    const card = items.find((i) => i._id === id);
    if (!card) return Promise.resolve(false);
    const target = byColumn[stage].filter((x) => x._id !== id);
    const order = orderFor(target, beforeId);
    if (card.crmStage === stage && !beforeId && target.length && target[target.length - 1].crmOrder < card.crmOrder) return Promise.resolve(false);
    if (stage === CRM_STAGE.LOST && card.crmStage !== CRM_STAGE.LOST) {
      return new Promise((resolve) => setPendingLost({ id, order, resolve }));
    }
    return send(id, stage, order);
  }, [items, byColumn, send]);

  const openLead = (id) => setParams((p) => { const n = new URLSearchParams(p); if (id) n.set('lead', id); else n.delete('lead'); return n; }, { replace: true });

  const total = items.length;
  const counts = data?.counts ?? {};
  const columns = CRM_COLUMNS.map((c) => ({ ...c, count: counts[c.key] ?? byColumn[c.key].length }));
  const won = counts.CONVERTED ?? 0;
  const decided = won + (counts.LOST ?? 0);

  return (
    <section className="space-y-6">
      <AdminPageHeader
        icon="fa-table-columns"
        title="Lead CRM"
        subtitle="Clinics from the Lead Scraper, from first call to converted. Drag cards between columns; click one for calls, notes and agent hand-off."
      >
        <div className="flex items-center gap-3 text-xs text-slate-600">
          <span><b className="text-slate-900">{total}</b> on board</span>
          {decided > 0 && <span><b className="text-emerald-700">{Math.round((won / decided) * 100)}%</b> won of decided</span>}
        </div>
        <Link to="/super/lead-scraper" className="h-9 px-3 rounded-lg bg-mg-teal hover:bg-mg-tealDark text-white text-xs font-semibold inline-flex items-center gap-2">
          <i className="fa-solid fa-plus" aria-hidden="true" /> Import leads
        </Link>
      </AdminPageHeader>

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative">
          <i className="fa-solid fa-magnifying-glass absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 text-xs" aria-hidden="true" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search name, phone, city…"
            aria-label="Search the board"
            className="h-9 w-64 pl-8 pr-3 rounded-lg border border-slate-300 bg-white text-sm focus:outline-none focus:border-mg-teal focus:ring-2 focus:ring-mg-teal/20"
          />
        </div>
        <select value={city} onChange={(e) => setCity(e.target.value)} aria-label="City" className="h-9 px-2.5 rounded-lg border border-slate-300 bg-white text-xs">
          <option value="">All cities</option>
          {asList(facets?.cities).map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
        <select value={assignedTo} onChange={(e) => setAssignedTo(e.target.value)} aria-label="Field agent" className="h-9 px-2.5 rounded-lg border border-slate-300 bg-white text-xs">
          <option value="">Any agent</option>
          <option value="none">Not assigned</option>
          {agents.map((a) => <option key={a._id} value={a._id}>{a.name}</option>)}
        </select>
        <p className="ml-auto text-[11px] text-slate-400 hidden md:block">
          <i className="fa-solid fa-arrows-up-down-left-right mr-1" aria-hidden="true" />Drag to move or reorder
        </p>
      </div>

      {loading && !data ? (
        <SkeletonRows rows={6} />
      ) : !total && !debouncedQ && !city && !assignedTo ? (
        <EmptyState icon="doc" title="The board is empty" hint="Upload a Google Maps scraper CSV or run a scrape in the Lead Scraper. Every lead with a phone lands in New." />
      ) : (
        <div className="overflow-x-auto custom-scrollbar pb-2">
          <KanbanBoard
            columns={columns}
            items={items}
            getId={(i) => i._id}
            getColumn={(i) => i.crmStage}
            reorder
            onOpen={(i) => openLead(i._id)}
            onMove={(id, stage, beforeId) => { move(id, stage, beforeId); }}
            renderCard={(lead) => <LeadCard lead={lead} />}
            cardClassName={(l) => (l.crmStage === CRM_STAGE.LOST ? 'opacity-70' : '')}
            gridClassName="grid grid-flow-col auto-cols-[minmax(250px,1fr)] gap-3 min-w-[1290px]"
            emptyText="Drop a card here."
          />
        </div>
      )}

      <CrmLeadDrawer
        leadId={openId}
        onClose={() => openLead(null)}
        onChanged={refetch}
        onMove={(lead, stage) => move(lead._id, stage)}
      />

      <LostReasonDialog
        open={Boolean(pendingLost)}
        onCancel={() => { pendingLost?.resolve(false); setPendingLost(null); }}
        onConfirm={async (reason) => {
          const p = pendingLost;
          setPendingLost(null);
          p.resolve(await send(p.id, CRM_STAGE.LOST, p.order, reason));
        }}
      />
    </section>
  );
}
