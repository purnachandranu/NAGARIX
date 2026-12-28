import { useCallback, useEffect, useMemo, useState } from 'react';
import { APIProvider } from '@vis.gl/react-google-maps';
import {
  BarChart3,
  Bell,
  FilePlus2,
  LayoutDashboard,
  LogIn,
  LogOut,
  MapPin,
  Menu,
  SearchCheck,
  X,
} from 'lucide-react';
import { AdminAnalyticsView } from './components/AdminAnalyticsView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { GrievanceDetailDrawer } from './components/GrievanceDetailDrawer';
import { LiveMapView } from './components/LiveMapView';
import { NotificationsView } from './components/NotificationsView';
import { OverviewView } from './components/OverviewView';
import { ReportIssueView } from './components/ReportIssueView';
import { TrackTicketView } from './components/TrackTicketView';
import { useCivicStore } from './hooks/useCivicStore';
import type { ActiveTab, Grievance } from './types/grievance';

const NAV_ITEMS: { id: ActiveTab; label: string; icon: typeof LayoutDashboard }[] = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'map', label: 'Live Map', icon: MapPin },
  { id: 'report', label: 'Report Issue', icon: FilePlus2 },
  { id: 'track', label: 'Track Ticket', icon: SearchCheck },
  { id: 'notifications', label: 'Notifications', icon: Bell },
  { id: 'admin', label: 'Admin Console', icon: BarChart3 },
];

const PAGE_TITLES: Record<ActiveTab, string> = {
  overview: 'Overview',
  map: 'Live City Map',
  report: 'Report Issue',
  track: 'Track Ticket',
  notifications: 'Notifications',
  admin: 'Admin Analytics',
};

