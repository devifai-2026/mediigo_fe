import { Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { useAuth } from './context/AuthContext.jsx';
import { RequireAuth, RequireRole, RedirectHome, PublicOrRoleHome } from './components/guards/Guards.jsx';
import { PortalShell } from './components/layout/PortalShell.jsx';
import { ImpersonationBanner } from './components/guards/ImpersonationBanner.jsx';
import { ForcePasswordChange } from './components/guards/ForcePasswordChange.jsx';
import { SubmissionStatusToasts } from './components/agent/SubmissionStatusToasts.jsx';
import { ErrorBoundary } from './components/guards/ErrorBoundary.jsx';
import { ROLES } from './lib/constants.js';

import LoginView from './views/public/LoginView.jsx';
import SignupView from './views/public/SignupView.jsx';
import NotFoundView from './views/public/NotFoundView.jsx';
import ForbiddenView from './views/public/ForbiddenView.jsx';
import DoctorLandingView from './views/public/DoctorLandingView.jsx';
import LegalView from './views/public/LegalView.jsx';
import { CookieBanner } from './components/legal/CookieBanner.jsx';
import { LEGAL_DOCS } from './content/legal.jsx';

import ExploreView from './views/patient/ExploreView.jsx';
import DoctorDetailView from './views/patient/DoctorDetailView.jsx';
import TrackerView from './views/patient/TrackerView.jsx';
import BookingsView from './views/patient/BookingsView.jsx';
import PaymentReturnView from './views/patient/PaymentReturnView.jsx';
import ProfileView from './views/patient/ProfileView.jsx';
import RecordsView from './views/patient/RecordsView.jsx';

import DoctorChamberView from './views/doctor/DoctorChamberView.jsx';
import DoctorFollowUpsView from './views/doctor/DoctorFollowUpsView.jsx';

import ReceptionQueueView from './views/reception/ReceptionQueueView.jsx';
import WalkInView from './views/reception/WalkInView.jsx';

import RxView from './views/desk/RxView.jsx';
import RosterView from './views/desk/RosterView.jsx';
import AnalyticsView from './views/desk/AnalyticsView.jsx';
import DeskProfileView from './views/desk/DeskProfileView.jsx';
import PettyCashView from './views/desk/PettyCashView.jsx';
import AccountView from './views/shared/AccountView.jsx';

import PharmacyView from './views/pharmacy/PharmacyView.jsx';

import AgentOnboardView from './views/agent/AgentOnboardView.jsx';
import AgentSubmissionsView from './views/agent/AgentSubmissionsView.jsx';
import AgentFollowUpsView from './views/agent/AgentFollowUpsView.jsx';
import AgentPerformanceView from './views/agent/AgentPerformanceView.jsx';

import ExecDashboardView from './views/admin/ExecDashboardView.jsx';
import ClinicsView from './views/admin/ClinicsView.jsx';
import ApprovalsView from './views/admin/ApprovalsView.jsx';
import AuditView from './views/admin/AuditView.jsx';

import { AdminConsoleLayout } from './components/superadmin/AdminConsoleLayout.jsx';
import SuperDashboardView from './views/superadmin/SuperDashboardView.jsx';
import LiveMonitorView from './views/superadmin/LiveMonitorView.jsx';
import PatientsView from './views/superadmin/PatientsView.jsx';
import PatientsMasterView from './views/superadmin/PatientsMasterView.jsx';
import PatientProfileView from './views/superadmin/PatientProfileView.jsx';
import ClinicsMasterView from './views/superadmin/ClinicsMasterView.jsx';
import SpecialtiesView from './views/superadmin/SpecialtiesView.jsx';
import BillingView from './views/superadmin/BillingView.jsx';
import ReviewsView from './views/superadmin/ReviewsView.jsx';
import AgentsView from './views/superadmin/AgentsView.jsx';
import ExecutivesView from './views/superadmin/ExecutivesView.jsx';
import StaffView from './views/superadmin/StaffView.jsx';
import StaffProfileView from './views/superadmin/StaffProfileView.jsx';
import MasterApprovalsView from './views/superadmin/MasterApprovalsView.jsx';
import FinancialAuditView from './views/superadmin/FinancialAuditView.jsx';
import ComplaintsView from './views/superadmin/ComplaintsView.jsx';
import SecurityPolicyView from './views/superadmin/SecurityPolicyView.jsx';
import PaymentGatewayView from './views/superadmin/PaymentGatewayView.jsx';
import EnquiriesView from './views/superadmin/EnquiriesView.jsx';
import LeadScraperView from './views/superadmin/LeadScraperView.jsx';
import LeadCrmView from './views/superadmin/LeadCrmView.jsx';

import DisplayView from './views/public/DisplayView.jsx';
import TrackTokenView from './views/public/TrackTokenView.jsx';

const PATIENT_NAV = [
  { to: '/p/explore', label: 'Explore', icon: 'compass' },
  { to: '/p/tracker', label: 'Tracker', icon: 'clock' },
  { to: '/p/bookings', label: 'Bookings', icon: 'ticket' },
  { to: '/p/records', label: 'Records', icon: 'doc' },
  { to: '/p/profile', label: 'Profile', icon: 'user' },
];

// The patient portal used to live at the bare root while every other role was
// already namespaced (/d, /r, /a). These keep old links, bookmarks and anything
// already shared working after the move to /p.
const PATIENT_LEGACY = ['explore', 'tracker', 'bookings', 'profile'];

// The OPD Desk: the same six tabs for doctors and the front desk. What each
// role may DO on a tab is still decided by the server. `fa` is the
// FontAwesome glyph the desk navigation uses; `short` is the phone dock's
// label, where seven tabs share 360px.
const deskNav = (base) => [
  { to: `${base}/${base === '/d' ? 'chamber' : 'queue'}`, label: 'Queue', icon: 'list', fa: 'fa-list-check' },
  { to: `${base}/rx`, label: 'Rx / EMR', short: 'Rx', icon: 'doc', fa: 'fa-file-prescription' },
  { to: `${base}/walkin`, label: 'Walk-In', icon: 'plus', fa: 'fa-user-plus' },
  { to: `${base}/roster`, label: 'Roster', icon: 'clock', fa: 'fa-calendar-days' },
  { to: `${base}/analytics`, label: 'Analytics', short: 'Reports', icon: 'revenue', fa: 'fa-chart-line' },
  { to: `${base}/profile`, label: 'Profile', icon: 'user', fa: 'fa-user-doctor' },
];
const DOCTOR_NAV = deskNav('/d');
// Petty cash is the desk drawer's, so only the front desk gets the tab (the
// server allows only receptionists to record it).
const RECEPTION_NAV = [
  ...deskNav('/r').slice(0, 5),
  { to: '/r/petty', label: 'Petty Cash', short: 'Petty', icon: 'revenue', fa: 'fa-wallet' },
  ...deskNav('/r').slice(5),
];

// The clinic pharmacy: the prescriptions waiting to be filled, and the ones done.
const PHARMACY_NAV = [
  { to: '/ph/queue', label: 'To dispense', icon: 'list', fa: 'fa-prescription-bottle-medical' },
  { to: '/ph/history', label: 'Dispensed', icon: 'doc', fa: 'fa-clock-rotate-left' },
];

const AGENT_NAV = [
  { to: '/a/followups', label: 'Follow-ups', icon: 'clock', fa: 'fa-route' },
  { to: '/a/onboard', label: 'Onboard', icon: 'plus', fa: 'fa-hospital' },
  { to: '/a/submissions', label: 'Approvals', icon: 'doc', fa: 'fa-clipboard-check' },
  { to: '/a/performance', label: 'Performance', icon: 'revenue', fa: 'fa-chart-line' },
];

const ADMIN_NAV = [
  { to: '/admin', label: 'Dashboard', icon: 'revenue', fa: 'fa-chart-line' },
  { to: '/admin/clinics', label: 'Clinics', icon: 'building', fa: 'fa-hospital' },
  { to: '/admin/approvals', label: 'Approvals', icon: 'check', fa: 'fa-clipboard-check' },
  { to: '/admin/audit', label: 'Audit', icon: 'doc', fa: 'fa-list-check' },
];

// Ad links may use either address; keep ?utm_… and #enquire on the way through.
function ToClinicLanding() {
  const { search, hash } = useLocation();
  return <Navigate to={`/clinic${search}${hash}`} replace />;
}

export default function App() {
  const { user } = useAuth();
  const location = useLocation();

  /**
   * Remount the whole routed tree when the signed-in identity changes.
   *
   * Without this React reconciles by position: the district-admin and
   * super-admin trees share PortalShell-shaped layouts, so signing out and
   * back in as a different role REUSED the same component instances, and with
   * them the data useApi had already fetched for the previous user. The new
   * role saw the old role's dashboard until a manual reload tore everything
   * down. Keying on the user id forces a genuine unmount/remount, which is the
   * same teardown a reload gives — without the reload.
   */
  const identity = user?._id ?? user?.id ?? 'guest';

  return (
    <>
    <CookieBanner />
    <ImpersonationBanner />
    <ForcePasswordChange />
    <SubmissionStatusToasts />
    <ErrorBoundary resetKey={location.pathname}>
    <Routes key={identity}>
      {/* Legal and company pages, each at its own address: /privacy-policy,
          /terms, /cookie-policy, /clinic-terms, /refund-policy,
          /medical-disclaimer, /grievance-redressal, /about, /contact. */}
      {LEGAL_DOCS.map((d) => <Route key={d.slug} path={`/${d.slug}`} element={<LegalView />} />)}
      <Route path="/privacy" element={<Navigate to="/privacy-policy" replace />} />
      <Route path="/terms-and-conditions" element={<Navigate to="/terms" replace />} />
      <Route path="/cookies" element={<Navigate to="/cookie-policy" replace />} />

      {/* mediigo.in → the patient portal for guests; signed-in users go home. */}
      <Route path="/" element={<RedirectHome />} />
      {/* Patients sign in here (OTP) — booking a doctor sends guests here. */}
      {/* Keyed: without it React reuses the /login instance on /clinic/login
          and carries over its "patient" tab, OTP step and typed number. */}
      <Route path="/login" element={<LoginView key="patient" audience="patient" />} />
      {/* Patient sign-up: name, number, and password or OTP-only sign-in. */}
      <Route path="/signup" element={<SignupView />} />

      {/* Mediigo for clinics, on the same domain like a partner site:
          /clinic is the public landing page doctors reach from ads, and
          /clinic/login is where doctors, the front desk and Mediigo staff
          sign in. Every staff page sends a signed-out visitor there. */}
      <Route path="/clinic" element={<DoctorLandingView />} />
      <Route path="/clinic/login" element={<LoginView key="staff" audience="staff" />} />
      <Route path="/for-doctors" element={<ToClinicLanding />} />
      <Route path="/staff/login" element={<Navigate to="/clinic/login" replace />} />
      <Route path="/403" element={<ForbiddenView />} />
      {/* Unauthed by design: a waiting-room screen cannot hold an expiring
          session, so it authenticates with a signed standee credential. */}
      <Route path="/display/:serialId" element={<DisplayView />} />
      {/* A walk-in's paper slip carries this link: no app, no login, just
          their own token's live position. */}
      <Route path="/t/:tokenId" element={<TrackTokenView />} />

      {/* Patient — /p/explore is browsable as a guest.
          PublicOrRoleHome is what stops a doctor who signed in while sitting on
          /p/explore from being served the patient shell: the route is public,
          so nothing else would move them off it. */}
      <Route
        element={(
          <PublicOrRoleHome roles={[ROLES.PATIENT]}>
            <PortalShell items={PATIENT_NAV} subtitle="Patient OPD Portal" variant="patient" />
          </PublicOrRoleHome>
        )}
      >
        <Route path="/p/explore" element={<ExploreView />} />
        {/* Public like Explore: a profile is worth reading before signing in. */}
        <Route path="/p/doctors/:doctorId" element={<DoctorDetailView />} />
        <Route path="/p/tracker" element={<RequireAuth><TrackerView /></RequireAuth>} />
        <Route path="/p/bookings" element={<RequireAuth><BookingsView /></RequireAuth>} />
        {/* Cashfree sends redirect-based payments (some UPI apps, netbanking) back here. */}
        <Route path="/p/payment-return" element={<RequireAuth><PaymentReturnView /></RequireAuth>} />
        <Route path="/p/records" element={<RequireAuth><RecordsView /></RequireAuth>} />
        <Route path="/p/profile" element={<RequireAuth><ProfileView /></RequireAuth>} />
      </Route>

      {/* Old bare-root patient urls, preserved as redirects. */}
      {PATIENT_LEGACY.map((seg) => (
        <Route key={seg} path={`/${seg}`} element={<Navigate to={`/p/${seg}`} replace />} />
      ))}

      <Route
        element={
          <RequireRole roles={[ROLES.DOCTOR]}>
            <PortalShell items={DOCTOR_NAV} subtitle="OPD Desk" variant="desk" />
          </RequireRole>
        }
      >
        <Route path="/d/chamber" element={<DoctorChamberView />} />
        <Route path="/d/rx" element={<RxView />} />
        <Route path="/d/walkin" element={<WalkInView />} />
        <Route path="/d/roster" element={<RosterView />} />
        <Route path="/d/analytics" element={<AnalyticsView />} />
        <Route path="/d/profile" element={<DeskProfileView />} />
        <Route path="/d/followups" element={<DoctorFollowUpsView />} />
        {/* The old roster page; the queue tab carries the full roster now. */}
        <Route path="/d/queue" element={<Navigate to="/d/chamber" replace />} />
      </Route>

      <Route
        element={
          <RequireRole roles={[ROLES.RECEPTIONIST]}>
            <PortalShell items={RECEPTION_NAV} subtitle="Front Desk" variant="desk" />
          </RequireRole>
        }
      >
        <Route path="/r/queue" element={<ReceptionQueueView />} />
        <Route path="/r/rx" element={<RxView />} />
        <Route path="/r/walkin" element={<WalkInView />} />
        <Route path="/r/roster" element={<RosterView />} />
        <Route path="/r/analytics" element={<AnalyticsView />} />
        <Route path="/r/profile" element={<DeskProfileView />} />
        <Route path="/r/petty" element={<PettyCashView />} />
        {/* Revenue was renamed Analytics; keep old links working. */}
        <Route path="/r/revenue" element={<Navigate to="/r/analytics" replace />} />
      </Route>

      <Route
        element={
          <RequireRole roles={[ROLES.PHARMACIST]}>
            <PortalShell items={PHARMACY_NAV} subtitle="Pharmacy" variant="desk" />
          </RequireRole>
        }
      >
        <Route path="/ph/queue" element={<PharmacyView key="queue" view="PENDING" />} />
        <Route path="/ph/history" element={<PharmacyView key="history" view="DONE" />} />
        <Route path="/ph/account" element={<AccountView />} />
      </Route>

      <Route
        element={
          <RequireRole roles={[ROLES.FIELD_AGENT]}>
            <PortalShell items={AGENT_NAV} subtitle="Field Agent" variant="desk" />
          </RequireRole>
        }
      >
        <Route path="/a/followups" element={<AgentFollowUpsView />} />
        <Route path="/a/onboard" element={<AgentOnboardView />} />
        <Route path="/a/performance" element={<AgentPerformanceView />} />
        <Route path="/a/submissions" element={<AgentSubmissionsView />} />
        <Route path="/a/account" element={<AccountView />} />
      </Route>

      {/* Exec Admin and Super Admin share this tree; the server enforces the
          district scope from the JWT, so the client never sends a districtId. */}
      <Route
        element={
          <RequireRole roles={[ROLES.EXEC_ADMIN, ROLES.SUPER_ADMIN]}>
            <PortalShell items={ADMIN_NAV} subtitle="District Operations" variant="desk" />
          </RequireRole>
        }
      >
        <Route path="/admin" element={<ExecDashboardView />} />
        <Route path="/admin/clinics" element={<ClinicsView />} />
        <Route path="/admin/approvals" element={<ApprovalsView />} />
        <Route path="/admin/audit" element={<AuditView />} />
        <Route path="/admin/account" element={<AccountView />} />
      </Route>

      {/* Super Admin console — its own dark-sidebar shell, matching the
          Admin.html command centre rather than the portal chrome. */}
      <Route
        element={
          <RequireRole roles={[ROLES.SUPER_ADMIN]}>
            <AdminConsoleLayout />
          </RequireRole>
        }
      >
        <Route path="/super" element={<SuperDashboardView />} />
        <Route path="/super/live" element={<LiveMonitorView />} />
        <Route path="/super/attendance" element={<PatientsView />} />
        <Route path="/super/patients" element={<PatientsMasterView />} />
        <Route path="/super/patients/:key" element={<PatientProfileView />} />
        <Route path="/super/clinics" element={<ClinicsMasterView />} />
        <Route path="/super/specialties" element={<SpecialtiesView />} />
        <Route path="/super/billing" element={<BillingView />} />
        <Route path="/super/reviews" element={<ReviewsView />} />
        <Route path="/super/agents" element={<AgentsView />} />
        <Route path="/super/executives" element={<ExecutivesView />} />
        <Route path="/super/staff" element={<StaffView />} />
        <Route path="/super/account" element={<AccountView />} />
        <Route path="/super/staff/:id" element={<StaffProfileView />} />
        <Route path="/super/approvals" element={<MasterApprovalsView />} />
        <Route path="/super/financials" element={<FinancialAuditView />} />
        <Route path="/super/complaints" element={<ComplaintsView />} />
        <Route path="/super/security" element={<SecurityPolicyView />} />
        <Route path="/super/payments" element={<PaymentGatewayView />} />
        <Route path="/super/enquiries" element={<EnquiriesView />} />
        <Route path="/super/lead-scraper" element={<LeadScraperView />} />
        <Route path="/super/crm" element={<LeadCrmView />} />
      </Route>

      <Route path="*" element={<NotFoundView />} />
    </Routes>
    </ErrorBoundary>
    </>
  );
}
