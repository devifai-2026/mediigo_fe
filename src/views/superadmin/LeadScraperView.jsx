import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import clsx from 'clsx';
import { api, unwrap } from '../../lib/api.js';
import { useApi } from '../../hooks/useApi.js';
import { useToast } from '../../context/ToastContext.jsx';
import { asList } from '../../lib/list.js';
import { downloadCsv } from '../../lib/csv.js';
import { STAGE_BY_KEY, fmtLeadPhone } from '../../lib/crm.js';
import { AdminPageHeader } from '../../components/superadmin/AdminKpi.jsx';
import { GmbScraper } from '../../components/superadmin/GmbScraper.jsx';
import { FilterPills } from '../../components/ui/FilterPills.jsx';
import { SkeletonRows } from '../../components/ui/Skeleton.jsx';
import { EmptyState } from '../../components/ui/EmptyState.jsx';
import { Button } from '../../components/ui/Button.jsx';

/**
 * Lead Scraper: bring clinics in from Google Maps (an uploaded scraper CSV, or
 * a Bright Data scrape) and see them split by whether they have a phone.
 * Every lead with a phone is put on the Lead CRM board automatically.
 */

const PAGE = 50;
const fmt = (n) => Number(n || 0).toLocaleString('en-IN');
const when = (d) => new Date(d).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

function UploadCsv({ onImported }) {
  const toast = useToast();
  const input = useRef(null);
  const [drag, setDrag] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);

  const send = async (file) => {
    if (!file) return;
    if (!/\.csv$/i.test(file.name)) { toast.error('Choose a .csv file'); return; }
    if (file.size > 5 * 1024 * 1024) { toast.error('The file is over 5 MB'); return; }
    setBusy(true);
    setResult(null);
    try {
      const body = new FormData();
      body.append('file', file);
      // Let the browser set the multipart boundary.
      const batch = unwrap(await api.post('/api/leads/import/csv', body, { headers: { 'Content-Type': undefined } }));
      setResult(batch);
      toast.success(`${fmt(batch?.counts?.created)} new leads imported`);
      onImported?.();
    } catch (e) {
      toast.error(e.message);
    } finally {
      setBusy(false);
      if (input.current) input.current.value = '';
    }
  };

  const c = result?.counts;
  return (
    <div className="space-y-4">
      <div
        onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => { e.preventDefault(); setDrag(false); send(e.dataTransfer.files?.[0]); }}
        className={clsx(
          'rounded-xl border-2 border-dashed p-6 text-center transition',
          drag ? 'border-mg-teal bg-teal-50/50' : 'border-slate-300 bg-mg-surface/60',
        )}
      >
        <i className="fa-solid fa-file-csv text-3xl text-mg-teal" aria-hidden="true" />
        <p className="mt-2 text-sm font-medium text-slate-800">Drop the Google Maps scraper export here</p>
        <p className="text-xs text-slate-500">The maps-scraper-….csv file, up to 5 MB. Uploading the same export again only adds what is new.</p>
        <input ref={input} type="file" accept=".csv,text/csv" className="hidden" onChange={(e) => send(e.target.files?.[0])} />
        <Button className="mt-3" size="sm" loading={busy} onClick={() => input.current?.click()}>
          <i className="fa-solid fa-upload text-xs" aria-hidden="true" /> Choose file
        </Button>
      </div>

      {c && (
        <div className="rounded-lg border border-slate-200 bg-white p-3 text-xs space-y-2">
          <p className="font-semibold text-slate-800">{result.fileName}</p>
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-slate-600">
            <span><b className="text-slate-900">{fmt(c.total)}</b> rows</span>
            <span><b className="text-emerald-700">{fmt(c.toCrm)}</b> added to the CRM</span>
            <span><b className="text-slate-900">{fmt(c.withPhone)}</b> with phone</span>
            <span><b className="text-slate-900">{fmt(c.withoutPhone)}</b> without phone</span>
            {c.duplicates > 0 && <span><b className="text-amber-700">{fmt(c.duplicates)}</b> number already known</span>}
            {c.alreadyImported > 0 && <span><b className="text-slate-900">{fmt(c.alreadyImported)}</b> already imported</span>}
            {c.updated > 0 && <span><b className="text-slate-900">{fmt(c.updated)}</b> filled in</span>}
          </div>
          {c.socialPending > 0 && (
            <p className="flex items-start gap-2 rounded-md bg-amber-50 border border-amber-200 px-2.5 py-2 text-amber-800">
              <i className="fa-solid fa-clock-rotate-left mt-0.5" aria-hidden="true" />
              {fmt(c.socialPending)} rows still said “[Processing]” for email and social links. Download the export again in a few minutes and upload it: those rows get filled in.
            </p>
          )}
        </div>
      )}
    </div>
  );
}