function CivicPortalShell() {
  const store = useCivicStore();
  const [activeTab, setActiveTab] = useState<ActiveTab>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [selectedGrievanceId, setSelectedGrievanceId] = useState<string | null>(null);
  const [trackTargetId, setTrackTargetId] = useState('');
  const [pendingCoords, setPendingCoords] = useState<{
    lat: number;
    lng: number;
    address?: string;
  } | null>(null);
  const [quotaExceeded, setQuotaExceeded] = useState(false);

  useEffect(() => {
    const handler = () => setQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', handler);
    return () => window.removeEventListener('gmp-quota-exceeded', handler);
  }, []);

  const unreadCount = useMemo(
    () => store.notifications.filter((n) => !n.read).length,
    [store.notifications],
  );

  const selectedGrievance: Grievance | null = useMemo(
    () => store.grievances.find((g) => g.id === selectedGrievanceId) ?? null,
    [selectedGrievanceId, store.grievances],
  );

  const navigate = useCallback((tab: ActiveTab) => {
    setActiveTab(tab);
    setMobileMenuOpen(false);
  }, []);

  const handleTrackByCode = useCallback((trackingId: string) => {
    setTrackTargetId(trackingId);
    setSelectedGrievanceId(null);
    setActiveTab('track');
  }, []);

  const handlePinFromMap = useCallback((coords: { lat: number; lng: number; address?: string }) => {
    setPendingCoords(coords);
    setActiveTab('report');
  }, []);

  const consumeInitialCoords = useCallback(() => {
    setPendingCoords(null);
  }, []);

  const canManage = !store.usingCloud || store.isAdmin;

  return (
    <div className="min-h-screen bg-[#F6F8FC] text-[#0F172A] flex flex-col">
      {quotaExceeded && (
        <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
          <span>
            Google Maps Platform quota reached. If you are the app owner, visit{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold text-amber-950 hover:text-amber-800"
            >
              maps developer site
            </a>{' '}
            for instructions to update your account.
          </span>
        </div>
      )}

      <div className="flex flex-1 min-h-0">
        {/* Desktop Sidebar */}
        <aside className="hidden lg:flex lg:flex-col w-[248px] shrink-0 bg-white border-r border-slate-200 sticky top-0 h-screen">
          <div className="px-6 py-5 border-b border-slate-100">
            <button
              type="button"
              onClick={() => navigate('overview')}
              className="font-brand text-2xl font-extrabold tracking-tight text-slate-900 whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-2.5 leading-none"
            >
              <span
                className="w-2.5 h-6 rounded-sm bg-gradient-to-b from-[#2563EB] via-[#7C3AED] to-[#0284C7]"
                aria-hidden="true"
              />
              nagarix
            </button>
          </div>

          <nav aria-label="Primary" className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
            {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
              const active = activeTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => navigate(id)}
                  aria-current={active ? 'page' : undefined}
                  className={`w-full flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-lg text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-[#2563EB] text-white shadow-sm'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  <span className="flex items-center gap-3">
                    <Icon className="w-4 h-4 shrink-0" />
                    {label}
                  </span>
                  {id === 'notifications' && unreadCount > 0 && (
                    <span
                      className={`font-mono text-xs tabular-nums ${
                        active ? 'text-blue-100' : 'text-[#E11D48] font-bold'
                      }`}
                    >
                      {unreadCount}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Auth Footer */}
          <div className="p-4 border-t border-slate-100 space-y-2.5">
            {store.user ? (
              <div className="space-y-2">
                <div className="text-xs">
                  <p className="font-semibold text-slate-900 truncate">
                    {store.user.displayName || 'Citizen'}
                  </p>
                  <p className="text-slate-500 truncate">{store.user.email}</p>
                  <p className="mt-1 text-[11px] font-medium text-[#059669]">
                    {store.isAdmin ? 'Admin · Cloud synced' : 'Citizen · Cloud synced'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void store.handleSignOut()}
                  className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Sign out
                </button>
              </div>
            ) : (
              <div className="space-y-2">
                <p className="text-xs text-slate-500 leading-snug">
                  Sign in to sync reports across devices.
                </p>
                <button
                  type="button"
                  onClick={() => void store.handleSignIn()}
                  className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-900 hover:bg-slate-50 cursor-pointer"
                >
                  <LogIn className="w-3.5 h-3.5 text-[#2563EB]" />
                  Sign in with Google
                </button>
              </div>
            )}
            {store.authError && (
              <p className="text-[11px] text-[#E11D48]">{store.authError}</p>
            )}
          </div>
        </aside>

        {/* Mobile Nav Drawer */}
        {mobileMenuOpen && (
          <div
            className="fixed inset-0 z-50 lg:hidden bg-slate-950/40"
            onClick={() => setMobileMenuOpen(false)}
          >
            <aside
              className="w-[268px] max-w-[85vw] h-full bg-white shadow-xl flex flex-col"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
                <span className="font-brand text-xl font-extrabold tracking-tight text-slate-900 leading-none">
                  nagarix
                </span>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  aria-label="Close navigation menu"
                  className="p-2 rounded-lg text-slate-500 hover:bg-slate-100"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <nav aria-label="Mobile navigation" className="flex-1 p-3 space-y-1">
                {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
                  const active = activeTab === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => navigate(id)}
                      className={`w-full flex items-center justify-between gap-3 px-3.5 py-3 rounded-lg text-sm font-semibold ${
                        active ? 'bg-[#2563EB] text-white' : 'text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      <span className="flex items-center gap-3">
                        <Icon className="w-4 h-4" />
                        {label}
                      </span>
                      {id === 'notifications' && unreadCount > 0 && (
                        <span className={`font-mono text-xs ${active ? 'text-blue-100' : 'text-[#E11D48]'}`}>
                          {unreadCount}
                        </span>
                      )}
                    </button>
                  );
                })}
              </nav>
              <div className="p-4 border-t border-slate-100">
                {store.user ? (
                  <button
                    type="button"
                    onClick={() => void store.handleSignOut()}
                    className="w-full inline-flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    Sign out ({store.user.displayName || 'Citizen'})
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void store.handleSignIn()}
                    className="w-full inline-flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-900"
                  >
                    <LogIn className="w-3.5 h-3.5 text-[#2563EB]" />
                    Sign in with Google
                  </button>
                )}
              </div>
            </aside>
          </div>
        )}

        {/* Main Viewport */}
        <div className="flex-1 flex flex-col min-w-0">
          <header className="sticky top-0 z-30 h-16 bg-white/95 backdrop-blur border-b border-slate-200 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                aria-label="Open navigation menu"
                className="lg:hidden p-2 -ml-2 rounded-lg text-slate-700 hover:bg-slate-100 shrink-0"
              >
                <Menu className="w-5 h-5" />
              </button>
              <span className="lg:hidden font-brand text-xl font-extrabold tracking-tight text-slate-900 whitespace-nowrap shrink-0 leading-none">
                nagarix
              </span>
              <div className="hidden lg:flex items-center gap-2 text-sm text-slate-500 whitespace-nowrap">
                <span>Municipal Portal</span>
                <span aria-hidden="true">/</span>
                <span className="font-semibold text-slate-900">{PAGE_TITLES[activeTab]}</span>
              </div>
            </div>

            <div className="flex items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={() => navigate('report')}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <FilePlus2 className="w-4 h-4" />
                Report Issue
              </button>
            </div>
          </header>

          <main className="flex-1 px-4 sm:px-6 lg:px-8 py-6 max-w-[1440px] w-full mx-auto">
            {store.cloudLoading && store.grievances.length === 0 ? (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 animate-pulse">
                {[1, 2, 3, 4].map((i) => (
                  <div key={i} className="h-28 bg-white border border-slate-200 rounded-xl" />
                ))}
              </div>
            ) : activeTab === 'overview' ? (
              <OverviewView
                grievances={store.grievances}
                weights={store.weights}
                quotaExceeded={quotaExceeded}
                onNavigate={navigate}
                onSelectGrievance={(g) => setSelectedGrievanceId(g.id)}
                onUpvote={(id) => void store.upvoteGrievance(id)}
              />
            ) : activeTab === 'map' ? (
              <LiveMapView
                grievances={store.grievances}
                weights={store.weights}
                quotaExceeded={quotaExceeded}
                onSelectGrievance={(g) => setSelectedGrievanceId(g.id)}
                onUpvote={(id) => void store.upvoteGrievance(id)}
                onPinReportAt={handlePinFromMap}
              />
            ) : activeTab === 'report' ? (
              <ReportIssueView
                existingGrievances={store.grievances}
                quotaExceeded={quotaExceeded}
                initialCoords={pendingCoords}
                onConsumeInitialCoords={consumeInitialCoords}
                onSubmitReport={store.createGrievance}
                onTrackTicket={handleTrackByCode}
              />
            ) : activeTab === 'track' ? (
              <TrackTicketView
                grievances={store.grievances}
                weights={store.weights}
                initialTrackingId={trackTargetId}
                onSelectGrievance={(g) => setSelectedGrievanceId(g.id)}
              />
            ) : activeTab === 'notifications' ? (
              <NotificationsView
                notifications={store.notifications}
                browserPushPermission={store.browserPushPermission}
                onRequestPermission={store.requestPushPermission}
                onMarkRead={(id) => void store.markNotificationRead(id)}
                onMarkAllRead={() => void store.markAllNotificationsRead()}
                onSendTestPush={() =>
                  store.pushLocalNotification({
                    grievanceId: store.grievances[0]?.id || '',
                    trackingId: store.grievances[0]?.trackingId || '',
                    title: 'Dispatch push alert verified',
                    message: 'Real-time WebSocket and notification center alerts are active.',
                    severity: 'info',
                  })
                }
                onOpenTicket={handleTrackByCode}
              />
            ) : (
              <AdminAnalyticsView
                grievances={store.grievances}
                weights={store.weights}
                isAdmin={store.isAdmin}
                usingCloud={store.usingCloud}
                onUpdateWeights={(next) => void store.updateWeights(next)}
                onAdminUpdate={(id, patch) => void store.adminUpdateGrievance(id, patch)}
                onSelectGrievance={(g) => setSelectedGrievanceId(g.id)}
              />
            )}
          </main>

          <footer className="px-4 sm:px-6 lg:px-8 py-4 border-t border-slate-200 bg-white/70 text-xs text-slate-500 flex flex-wrap items-center justify-between gap-2">
            <span>CivicPulse Municipal Services Portal</span>
            <span>Maps powered by Google Maps Platform</span>
          </footer>
        </div>
      </div>

      {/* Live Push Toast */}
      {store.activeToast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 right-5 z-50 w-[340px] max-w-[calc(100vw-2rem)] bg-white border border-slate-200 rounded-xl shadow-xl p-4 flex items-start gap-3"
        >
          <Bell
            className={`w-5 h-5 mt-0.5 shrink-0 ${
              store.activeToast.severity === 'critical'
                ? 'text-[#E11D48]'
                : store.activeToast.severity === 'success'
                  ? 'text-[#059669]'
                  : store.activeToast.severity === 'warning'
                    ? 'text-[#D97706]'
                    : 'text-[#2563EB]'
            }`}
          />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-bold text-slate-900">{store.activeToast.title}</p>
            <p className="mt-0.5 text-xs text-slate-600 leading-relaxed">
              {store.activeToast.message}
            </p>
            {store.activeToast.trackingId && (
              <button
                type="button"
                onClick={() => {
                  handleTrackByCode(store.activeToast!.trackingId);
                  store.dismissToast();
                }}
                className="mt-2 text-xs font-semibold text-[#2563EB] hover:underline cursor-pointer"
              >
                Track {store.activeToast.trackingId}
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={store.dismissToast}
            aria-label="Dismiss notification"
            className="text-slate-400 hover:text-slate-700"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Detail Slide-over Drawer */}
      <GrievanceDetailDrawer
        grievance={selectedGrievance}
        onClose={() => setSelectedGrievanceId(null)}
        onUpvote={(id) => void store.upvoteGrievance(id)}
        onAdminUpdate={(id, patch) => void store.adminUpdateGrievance(id, patch)}
        weights={store.weights}
        canManage={canManage}
      />
    </div>
  );
}

export default function App() {
  const mapsApiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined;

  return (
    <ErrorBoundary>
      {mapsApiKey ? (
        <APIProvider apiKey={mapsApiKey} language="en" region="IN">
          <CivicPortalShell />
        </APIProvider>
      ) : (
        <CivicPortalShell />
      )}
    </ErrorBoundary>
  );
}
