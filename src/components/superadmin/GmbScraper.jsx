import { useEffect, useRef, useState } from 'react';
import clsx from 'clsx';
import { api, unwrap } from '../../lib/api.js';
import { useApi } from '../../hooks/useApi.js';
import { useToast } from '../../context/ToastContext.jsx';
import { asList } from '../../lib/list.js';
import { Button } from '../ui/Button.jsx';

/**
 * Lead Scraper > GMB Scraper: Google Maps places through Bright Data, into the
 * same import as an uploaded CSV. Ported from SalonOS
 * (salio-web/src/components/admin/campaigns/raw-leads/GmbScraper.tsx).
 */

const KEYWORDS = ['clinic', 'hospital', 'dentist', 'skin clinic', 'pediatrician', 'eye clinic', 'gynecologist', 'orthopedic'];
const AMOUNTS = [50, 100, 250, 500];
const fmt = (n) => Number(n || 0).toLocaleString('en-IN');
const STATUS_TONE = {
  RUNNING: 'bg-blue-50 text-blue-700 border-blue-200',
  IMPORTING: 'bg-violet-50 text-violet-700 border-violet-200',
  COMPLETED: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  FAILED: 'bg-rose-50 text-rose-700 border-rose-200',
};
const timeAgo = (d) => {
  const m = Math.round((Date.now() - new Date(d).getTime()) / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  return h < 24 ? `${h} h ago` : new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
};

function Chip({ active, onClick, children }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={clsx(
        'px-2.5 py-1 rounded-full text-[11px] font-medium border transition',
        active ? 'bg-mg-blue text-white border-mg-blue' : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300',
      )}
    >
      {children}
    </button>
  );
}

