import { BrowserRouter, Routes, Route, Navigate, useLocation } from "react-router-dom";
import { AuthProvider } from "./context/AuthContext";
import AdminLayout from "./components/layout/AdminLayout";
import { RequirePermission } from "./components/common/RequirePermission";

import LoginPage from "./pages/LoginPage";
import ForcedPasswordChangePage from "./pages/ForcedPasswordChangePage";
import AcceptInvitePage from "./pages/AcceptInvitePage";
import MyAccountPage from "./pages/MyAccountPage";

// Staff Governance Modules
import UserAccountsManager from "./pages/staff/UserAccountsManager";
import RolesPermissionsManager from "./pages/staff/RolesPermissionsManager";
import StaffDirectoryManager from "./pages/staff/StaffDirectoryManager";
import ActivityLogsViewer from "./pages/staff/ActivityLogsViewer";
import AccessRequestsManager from "./pages/staff/AccessRequestsManager";

import DashboardOverview from "./pages/DashboardOverview";
import NewsManager from "./pages/NewsManager";
import MediaManager from "./pages/MediaManager";
import PatientsManager from "./pages/PatientsManager";
import PatientReports from "./pages/patients/PatientReports";
import ImpactReports from "./pages/programmes/ImpactReports";
import MembersManager from "./pages/MembersManager";
import ApplicationsManager from "./pages/ApplicationsManager";
import SiteSettingsManager from "./pages/SiteSettingsManager";
import LeadershipManager from "./pages/LeadershipManager";
import CareersManager from "./pages/CareersManager";
import PublicationsManager from "./pages/PublicationsManager";
import StoriesManager from "./pages/StoriesManager";

// Dedicated Control Center Dashboards
import CMSDashboard from "./pages/cms/CMSDashboard";
import ContentApprovals from "./pages/cms/ContentApprovals";
import SitePages from "./pages/cms/SitePages";
import LanguagesManager from "./pages/settings/LanguagesManager";
import OrganisationProfile from "./pages/settings/OrganisationProfile";
import ImpactFigures from "./pages/settings/ImpactFigures";
import PoliciesEditor from "./pages/settings/PoliciesEditor";
import SitePageEditor from "./pages/cms/SitePageEditor";
import CommunityDashboard from "./pages/community/CommunityDashboard";
import ProgrammesDashboard from "./pages/programmes/ProgrammesDashboard";

// Finance Sub-pages
import DonationOverview from "./pages/finance/DonationOverview";
import DonorDirectory from "./pages/community/DonorDirectory";
import TransactionsManager from "./pages/finance/TransactionsManager";
import OnlinePayments from "./pages/finance/OnlinePayments";
import ReconciliationManager from "./pages/finance/ReconciliationManager";
import RefundsManager from "./pages/finance/RefundsManager";
import ReceiptsManager from "./pages/finance/ReceiptsManager";
import ExpensesManager from "./pages/finance/ExpensesManager";
import BudgetsManager from "./pages/finance/BudgetsManager";
import FinancialReportsManager from "./pages/finance/FinancialReportsManager";

// Other Platform Modules
import {
  MembershipModule,
  VolunteersModule,
  PartnersModule,
  ProgrammesModule,
  CommunityModule,
  GovernanceModule,
  CommunicationsModule,
  SystemHealthModule,
} from "./pages/modules/GeneralModules";

import { Toaster } from "sonner";
import { EditGate } from "./components/common/Allowed";
import { CAREER_APPLICATIONS, COMMUNITY_OVERVIEW, DONOR_LIST, FORMS_HUB, MEMBER_LIST, PARTNERS, PATIENT_RECORDS, VOLUNTEERS } from "./config/access";
import PageErrorBoundary from "./components/common/PageErrorBoundary";

