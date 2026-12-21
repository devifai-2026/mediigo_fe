import { useEffect, useState } from 'react';
import clsx from 'clsx';
import { api, unwrap } from '../../lib/api.js';
import { useApi } from '../../hooks/useApi.js';
import { useToast } from '../../context/ToastContext.jsx';
import { asList } from '../../lib/list.js';
import { CRM_COLUMNS, STAGE_BY_KEY, CRM_STAGE, LOST_REASONS, fmtLeadPhone, isOverdue } from '../../lib/crm.js';
import { Modal } from '../ui/Modal.jsx';
import { Button } from '../ui/Button.jsx';

const when = (d) => new Date(d).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
const dateInput = (d) => (d ? new Date(new Date(d).getTime() + 5.5 * 3_600_000).toISOString().slice(0, 10) : '');
// A follow-up date means 10 am IST that day.
const fromDateInput = (v) => (v ? new Date(`${v}T10:00:00+05:30`).toISOString() : null);

const ACTIVITY_ICON = {
  STAGE: 'fa-arrow-right-arrow-left text-violet-500',
  NOTE: 'fa-note-sticky text-amber-500',
  CALL: 'fa-phone text-emerald-600',
  ASSIGN: 'fa-user-tie text-mg-blue',
  ADDED: 'fa-plus text-slate-500',
};

const activityText = (a) => {
  if (a.type === 'STAGE') return <>Moved <b>{STAGE_BY_KEY[a.from]?.label ?? a.from}</b> → <b>{STAGE_BY_KEY[a.to]?.label ?? a.to}</b></>;
  if (a.type === 'ASSIGN') return <>Assigned to <b>{a.to}</b></>;
  if (a.type === 'CALL') return 'Logged a call';
  if (a.type === 'ADDED') return 'Added to the board';
  return 'Note';
};

/** Asks why a lead was lost; the board requires a reason. */
export function LostReasonDialog({ open, onCancel, onConfirm }) {
  const [reason, setReason] = useState('');
  useEffect(() => { if (open) setReason(''); }, [open]);
  return (
    <Modal open={open} onClose={onCancel} title="Mark as lost" subtitle="Why did this lead not go ahead?" size="sm">
      <div className="flex flex-wrap gap-1.5">
        {LOST_REASONS.map((r) => (
          <button key={r} type="button" onClick={() => setReason(r)} className={clsx('px-2.5 py-1 rounded-full text-[11px] border', reason === r ? 'bg-mg-blue text-white border-mg-blue' : 'border-slate-200 text-slate-600 hover:border-slate-300')}>{r}</button>
        ))}
      </div>
      <textarea
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        maxLength={300}
        rows={3}
        placeholder="Or write the reason"
        aria-label="Reason"
        className="mt-3 w-full px-3 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:border-mg-teal focus:ring-2 focus:ring-mg-teal/20"
      />
      <div className="mt-4 flex justify-end gap-2">
        <Button variant="secondary" onClick={onCancel}>Cancel</Button>
        <Button variant="danger" disabled={!reason.trim()} onClick={() => onConfirm(reason.trim())}>Mark as lost</Button>
      </div>
    </Modal>
  );
}