function CityPicker({ value, onChange }) {
  const [q, setQ] = useState('');
  const [hits, setHits] = useState([]);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const seq = useRef(0);

  useEffect(() => {
    const t = q.trim();
    if (t.length < 2) { setHits([]); return undefined; }
    const id = setTimeout(async () => {
      const mine = ++seq.current;
      setBusy(true);
      try {
        const res = unwrap(await api.get(`/api/leads/scraper/cities?q=${encodeURIComponent(t)}`));
        if (mine === seq.current) setHits(asList(res?.hits));
      } catch {
        if (mine === seq.current) setHits([]);
      } finally {
        if (mine === seq.current) setBusy(false);
      }
    }, 300);
    return () => clearTimeout(id);
  }, [q]);

  const add = (h) => {
    if (!value.some((c) => c.name === h.name)) onChange([...value, h]);
    setQ('');
    setHits([]);
    setOpen(false);
  };

  return (
    <div className="space-y-2">
      {value.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {value.map((c) => (
            <span key={c.name} className="inline-flex items-center gap-1.5 pl-2.5 pr-1 py-1 rounded-full bg-blue-50 border border-blue-100 text-[11px] text-mg-blue font-medium">
              <i className="fa-solid fa-location-dot text-[10px]" aria-hidden="true" />
              <span className="max-w-[220px] truncate">{c.name}</span>
              <button type="button" aria-label={`Remove ${c.name}`} onClick={() => onChange(value.filter((x) => x.name !== c.name))} className="w-5 h-5 grid place-items-center rounded-full hover:bg-blue-100">
                <i className="fa-solid fa-xmark text-[10px]" aria-hidden="true" />
              </button>
            </span>
          ))}
        </div>
      )}
      <div className="relative">
        <i className="fa-solid fa-magnifying-glass absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 text-xs" aria-hidden="true" />
        <input
          id="gmb-city"
          value={q}
          onChange={(e) => { setQ(e.target.value); setOpen(true); }}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
          placeholder="Search a city or locality, e.g. Wakad, Pune"
          autoComplete="off"
          className="w-full h-9 pl-8 pr-3 rounded-lg border border-slate-300 bg-white text-sm focus:outline-none focus:border-mg-teal focus:ring-2 focus:ring-mg-teal/20"
        />
        {open && q.trim().length >= 2 && (
          <div className="absolute z-20 mt-1 w-full bg-white border border-slate-200 rounded-lg shadow-lg overflow-hidden">
            {busy && !hits.length ? (
              <p className="px-3 py-2 text-xs text-slate-500">Searching…</p>
            ) : !hits.length ? (
              <p className="px-3 py-2 text-xs text-slate-500">No place found. Try a city name.</p>
            ) : hits.map((h) => (
              <button key={`${h.name}-${h.lat}`} type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => add(h)} className="w-full text-left px-3 py-2 text-xs hover:bg-slate-50 flex items-center gap-2">
                <i className="fa-solid fa-location-dot text-slate-400" aria-hidden="true" />
                <span className="truncate">{h.name}</span>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function QuotaPill({ quota, onSaved }) {
  const toast = useToast();
  const [editing, setEditing] = useState(false);
  const [used, setUsed] = useState('');
  const [limit, setLimit] = useState('');
  if (!quota) return null;
  const pct = quota.monthlyLimit ? Math.min(100, Math.round(((quota.usedCredits + quota.reserved) / quota.monthlyLimit) * 100)) : 0;

  const save = async () => {
    try {
      await api.patch('/api/leads/scraper/quota', { usedCredits: Number(used), monthlyLimit: Number(limit) });
      toast.success('Credits updated');
      setEditing(false);
      onSaved?.();
    } catch (e) {
      toast.error(e.message);
    }
  };

  return (
    <div className="w-full sm:w-64 rounded-lg border border-slate-200 bg-mg-surface p-3 text-xs">
      <div className="flex items-center justify-between">
        <span className="font-medium text-slate-700">Credits this month</span>
        {!editing && (
          <button type="button" onClick={() => { setUsed(String(quota.usedCredits)); setLimit(String(quota.monthlyLimit)); setEditing(true); }} className="text-slate-400 hover:text-slate-700" aria-label="Edit credits">
            <i className="fa-solid fa-pen text-[10px]" aria-hidden="true" />
          </button>
        )}
      </div>
      {editing ? (
        <div className="mt-2 space-y-2">
          <label className="flex items-center justify-between gap-2">Used <input type="number" min={0} value={used} onChange={(e) => setUsed(e.target.value)} className="w-24 h-7 px-2 rounded border border-slate-300" /></label>
          <label className="flex items-center justify-between gap-2">Monthly limit <input type="number" min={0} value={limit} onChange={(e) => setLimit(e.target.value)} className="w-24 h-7 px-2 rounded border border-slate-300" /></label>
          <div className="flex justify-end gap-1.5">
            <Button size="sm" variant="ghost" onClick={() => setEditing(false)}>Cancel</Button>
            <Button size="sm" onClick={save}>Save</Button>
          </div>
        </div>
      ) : (
        <>
          <p className="mt-1 text-lg font-semibold text-slate-900">{fmt(quota.remaining)} <span className="text-xs font-normal text-slate-500">of {fmt(quota.monthlyLimit)} left</span></p>
          <div className="mt-2 h-1.5 rounded-full bg-slate-200 overflow-hidden">
            <div className={clsx('h-full rounded-full', pct > 90 ? 'bg-rose-500' : 'bg-mg-teal')} style={{ width: `${pct}%` }} />
          </div>
          {quota.reserved > 0 && <p className="mt-1 text-[10px] text-slate-500">{fmt(quota.reserved)} held for running scrapes</p>}
        </>
      )}
    </div>
  );
}

export function GmbScraper({ onImported }) {
  const toast = useToast();
  const { data: quota, refetch: refetchQuota } = useApi('/api/leads/scraper/quota');
  const { data: jobsData, refetch: refetchJobs } = useApi('/api/leads/gmb/jobs');
  const jobs = asList(jobsData);
  const [cities, setCities] = useState([]);
  const [keyword, setKeyword] = useState('clinic');
  const [total, setTotal] = useState(100);
  const [zoom, setZoom] = useState(13);
  const [starting, setStarting] = useState(false);

  const perCity = cities.length ? Math.max(1, Math.ceil(total / cities.length)) : total;
  const most = perCity * Math.max(1, cities.length);
  const over = quota ? most > quota.remaining : false;
  const tooFew = cities.length > 0 && total < cities.length;
  const canStart = Boolean(quota?.configured) && cities.length > 0 && keyword.trim().length >= 2 && total >= 1 && !over && !tooFew && !starting;

  // While a scrape is collecting, move it forward every 15 s. The server also
  // sweeps every minute, so leaving the page does not lose it.
  const active = jobs.filter((j) => j.status === 'RUNNING' || j.status === 'IMPORTING');
  const activeKey = active.map((j) => j._id).join(',');
  const finishedRef = useRef(new Set());
  // Toast and the parent's callback change identity every render; the poll
  // reads them through a ref so it is not restarted each time.
  const cb = useRef({ toast, onImported, refetchJobs, refetchQuota });
  cb.current = { toast, onImported, refetchJobs, refetchQuota };
  useEffect(() => {
    if (!activeKey) return undefined;
    const tick = async () => {
      for (const id of activeKey.split(',')) {
        try {
          // eslint-disable-next-line no-await-in-loop
          const job = unwrap(await api.post(`/api/leads/gmb/jobs/${id}/sync`));
          if ((job?.status === 'COMPLETED' || job?.status === 'FAILED') && !finishedRef.current.has(id)) {
            finishedRef.current.add(id);
            if (job.status === 'COMPLETED') {
              cb.current.toast.success(`Google Maps scrape finished: ${fmt(job.fetchedCount)} places imported`);
              cb.current.onImported?.();
            } else cb.current.toast.error(job.error || 'The scrape failed');
          }
        } catch { /* the next tick tries again */ }
      }
      cb.current.refetchJobs();
      cb.current.refetchQuota();
    };
    const t = setInterval(tick, 15000);
    return () => clearInterval(t);
  }, [activeKey]);

  const submit = async () => {
    if (!canStart) return;
    setStarting(true);
    try {
      await api.post('/api/leads/gmb/start', { cities, keyword: keyword.trim(), totalLeads: total, zoomLevel: zoom });
      toast.success('Scraping Google Maps. This usually takes a few minutes; you can leave this page.');
      setCities([]);
      refetchJobs();
      refetchQuota();
    } catch (e) {
      toast.error(e.message);
    } finally {
      setStarting(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
        <p className="max-w-xl text-xs text-slate-500 leading-relaxed">
          Bright Data collects clinics on Google Maps near each place you pick. Every place goes through the same checks as an uploaded CSV, and those with a phone land in the
          Lead CRM. Bright Data charges a credit for every place it returns, including ones already imported.
        </p>
        <QuotaPill quota={quota} onSaved={refetchQuota} />
      </div>

      {quota && !quota.configured && (
        <p className="flex items-center gap-2 rounded-lg bg-amber-50 border border-amber-200 px-3 py-2 text-xs text-amber-800">
          <i className="fa-solid fa-triangle-exclamation" aria-hidden="true" /> Bright Data is not set up on the server yet (BRIGHTDATA_API_KEY).
        </p>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="space-y-1.5 lg:col-span-2">
          <label htmlFor="gmb-city" className="text-xs font-medium text-slate-700">Cities or localities</label>
          <CityPicker value={cities} onChange={setCities} />
        </div>

        <div className="space-y-1.5">
          <label htmlFor="gmb-keyword" className="text-xs font-medium text-slate-700">Keyword</label>
          <input id="gmb-keyword" value={keyword} maxLength={60} onChange={(e) => setKeyword(e.target.value)} className="w-full h-9 px-3 rounded-lg border border-slate-300 bg-white text-sm focus:outline-none focus:border-mg-teal focus:ring-2 focus:ring-mg-teal/20" />
          <div className="flex flex-wrap gap-1.5">
            {KEYWORDS.map((k) => <Chip key={k} active={keyword.trim().toLowerCase() === k} onClick={() => setKeyword(k)}>{k}</Chip>)}
          </div>
        </div>

        <div className="space-y-1.5">
          <label htmlFor="gmb-total" className="text-xs font-medium text-slate-700">Number of places</label>
          <input
            id="gmb-total"
            type="number"
            inputMode="numeric"
            min={1}
            max={5000}
            value={Number.isFinite(total) ? total : ''}
            onChange={(e) => setTotal(Math.max(0, Math.min(5000, Math.floor(Number(e.target.value) || 0))))}
            className={clsx('w-full h-9 px-3 rounded-lg border bg-white text-sm focus:outline-none focus:ring-2 focus:ring-mg-teal/20', over ? 'border-rose-400' : 'border-slate-300 focus:border-mg-teal')}
          />
          <div className="flex flex-wrap gap-1.5">
            {AMOUNTS.map((n) => <Chip key={n} active={total === n} onClick={() => setTotal(n)}>{n}</Chip>)}
          </div>
          <p className={clsx('text-[11px]', over || tooFew ? 'text-rose-600' : 'text-slate-500')}>
            {tooFew
              ? `Ask for at least ${cities.length} places (one per city).`
              : over
                ? `Up to ${fmt(most)} credits, only ${fmt(quota?.remaining)} left this month.`
                : cities.length > 1
                  ? `${fmt(perCity)} per city, up to ${fmt(most)} credits.`
                  : `Up to ${fmt(most)} credits.`}
          </p>
        </div>

        <div className="space-y-1.5">
          <span className="text-xs font-medium text-slate-700">Area size</span>
          <div className="inline-flex gap-1 p-1 rounded-lg bg-mg-surface">
            {[[13, 'City zone (zoom 13)'], [14, 'Tight locality (zoom 14)']].map(([z, l]) => (
              <button key={z} type="button" onClick={() => setZoom(z)} className={clsx('px-3 py-1.5 rounded-md text-xs font-medium', zoom === z ? 'bg-white text-mg-blue shadow-sm' : 'text-slate-600')}>{l}</button>
            ))}
          </div>
        </div>
        <div className="flex items-end justify-end">
          <Button onClick={submit} disabled={!canStart} loading={starting}>
            <i className="fa-solid fa-play text-xs" aria-hidden="true" /> Start scraping
          </Button>
        </div>
      </div>

      {jobs.length > 0 && (
        <div className="border-t border-slate-100 pt-4">
          <h4 className="text-xs font-semibold text-slate-700 mb-2">Recent scrapes</h4>
          <ul className="divide-y divide-slate-100">
            {jobs.map((j) => {
              const counts = j.batchId?.counts;
              return (
                <li key={j._id} className="py-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                  <span className={clsx('px-2 py-0.5 rounded-full border text-[10px] font-semibold', STATUS_TONE[j.status])}>
                    {(j.status === 'RUNNING' || j.status === 'IMPORTING') && <i className="fa-solid fa-spinner fa-spin mr-1" aria-hidden="true" />}
                    {j.status === 'RUNNING' ? 'Collecting' : j.status === 'IMPORTING' ? 'Importing' : j.status === 'COMPLETED' ? 'Done' : 'Failed'}
                  </span>
                  <span className="font-medium text-slate-800">{j.keyword}</span>
                  <span className="text-slate-500 truncate max-w-[280px]">{asList(j.cities).map((c) => c.name.split(',')[0]).join(', ')}</span>
                  <span className="text-slate-400">{timeAgo(j.createdAt)}{j.createdBy?.name ? ` · ${j.createdBy.name}` : ''}</span>
                  <span className="ml-auto text-slate-600">
                    {j.status === 'COMPLETED' && counts
                      ? `${fmt(j.fetchedCount)} found · ${fmt(counts.toCrm)} to CRM · ${fmt(counts.withoutPhone)} no phone · ${fmt(counts.alreadyImported)} already had`
                      : j.status === 'FAILED' ? <span className="text-rose-600">{j.error}</span> : `up to ${fmt(j.maxRecords)} places`}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