function PhoneCell({ lead }) {
  if (!lead.primaryPhone) return <span className="text-slate-400">None</span>;
  return (
    <span className="whitespace-nowrap">
      <a href={`tel:+91${lead.primaryPhone}`} className="font-medium text-mg-blue hover:underline">{fmtLeadPhone(lead.primaryPhone)}</a>
      {lead.phones?.length > 1 && <span className="ml-1 text-slate-400">+{lead.phones.length - 1}</span>}
      {lead.phoneKind === 'LANDLINE' && <span className="ml-1.5 px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px] font-semibold">Landline</span>}
    </span>
  );
}

export default function LeadScraperView() {
  const toast = useToast();
  const [source, setSource] = useState('csv');
  const [tab, setTab] = useState('with');
  const [q, setQ] = useState('');
  const [debouncedQ, setDebouncedQ] = useState('');
  const [batchId, setBatchId] = useState('');
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState(() => new Set());
  const [adding, setAdding] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => { setDebouncedQ(q.trim()); setPage(1); }, 300);
    return () => clearTimeout(t);
  }, [q]);

  const params = new URLSearchParams({
    phone: tab, page: String(page), limit: String(PAGE),
    ...(debouncedQ && { q: debouncedQ }), ...(batchId && { batchId }),
  }).toString();
  const { data, loading, refetch } = useApi(`/api/leads?${params}`);
  const { data: batchesData, refetch: refetchBatches } = useApi('/api/leads/batches');
  const batches = asList(batchesData);
  const items = asList(data?.items);
  const total = data?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / PAGE));

  const reload = useCallback(() => { refetch(); refetchBatches(); }, [refetch, refetchBatches]);

  const switchTab = (t) => { setTab(t); setPage(1); setSelected(new Set()); };
  // Rows that are not on the board yet: no phone, or a number already known.
  const selectable = (l) => !l.crmStage;
  const pageSelectable = items.filter(selectable);
  const allChecked = pageSelectable.length > 0 && pageSelectable.every((l) => selected.has(l._id));
  const toggle = (id, on) => setSelected((s) => { const n = new Set(s); if (on) n.add(id); else n.delete(id); return n; });

  const addToCrm = async () => {
    setAdding(true);
    try {
      const res = unwrap(await api.post('/api/leads/crm/add', { ids: [...selected] }));
      toast.success(`${fmt(res?.added)} added to the Lead CRM`);
      setSelected(new Set());
      refetch();
    } catch (e) {
      toast.error(e.message);
    } finally {
      setAdding(false);
    }
  };

  const exportCsv = async () => {
    try {
      const rows = asList(unwrap(await api.get(`/api/leads/export?${new URLSearchParams({ phone: tab, ...(debouncedQ && { q: debouncedQ }), ...(batchId && { batchId }) })}`)));
      downloadCsv(`leads-${tab}-phone-${new Date().toISOString().slice(0, 10)}.csv`, [
        ['Name', (r) => r.name], ['Phone', (r) => r.primaryPhone], ['All phones', (r) => asList(r.phones).join(' ')],
        ['Phone type', (r) => r.phoneKind], ['Categories', (r) => r.categories], ['Specialty', (r) => r.specialtyGuess],
        ['City', (r) => r.city], ['Address', (r) => r.address], ['Rating', (r) => r.rating], ['Reviews', (r) => r.reviewCount],
        ['Website', (r) => r.website], ['Email', (r) => r.email], ['Google Maps', (r) => r.mapsUrl], ['CRM stage', (r) => r.crmStage],
        ['Duplicate of', (r) => r.duplicateOf?.label],
      ], rows);
    } catch (e) {
      toast.error(e.message);
    }
  };

  return (
    <section className="space-y-6">
      <AdminPageHeader
        icon="fa-magnifying-glass-location"
        title="Lead Scraper"
        subtitle="Clinics from Google Maps: upload the scraper CSV or scrape with Bright Data. Leads with a phone go straight onto the Lead CRM."
      >
        <Link to="/super/crm" className="h-9 px-3 rounded-lg bg-mg-blue hover:bg-mg-navy text-white text-xs font-semibold inline-flex items-center gap-2">
          <i className="fa-solid fa-table-columns" aria-hidden="true" /> Open Lead CRM
        </Link>
      </AdminPageHeader>

      <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-4 sm:p-5 space-y-4">
        <FilterPills
          value={source}
          onChange={setSource}
          options={[{ value: 'csv', label: 'Upload CSV' }, { value: 'gmb', label: 'GMB Scraper (Bright Data)' }]}
        />
        {source === 'csv' ? <UploadCsv onImported={reload} /> : <GmbScraper onImported={reload} />}
      </div>

      <div className="bg-white rounded-xl border border-slate-200 shadow-sm">
        <div className="p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3 border-b border-slate-100">
          <FilterPills
            value={tab}
            onChange={switchTab}
            options={[
              { value: 'with', label: 'With phone', count: data?.counts?.with },
              { value: 'without', label: 'Without phone', count: data?.counts?.without },
            ]}
          />
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={batchId}
              onChange={(e) => { setBatchId(e.target.value); setPage(1); }}
              aria-label="Import"
              className="h-9 max-w-[220px] px-2.5 rounded-lg border border-slate-300 bg-white text-xs focus:outline-none focus:border-mg-teal"
            >
              <option value="">All imports</option>
              {batches.map((b) => <option key={b._id} value={b._id}>{b.fileName}</option>)}
            </select>
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search name, city, phone, category…"
              aria-label="Search leads"
              className="h-9 w-full sm:w-64 px-3 rounded-lg border border-slate-300 bg-white text-sm focus:outline-none focus:border-mg-teal focus:ring-2 focus:ring-mg-teal/20"
            />
            <Button variant="secondary" size="sm" className="h-9" onClick={exportCsv} disabled={!total}>
              <i className="fa-solid fa-download text-xs" aria-hidden="true" /> Export
            </Button>
          </div>
        </div>

        {selected.size > 0 && (
          <div className="px-4 sm:px-5 py-2.5 bg-blue-50 border-b border-blue-100 flex items-center gap-3 text-xs">
            <span className="font-semibold text-mg-blue">{fmt(selected.size)} selected</span>
            <Button size="sm" onClick={addToCrm} loading={adding}>Add to CRM</Button>
            <button type="button" className="text-slate-500 hover:text-slate-800" onClick={() => setSelected(new Set())}>Clear</button>
          </div>
        )}

        {loading && !data ? (
          <div className="p-5"><SkeletonRows rows={6} /></div>
        ) : !items.length ? (
          <EmptyState
            className="py-12"
            icon="doc"
            title={debouncedQ || batchId ? 'No leads match' : tab === 'with' ? 'No leads with a phone yet' : 'No leads without a phone'}
            hint={debouncedQ || batchId ? 'Try another search or import.' : 'Upload a scraper CSV or run a Google Maps scrape above.'}
          />
        ) : (
          <div className="overflow-x-auto custom-scrollbar">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500 font-bold uppercase border-b border-slate-200">
                <tr>
                  <th className="py-3 pl-4 w-8">
                    <input type="checkbox" aria-label="Select page" disabled={!pageSelectable.length} checked={allChecked} onChange={(e) => setSelected((s) => { const n = new Set(s); for (const l of pageSelectable) { if (e.target.checked) n.add(l._id); else n.delete(l._id); } return n; })} />
                  </th>
                  <th className="py-3 px-3">Clinic</th>
                  <th className="py-3 px-3">Phone</th>
                  <th className="py-3 px-3">City</th>
                  <th className="py-3 px-3">Rating</th>
                  <th className="py-3 px-3">Links</th>
                  <th className="py-3 px-3">CRM</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {items.map((l) => {
                  const stage = STAGE_BY_KEY[l.crmStage];
                  return (
                    <tr key={l._id} className="hover:bg-slate-50/70 align-top">
                      <td className="py-3 pl-4">
                        {selectable(l) && <input type="checkbox" aria-label={`Select ${l.name}`} checked={selected.has(l._id)} onChange={(e) => toggle(l._id, e.target.checked)} />}
                      </td>
                      <td className="py-3 px-3 max-w-[320px]">
                        <p className="font-semibold text-slate-900 truncate" title={l.name}>{l.name}</p>
                        <p className="text-slate-500 truncate" title={l.categories}>
                          {l.specialtyGuess && <span className="mr-1.5 px-1.5 py-0.5 rounded bg-teal-50 text-mg-teal font-semibold text-[10px]">{l.specialtyGuess}</span>}
                          {l.categories?.split(',')[0]}
                        </p>
                      </td>
                      <td className="py-3 px-3">
                        <PhoneCell lead={l} />
                        {l.duplicateOf?.label && <p className="mt-1 text-[10px] text-amber-700"><i className="fa-solid fa-clone mr-1" aria-hidden="true" />{l.duplicateOf.label}</p>}
                      </td>
                      <td className="py-3 px-3 text-slate-600 whitespace-nowrap">{l.city ?? '—'}{l.pincode ? <span className="text-slate-400"> · {l.pincode}</span> : null}</td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        {l.rating != null ? <><i className="fa-solid fa-star text-amber-400 text-[10px] mr-1" aria-hidden="true" />{l.rating} <span className="text-slate-400">({fmt(l.reviewCount)})</span></> : '—'}
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap space-x-2 text-slate-400">
                        {l.mapsUrl && <a href={l.mapsUrl} target="_blank" rel="noreferrer" title="Google Maps" className="hover:text-mg-blue"><i className="fa-solid fa-map-location-dot" aria-hidden="true" /></a>}
                        {l.website && <a href={l.website} target="_blank" rel="noreferrer" title={l.website} className="hover:text-mg-blue"><i className="fa-solid fa-globe" aria-hidden="true" /></a>}
                        {l.email && <a href={`mailto:${l.email}`} title={l.email} className="hover:text-mg-blue"><i className="fa-solid fa-envelope" aria-hidden="true" /></a>}
                        {l.instagram && <a href={l.instagram} target="_blank" rel="noreferrer" title="Instagram" className="hover:text-mg-blue"><i className="fa-brands fa-instagram" aria-hidden="true" /></a>}
                        {l.socialPending && <span title="The export was still processing email and social links" className="text-amber-500"><i className="fa-solid fa-clock-rotate-left" aria-hidden="true" /></span>}
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        {stage ? (
                          <Link to={`/super/crm?lead=${l._id}`} className={clsx('px-2 py-0.5 rounded-full text-[10px] font-semibold', stage.chip)}>{stage.label}</Link>
                        ) : <span className="text-slate-400">Not on board</span>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {total > PAGE && (
          <div className="px-4 sm:px-5 py-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
            <span>{fmt((page - 1) * PAGE + 1)}–{fmt(Math.min(page * PAGE, total))} of {fmt(total)}</span>
            <div className="flex items-center gap-2">
              <Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Previous</Button>
              <span>{page} / {pages}</span>
              <Button variant="secondary" size="sm" disabled={page >= pages} onClick={() => setPage((p) => p + 1)}>Next</Button>
            </div>
          </div>
        )}
      </div>

      {batches.length > 0 && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-4 sm:p-5">
          <h3 className="text-sm font-semibold text-slate-900 mb-3">Imports</h3>
          <ul className="divide-y divide-slate-100">
            {batches.map((b) => (
              <li key={b._id} className="py-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                <i className={clsx('fa-solid', b.source === 'GMB' ? 'fa-map-location-dot text-mg-blue' : 'fa-file-csv text-mg-teal')} aria-hidden="true" />
                <button type="button" onClick={() => { setBatchId(b._id); setPage(1); }} className="font-medium text-slate-800 hover:text-mg-blue truncate max-w-[340px]">{b.fileName}</button>
                <span className="text-slate-400">{when(b.createdAt)}{b.createdBy?.name ? ` · ${b.createdBy.name}` : ''}</span>
                {b.status === 'FAILED' ? (
                  <span className="ml-auto text-rose-600">{b.error}</span>
                ) : (
                  <span className="ml-auto text-slate-600">
                    {fmt(b.counts?.created)} new · {fmt(b.counts?.toCrm)} to CRM · {fmt(b.counts?.withoutPhone)} no phone
                    {b.counts?.alreadyImported > 0 && ` · ${fmt(b.counts.alreadyImported)} already had`}
                  </span>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