/** One lead: details, stage, calls and notes, and hand-off to a field agent. */
export function CrmLeadDrawer({ leadId, onClose, onChanged, onMove }) {
  const toast = useToast();
  const { data: lead, loading, setData } = useApi(leadId ? `/api/leads/crm/${leadId}` : null, { skip: !leadId });
  const { data: agentsData } = useApi('/api/leads/crm/agents', { skip: !leadId });
  const agents = asList(agentsData);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(null);
  const [followUp, setFollowUp] = useState('');
  const [agentId, setAgentId] = useState('');

  useEffect(() => {
    setNote('');
    setAgentId('');
  }, [leadId]);
  useEffect(() => { setFollowUp(dateInput(lead?.nextFollowUpAt)); }, [lead?.nextFollowUpAt]);

  const run = async (key, fn, msg) => {
    setBusy(key);
    try {
      const next = unwrap(await fn());
      if (next && next._id) setData(next);
      if (msg) toast.success(msg);
      onChanged?.();
      return next;
    } catch (e) {
      toast.error(e.message);
      return null;
    } finally {
      setBusy(null);
    }
  };

  const log = (type) => run(type, () => api.post(`/api/leads/crm/${leadId}/activity`, { type, note }), type === 'CALL' ? 'Call logged' : 'Note added')
    .then((r) => { if (r) setNote(''); });
  const saveFollowUp = () => run('follow', () => api.post(`/api/leads/crm/${leadId}/activity`, { type: 'NOTE', note: '', nextFollowUpAt: fromDateInput(followUp) }), 'Follow-up saved');
  const assign = () => run('assign', () => api.post(`/api/leads/crm/${leadId}/assign`, { agentId, ...(followUp && { nextVisitAt: fromDateInput(followUp) }) }), 'Added to the agent’s follow-ups')
    .then((r) => { if (r) setAgentId(''); });

  const moveTo = async (stage) => {
    if (!lead || stage === lead.crmStage) return;
    const ok = await onMove?.(lead, stage);
    if (ok) setData((l) => ({ ...l, crmStage: stage }));
  };

  const stage = STAGE_BY_KEY[lead?.crmStage];
  const isMobile = lead?.phoneKind === 'MOBILE';

  return (
    <Modal open={Boolean(leadId)} onClose={onClose} title={lead?.name ?? 'Lead'} eyebrow={stage ? `Lead CRM · ${stage.label}` : 'Lead CRM'} size="xl">
      {loading && !lead ? (
        <p className="text-sm text-slate-500 py-8 text-center">Loading…</p>
      ) : !lead ? null : (
        <div className="grid gap-5 lg:grid-cols-5">
          <div className="lg:col-span-3 space-y-4">
            {lead.crmStage ? (
              <div className="flex flex-wrap gap-1.5">
                {CRM_COLUMNS.map((c) => (
                  <button
                    key={c.key}
                    type="button"
                    onClick={() => moveTo(c.key)}
                    className={clsx(
                      'px-3 py-1.5 rounded-full text-xs font-semibold border transition',
                      lead.crmStage === c.key ? `${c.chip} border-transparent` : 'bg-white border-slate-200 text-slate-500 hover:text-slate-800',
                    )}
                  >
                    <span className={clsx('inline-block w-1.5 h-1.5 rounded-full mr-1.5 align-middle', c.dot)} />{c.label}
                  </button>
                ))}
              </div>
            ) : <p className="text-xs text-slate-500">Not on the board yet. Assign it or add it from the Lead Scraper.</p>}
            {lead.crmStage === CRM_STAGE.LOST && lead.lostReason && (
              <p className="text-xs rounded-lg bg-slate-100 px-3 py-2 text-slate-700"><b>Lost:</b> {lead.lostReason}</p>
            )}

            <div className="flex flex-wrap items-center gap-2">
              {lead.primaryPhone && (
                <a href={`tel:+91${lead.primaryPhone}`} className="h-9 px-3 rounded-lg bg-mg-teal hover:bg-mg-tealDark text-white text-xs font-semibold inline-flex items-center gap-2">
                  <i className="fa-solid fa-phone" aria-hidden="true" /> {fmtLeadPhone(lead.primaryPhone)}
                </a>
              )}
              {isMobile && (
                <a href={`https://wa.me/91${lead.primaryPhone}`} target="_blank" rel="noreferrer" className="h-9 px-3 rounded-lg border border-emerald-300 text-emerald-700 hover:bg-emerald-50 text-xs font-semibold inline-flex items-center gap-2">
                  <i className="fa-brands fa-whatsapp" aria-hidden="true" /> WhatsApp
                </a>
              )}
              {lead.phoneKind === 'LANDLINE' && <span className="px-2 py-1 rounded bg-slate-100 text-slate-600 text-[11px] font-semibold">Landline, no WhatsApp</span>}
              {asList(lead.phones).slice(1).map((p) => <a key={p} href={`tel:+91${p}`} className="text-xs text-mg-blue hover:underline">{fmtLeadPhone(p)}</a>)}
            </div>

            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2.5 text-xs bg-mg-surface/60 rounded-lg p-3">
              {[
                ['Categories', lead.categories],
                ['Specialty (guess)', lead.specialtyGuess],
                ['Address', lead.address],
                ['City', [lead.city, lead.state, lead.pincode].filter(Boolean).join(', ')],
                ['Google rating', lead.rating != null ? `${lead.rating} ★ (${lead.reviewCount ?? 0} reviews)${lead.claimed === false ? ' · listing not claimed' : ''}` : null],
                ['Email', lead.email],
                ['Imported from', lead.batchId?.fileName],
                ['Same number as', lead.duplicateOf?.label],
              ].filter(([, v]) => v).map(([k, v]) => (
                <div key={k} className={clsx(k === 'Address' && 'sm:col-span-2')}>
                  <dt className="text-[10px] uppercase tracking-wide text-slate-400">{k}</dt>
                  <dd className="text-slate-800 break-words">{v}</dd>
                </div>
              ))}
            </dl>
            <div className="flex flex-wrap gap-3 text-xs">
              {lead.mapsUrl && <a href={lead.mapsUrl} target="_blank" rel="noreferrer" className="text-mg-blue hover:underline"><i className="fa-solid fa-map-location-dot mr-1" aria-hidden="true" />Google Maps</a>}
              {lead.website && <a href={lead.website} target="_blank" rel="noreferrer" className="text-mg-blue hover:underline"><i className="fa-solid fa-globe mr-1" aria-hidden="true" />Website</a>}
              {lead.instagram && <a href={lead.instagram} target="_blank" rel="noreferrer" className="text-mg-blue hover:underline"><i className="fa-brands fa-instagram mr-1" aria-hidden="true" />Instagram</a>}
              {lead.facebook && <a href={lead.facebook} target="_blank" rel="noreferrer" className="text-mg-blue hover:underline"><i className="fa-brands fa-facebook mr-1" aria-hidden="true" />Facebook</a>}
            </div>

            <div className="space-y-2">
              <textarea
                value={note}
                onChange={(e) => setNote(e.target.value)}
                rows={3}
                maxLength={1000}
                placeholder="What happened on the call? Who did you speak to?"
                aria-label="Note"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:border-mg-teal focus:ring-2 focus:ring-mg-teal/20"
              />
              <div className="flex flex-wrap gap-2 justify-end">
                <Button variant="secondary" size="sm" loading={busy === 'CALL'} onClick={() => log('CALL')}><i className="fa-solid fa-phone text-[10px]" aria-hidden="true" /> Log call</Button>
                <Button size="sm" loading={busy === 'NOTE'} disabled={!note.trim()} onClick={() => log('NOTE')}>Add note</Button>
              </div>
            </div>
          </div>

          <div className="lg:col-span-2 space-y-4">
            <div className="rounded-lg border border-slate-200 p-3 space-y-2">
              <label htmlFor="crm-follow" className="text-xs font-semibold text-slate-700">Next follow-up</label>
              <div className="flex gap-2">
                <input id="crm-follow" type="date" value={followUp} onChange={(e) => setFollowUp(e.target.value)} className="flex-1 h-9 px-2.5 rounded-lg border border-slate-300 text-xs" />
                <Button size="sm" variant="secondary" className="h-9" loading={busy === 'follow'} disabled={followUp === dateInput(lead.nextFollowUpAt)} onClick={saveFollowUp}>Save</Button>
              </div>
              {lead.nextFollowUpAt && isOverdue(lead.nextFollowUpAt) && <p className="text-[11px] text-rose-600">Overdue</p>}
            </div>

            <div className="rounded-lg border border-slate-200 p-3 space-y-2">
              <p className="text-xs font-semibold text-slate-700">Field agent</p>
              {lead.assignedTo ? (
                <p className="text-xs text-slate-700">
                  <i className="fa-solid fa-user-tie mr-1 text-mg-blue" aria-hidden="true" />{lead.assignedTo.name}
                  {lead.clinicLeadId && <span className="text-slate-400"> · in their follow-ups</span>}
                </p>
              ) : <p className="text-[11px] text-slate-500">Hand it to an agent to visit: it appears in their follow-ups.</p>}
              <div className="flex gap-2">
                <select value={agentId} onChange={(e) => setAgentId(e.target.value)} aria-label="Field agent" className="flex-1 min-w-0 h-9 px-2 rounded-lg border border-slate-300 bg-white text-xs">
                  <option value="">{lead.assignedTo ? 'Reassign to…' : 'Choose an agent…'}</option>
                  {agents.map((a) => <option key={a._id} value={a._id}>{a.name}{a.district ? ` · ${a.district}` : ''} ({a.openLeads} open)</option>)}
                </select>
                <Button size="sm" className="h-9" disabled={!agentId} loading={busy === 'assign'} onClick={assign}>Assign</Button>
              </div>
            </div>

            <div>
              <p className="text-xs font-semibold text-slate-700 mb-2">Activity</p>
              <ol className="space-y-3 max-h-[320px] overflow-y-auto custom-scrollbar pr-1">
                {asList(lead.activity).map((a) => (
                  <li key={a._id} className="flex gap-2.5 text-xs">
                    <span className="w-6 h-6 shrink-0 rounded-full bg-slate-100 grid place-items-center"><i className={clsx('fa-solid text-[10px]', ACTIVITY_ICON[a.type])} aria-hidden="true" /></span>
                    <div className="min-w-0">
                      <p className="text-slate-700">{activityText(a)}</p>
                      {a.note && <p className="mt-0.5 text-slate-600 whitespace-pre-wrap bg-mg-surface rounded px-2 py-1">{a.note}</p>}
                      <p className="text-[10px] text-slate-400 mt-0.5">{when(a.at)}{a.byName ? ` · ${a.byName}` : ''}</p>
                    </div>
                  </li>
                ))}
                {!asList(lead.activity).length && <li className="text-[11px] text-slate-400">Nothing yet.</li>}
              </ol>
            </div>
          </div>
        </div>
      )}
    </Modal>
  );
}
