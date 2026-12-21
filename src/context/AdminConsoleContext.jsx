import { createContext, useContext, useEffect, useMemo } from 'react';
import { useApi } from '../hooks/useApi.js';
import { asList } from '../lib/list.js';

const AdminConsoleContext = createContext(null);
export const useConsole = () => useContext(AdminConsoleContext);

/**
 * Holds the single console payload plus every derived metric the eight
 * sections need. The prototype recomputed all of this inside refreshData();
 * this is the same arithmetic, memoised.
 */
export function AdminConsoleProvider({ children }) {
  const { data, loading, error, refetch } = useApi('/api/superadmin/console');
  // Unread tickets drive the sidebar badge on Issue Tracker.
  const { data: tickets, refetch: refetchTickets } = useApi('/api/tickets/summary');
  // Leads waiting in New on the Lead CRM board.
  const { data: crm, refetch: refetchCrm } = useApi('/api/leads/crm/summary');
  useEffect(() => {
    const id = setInterval(() => refetchCrm(), 60000);
    return () => clearInterval(id);
  }, [refetchCrm]);
  // Who is consulting and how many are waiting, network-wide. Polled, because
  // HQ watches it rather than acting on it, and a socket room per clinic for
  // the whole network would be a lot of traffic for a glance.
  const { data: live, loading: liveLoading, refetch: refetchLive } = useApi('/api/superadmin/live');
  useEffect(() => {
    const id = setInterval(() => refetchLive(), 30000);
    return () => clearInterval(id);
  }, [refetchLive]);

  const value = useMemo(() => {
    const clinics = asList(data?.clinics);
    const agents = asList(data?.agents);

    const approved = clinics.filter((c) => c.status === 'Approved');
    const pending = clinics.filter((c) => c.status === 'Pending');
    const online = approved.filter((c) => c.isOnline);
    const offline = approved.filter((c) => !c.isOnline);

    const sum = (fn) => clinics.reduce((a, c) => a + Number(fn(c) || 0), 0);
    const freshTotal = sum((c) => c.cashFresh);
    const followupTotal = sum((c) => c.cashFollowup);
    const emergencyTotal = sum((c) => c.cashEmergency);
    const grandTotal = freshTotal + followupTotal + emergencyTotal;

    const patientsToday = sum((c) => c.patientsToday);
    const patientsWeek = sum((c) => c.patientsWeek);
    const patientsMonth = sum((c) => c.patientsMonth);
    const patientsTotal = sum((c) => c.patientsTotal);

    // The approvals queue counts real pending submissions, not just clinics
    // whose parent hospital is unapproved.
    const pendingApprovals = (asList(data?.approvals)).length;

    return {
      data,
      loading,
      error,
      refetch,
      clinics,
      agents,
      executives: asList(data?.executives),
      approvals: asList(data?.approvals),
      charts: data?.charts ?? { labels: [], onboarded: [], revenueHundreds: [], patients: [] },
      metrics: {
        totalClinics: clinics.length,
        approved: approved.length,
        pending: pending.length,
        online: online.length,
        offline: offline.length,
        onlineRatio: approved.length ? Math.round((online.length / approved.length) * 100) : 0,
        freshTotal, followupTotal, emergencyTotal, grandTotal,
        patientsToday, patientsWeek, patientsMonth, patientsTotal,
        avgPerClinic: clinics.length ? Math.round(patientsToday / clinics.length) : 0,
        pendingApprovals,
      },
      badges: {
        patientsToday,
        clinics: approved.length,
        agents: agents.length,
        pending: pendingApprovals,
        unreadTickets: tickets?.unread ?? 0,
        crmNew: crm?.new ?? 0,
        liveWaiting: live?.totals?.patientsWaiting ?? 0,
      },
      refetchTickets,
      live,
      liveLoading,
      refetchLive,
      headerStats: { totalRevenue: grandTotal, online: online.length, approved: approved.length },
    };
  }, [data, loading, error, refetch, tickets, crm, live, liveLoading, refetchLive]);

  return <AdminConsoleContext.Provider value={value}>{children}</AdminConsoleContext.Provider>;
}