function ProtectedRoute({
  permission,
  anyOf,
  moduleName,
  children,
}: {
  permission?: string;
  anyOf?: string[];
  moduleName?: string;
  children: React.ReactNode;
}) {
  const { pathname } = useLocation();
  return (
    <RequirePermission permission={permission} anyOf={anyOf} moduleName={moduleName}>
      <AdminLayout>
        <PageErrorBoundary key={pathname}>{children}</PageErrorBoundary>
      </AdminLayout>
    </RequirePermission>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <Toaster position="top-right" richColors theme="dark" closeButton />
      <BrowserRouter>
        <Routes>
          {/* Public Login & Onboarding Routes */}
          <Route path="/login" element={<LoginPage />} />
          <Route path="/accept-invite" element={<AcceptInvitePage />} />
          <Route path="/change-password" element={<ForcedPasswordChangePage />} />
          {/* User Account & Security Settings */}
          <Route
            path="/account"
            element={
              <ProtectedRoute>
                <MyAccountPage />
              </ProtectedRoute>
            }
          />

          {/* 1. Root & Super Admin Dashboard */}
          <Route
            path="/"
            element={
              <ProtectedRoute>
                <DashboardOverview />
              </ProtectedRoute>
            }
          />
          <Route
            path="/dashboard"
            element={
              <ProtectedRoute>
                <DashboardOverview />
              </ProtectedRoute>
            }
          />

          {/* 2. Website & CMS Control Center */}
          <Route
            path="/cms"
            element={
              <ProtectedRoute permission="cms.dashboard:view" moduleName="Website & CMS">
                <CMSDashboard />
              </ProtectedRoute>
            }
          />
          <Route
            path="/cms/approvals"
            element={
              <ProtectedRoute permission="cms.content:review" moduleName="Content Approvals">
                <ContentApprovals />
              </ProtectedRoute>
            }
          />
          <Route
            path="/cms/policies"
            element={
              <ProtectedRoute permission="cms.settings:view" moduleName="Policies">
                <EditGate permission="cms.settings:edit"><PoliciesEditor /></EditGate>
              </ProtectedRoute>
            }
          />
          <Route
            path="/cms/impact-figures"
            element={
              <ProtectedRoute permission="cms.settings:view" moduleName="Impact Figures">
                <EditGate permission="cms.settings:edit"><ImpactFigures /></EditGate>
              </ProtectedRoute>
            }
          />
          <Route
            path="/cms/languages"
            element={
              <ProtectedRoute permission="cms.settings:view" moduleName="Languages">
                <EditGate permission="cms.settings:edit"><LanguagesManager /></EditGate>
              </ProtectedRoute>
            }
          />
          <Route
            path="/cms/organisation"
            element={
              <ProtectedRoute permission="cms.settings:view" moduleName="Organisation & Documents">
                <EditGate permission="cms.settings:edit"><OrganisationProfile /></EditGate>
              </ProtectedRoute>
            }
          />
          <Route
            path="/cms/pages"
            element={
              <ProtectedRoute permission="cms.settings:view" moduleName="Website Pages">
                <SitePages />
              </ProtectedRoute>
            }
          />
          <Route
            path="/cms/pages/:pageId"
            element={
              <ProtectedRoute permission="cms.settings:view" moduleName="Website Pages">
                <EditGate permission="cms.settings:edit"><SitePageEditor /></EditGate>
              </ProtectedRoute>
            }
          />
          <Route
            path="/cms/dashboard"
            element={
              <ProtectedRoute permission="cms.dashboard:view" moduleName="Website & CMS">
                <CMSDashboard />
              </ProtectedRoute>
            }
          />

          {/* 3. Donations & Finance */}
          <Route
            path="/finance"
            element={
              <ProtectedRoute permission="finance.donation:view" moduleName="Donation Management">
                <DonationOverview />
              </ProtectedRoute>
            }
          />
          <Route
            path="/finance/expenses"
            element={
              <ProtectedRoute permission="finance.expense:view" moduleName="Expenses Ledger">
                <ExpensesManager />
              </ProtectedRoute>
            }
          />
          <Route
            path="/finance/online"
            element={
              <ProtectedRoute permission="finance.donation:view" moduleName="Online Payments">
                <OnlinePayments />
              </ProtectedRoute>
            }
          />
          <Route
            path="/finance/reconciliation"
            element={
              <ProtectedRoute permission="finance.reconciliation:view" moduleName="Bank Reconciliation">
                <ReconciliationManager />
              </ProtectedRoute>
            }
          />
          <Route
            path="/finance/reports"
            element={
              <ProtectedRoute permission="finance.report:view" moduleName="Financial Reports">
                <FinancialReportsManager />
              </ProtectedRoute>
            }
          />
          <Route
            path="/finance/receipts"
            element={
              <ProtectedRoute permission="finance.receipt:view" moduleName="Donation Receipts">
                <ReceiptsManager />
              </ProtectedRoute>
            }
          />
          <Route
            path="/finance/transactions"
            element={
              <ProtectedRoute permission="finance.donation:view" moduleName="Transactions Register">
                <TransactionsManager />
              </ProtectedRoute>
            }
          />
          <Route
            path="/finance/refunds"
            element={
              <ProtectedRoute permission="finance.refund:view" moduleName="Donation Refunds">
                <RefundsManager />
              </ProtectedRoute>
            }
          />
          <Route
            path="/finance/budgets"
            element={
              <ProtectedRoute permission="finance.budget:view" moduleName="Fiscal Budgets">
                <BudgetsManager />
              </ProtectedRoute>
            }
          />

          {/* 4. Membership */}
          <Route
            path="/membership"
            element={
              <ProtectedRoute permission="membership.member:view" moduleName="Member Directory">
                <MembersManager />
              </ProtectedRoute>
            }
          />
          <Route
            path="/membership/applications"
            element={
              <ProtectedRoute permission="membership.member:view" moduleName="Membership Applications">
                <MembersManager />
              </ProtectedRoute>
            }
          />
          {["/membership/cards", "/membership/renewals"].map((path) => (
            <Route
              key={path}
              path={path}
              element={
                <ProtectedRoute permission="membership.member:view" moduleName="Membership">
                  <MembersManager />
                </ProtectedRoute>
              }
            />
          ))}
          <Route path="/membership/*" element={<Navigate to="/membership" replace />} />

          {/* 5. Volunteers & Mentors */}
          <Route
            path="/volunteers"
            element={<Navigate to="/volunteers/applications" replace />}
          />
          <Route
            path="/volunteers/applications"
            element={
              <ProtectedRoute anyOf={VOLUNTEERS} moduleName="Volunteer Applications">
                <ApplicationsManager initialTab="volunteer" />
              </ProtectedRoute>
            }
          />
          <Route
            path="/volunteers/mentor-applications"
            element={
              <ProtectedRoute anyOf={VOLUNTEERS} moduleName="Mentor Applications">
                <ApplicationsManager initialTab="mentor" />
              </ProtectedRoute>
            }
          />
          <Route
            path="/volunteers/activities"
            element={
              <ProtectedRoute anyOf={VOLUNTEERS} moduleName="Volunteer Activities">
                <VolunteersModule />
              </ProtectedRoute>
            }
          />
          <Route path="/volunteers/*" element={<Navigate to="/volunteers/applications" replace />} />

          {/* 6. Partners & Sponsors */}
          <Route
            path="/partners"
            element={<Navigate to="/partners/enquiries" replace />}
          />
          <Route
            path="/partners/enquiries"
            element={
              <ProtectedRoute anyOf={PARTNERS} moduleName="Partner Enquiries">
                <ApplicationsManager initialTab="partner" />
              </ProtectedRoute>
            }
          />
          <Route
            path="/partners/sponsors-enquiries"
            element={
              <ProtectedRoute anyOf={PARTNERS} moduleName="Sponsor Enquiries">
                <ApplicationsManager initialTab="sponsor" />
              </ProtectedRoute>
            }
          />
          <Route
            path="/partners/agreements"
            element={
              <ProtectedRoute anyOf={PARTNERS} moduleName="Partner Agreements">
                <PartnersModule />
              </ProtectedRoute>
            }
          />
          <Route path="/partners/*" element={<Navigate to="/partners/enquiries" replace />} />

          {/* 7. ISLAH Community Control Center */}
          <Route
            path="/community"
            element={
              <ProtectedRoute anyOf={COMMUNITY_OVERVIEW} moduleName="Community Overview">
                <CommunityDashboard />
              </ProtectedRoute>
            }
          />
          <Route
            path="/community/overview"
            element={
              <ProtectedRoute anyOf={COMMUNITY_OVERVIEW} moduleName="Community Overview">
                <CommunityDashboard />
              </ProtectedRoute>
            }
          />
          <Route
            path="/community/members"
            element={
              <ProtectedRoute anyOf={MEMBER_LIST} moduleName="Member Directory">
                <MembersManager />
              </ProtectedRoute>
            }
          />
          <Route
            path="/community/donors"
            element={
              <ProtectedRoute anyOf={DONOR_LIST} moduleName="Donor Directory">
                <DonorDirectory />
              </ProtectedRoute>
            }
          />
          <Route
            path="/community/partners"
            element={
              <ProtectedRoute anyOf={PARTNERS} moduleName="Partner & Sponsor Directory">
                <ApplicationsManager initialTab="partner" />
              </ProtectedRoute>
            }
          />
          <Route
            path="/community/volunteers"
            element={
              <ProtectedRoute anyOf={VOLUNTEERS} moduleName="Volunteer & Mentor Directory">
                <ApplicationsManager initialTab="volunteer" />
              </ProtectedRoute>
            }
          />

          {/* 8. Programmes & Impact Control Center */}
          <Route
            path="/programmes"
            element={
              <ProtectedRoute permission="programme.overview:view" moduleName="Programmes Dashboard">
                <ProgrammesDashboard />
              </ProtectedRoute>
            }
          />
          <Route
            path="/programmes/initiatives"
            element={
              <ProtectedRoute permission="programme.initiative:view" moduleName="Initiatives & Field Activities">
                <ProgrammesModule />
              </ProtectedRoute>
            }
          />
          <Route
            path="/programmes/reports"
            element={
              <ProtectedRoute permission="programme.impact:view" moduleName="Impact Reports">
                <ImpactReports />
              </ProtectedRoute>
            }
          />
          <Route
            path="/programmes/patient-reports"
            element={
              <ProtectedRoute anyOf={PATIENT_RECORDS} moduleName="Patient Case Reports">
                <PatientReports />
              </ProtectedRoute>
            }
          />
          <Route path="/programmes/*" element={<Navigate to="/programmes" replace />} />

          {/* 9. Governance & Reports */}
          <Route
            path="/governance"
            element={
              <ProtectedRoute permission="governance.report:view" moduleName="Governance & Disclosures">
                <GovernanceModule />
              </ProtectedRoute>
            }
          />
          <Route
            path="/governance/financial-reports"
            element={
              <ProtectedRoute permission="finance.report:view" moduleName="Audited Financial Reports">
                <FinancialReportsManager />
              </ProtectedRoute>
            }
          />
          <Route path="/governance/*" element={<Navigate to="/governance" replace />} />

          {/* 10. Communications & Inbound Inquiries */}
          <Route
            path="/communications"
            element={
              <ProtectedRoute permission="comms.broadcast:view" moduleName="Communications Console">
                <CommunicationsModule />
              </ProtectedRoute>
            }
          />
          <Route
            path="/communications/announcements"
            element={
              <ProtectedRoute permission="cms.news:view" moduleName="Announcements & News">
                <NewsManager />
              </ProtectedRoute>
            }
          />
          <Route path="/communications/*" element={<Navigate to="/communications" replace />} />

          {/* 11. System Health (Single Dedicated Page) */}
          <Route
            path="/system-health"
            element={
              <ProtectedRoute permission="system.health:view" moduleName="System Health">
                <SystemHealthModule />
              </ProtectedRoute>
            }
          />
          <Route path="/system-health/*" element={<Navigate to="/system-health" replace />} />

          {/* 12. Staff & Roles Governance */}
          <Route
            path="/staff"
            element={
              <ProtectedRoute permission="system.staff:view" moduleName="Staff Accounts">
                <UserAccountsManager />
              </ProtectedRoute>
            }
          />
          <Route
            path="/staff/directory"
            element={
              <ProtectedRoute permission="system.staff:view" moduleName="Staff Directory">
                <StaffDirectoryManager />
              </ProtectedRoute>
            }
          />
          <Route
            path="/staff/accounts"
            element={
              <ProtectedRoute permission="system.staff:view" moduleName="User Accounts">
                <UserAccountsManager />
              </ProtectedRoute>
            }
          />
          <Route
            path="/staff/roles"
            element={
              <ProtectedRoute permission="system.role:view" moduleName="Roles & Permissions">
                <RolesPermissionsManager />
              </ProtectedRoute>
            }
          />
          <Route
            path="/staff/logs"
            element={
              <ProtectedRoute permission="governance.audit_log:view" moduleName="Activity Logs">
                <ActivityLogsViewer />
              </ProtectedRoute>
            }
          />
          <Route
            path="/staff/access-requests"
            element={
              <ProtectedRoute moduleName="Access Requests">
                <AccessRequestsManager />
              </ProtectedRoute>
            }
          />

          {/* 13. Settings (Dedicated Platform Settings) */}
          <Route
            path="/settings"
            element={
              <ProtectedRoute permission="cms.settings:view" moduleName="Website Settings">
                <EditGate permission="cms.settings:edit"><SiteSettingsManager /></EditGate>
              </ProtectedRoute>
            }
          />

          {/* Backwards Compatibility / Direct Manager Routes */}
          <Route
            path="/news"
            element={
              <ProtectedRoute permission="cms.news:view" moduleName="News & Events">
                <NewsManager />
              </ProtectedRoute>
            }
          />
          <Route
            path="/media"
            element={
              <ProtectedRoute permission="cms.media:view" moduleName="Media Library">
                <MediaManager />
              </ProtectedRoute>
            }
          />
          <Route
            path="/patients"
            element={
              <ProtectedRoute permission="cms.patient:view" moduleName="Patient Appeals">
                <PatientsManager />
              </ProtectedRoute>
            }
          />
          <Route
            path="/members"
            element={
              <ProtectedRoute anyOf={MEMBER_LIST} moduleName="Member Directory">
                <MembersManager />
              </ProtectedRoute>
            }
          />
          <Route
            path="/careers"
            element={
              <ProtectedRoute permission="cms.career:view" moduleName="Careers">
                <CareersManager />
              </ProtectedRoute>
            }
          />
          <Route
            path="/careers/applications"
            element={
              <ProtectedRoute anyOf={CAREER_APPLICATIONS} moduleName="Job Applications">
                <CareersManager section="applications" />
              </ProtectedRoute>
            }
          />
          <Route
            path="/publications"
            element={
              <ProtectedRoute permission="cms.publication:view" moduleName="Publications">
                <PublicationsManager />
              </ProtectedRoute>
            }
          />
          <Route
            path="/stories"
            element={
              <ProtectedRoute permission="cms.story:view" moduleName="Success Stories">
                <StoriesManager />
              </ProtectedRoute>
            }
          />
          <Route
            path="/leadership"
            element={
              <ProtectedRoute permission="cms.settings:view" moduleName="About Us Management">
                <EditGate permission="cms.settings:edit"><LeadershipManager /></EditGate>
              </ProtectedRoute>
            }
          />
          <Route
            path="/applications"
            element={
              <ProtectedRoute anyOf={FORMS_HUB} moduleName="Applications & Forms">
                <ApplicationsManager />
              </ProtectedRoute>
            }
          />

          {/* Catch-all fallback */}
          <Route path="*" element={<Navigate to="/dashboard" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
