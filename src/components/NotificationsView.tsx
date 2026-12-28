import { useState } from 'react';
import { Bell, BellRing, CheckCheck, Send } from 'lucide-react';
import type { NotificationItem } from '../types/grievance';

interface NotificationsViewProps {
  notifications: NotificationItem[];
  browserPushPermission: NotificationPermission;
  onRequestPermission: () => Promise<NotificationPermission>;
  onMarkRead: (id: string) => void;
  onMarkAllRead: () => void;
  onSendTestPush: () => void;
  onOpenTicket: (trackingId: string) => void;
}

const SEVERITY_ACCENT: Record<NotificationItem['severity'], string> = {
  critical: 'text-[#E11D48]',
  warning: 'text-[#D97706]',
  success: 'text-[#059669]',
  info: 'text-[#2563EB]',
};

export function NotificationsView({
  notifications,
  browserPushPermission,
  onRequestPermission,
  onMarkRead,
  onMarkAllRead,
  onSendTestPush,
  onOpenTicket,
}: NotificationsViewProps) {
  const [filter, setFilter] = useState<'all' | 'unread'>('all');
  const [prefCritical, setPrefCritical] = useState(true);
  const [prefStatus, setPrefStatus] = useState(true);
  const [prefResolved, setPrefResolved] = useState(true);

  const visible =
    filter === 'unread' ? notifications.filter((n) => !n.read) : notifications;
  const unreadCount = notifications.filter((n) => !n.read).length;

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
      <div className="xl:col-span-8 bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <h2 className="text-lg font-bold text-slate-900">Alerts & push updates</h2>
            <div className="inline-flex items-center p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => setFilter('all')}
                className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                  filter === 'all' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                }`}
              >
                All ({notifications.length})
              </button>
              <button
                type="button"
                onClick={() => setFilter('unread')}
                className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                  filter === 'unread' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                }`}
              >
                Unread ({unreadCount})
              </button>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onSendTestPush}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
              Send test push
            </button>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={onMarkAllRead}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
              >
                <CheckCheck className="w-3.5 h-3.5" />
                Mark all read
              </button>
            )}
          </div>
        </div>

        {visible.length === 0 ? (
          <div className="p-12 text-center">
            <Bell className="w-8 h-8 text-slate-300 mx-auto mb-3" />
            <p className="text-sm font-semibold text-slate-900">
              {filter === 'unread' ? 'No unread notifications' : 'No notifications yet'}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Live updates from newly submitted reports and dispatch changes appear here automatically.
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-slate-100">
            {visible.map((n) => (
              <li
                key={n.id}
                className={`px-6 py-4 flex items-start justify-between gap-4 transition-colors ${
                  n.read ? 'bg-white' : 'bg-blue-50/40'
                }`}
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    <span className={`font-semibold capitalize ${SEVERITY_ACCENT[n.severity]}`}>
                      {n.severity}
                    </span>
                    {n.trackingId && (
                      <>
                        <span aria-hidden="true">·</span>
                        <button
                          type="button"
                          onClick={() => onOpenTicket(n.trackingId)}
                          className="font-mono text-[#2563EB] hover:underline cursor-pointer"
                        >
                          {n.trackingId}
                        </button>
                      </>
                    )}
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      {new Date(n.createdAt).toLocaleString('en-US', {
                        month: 'short',
                        day: 'numeric',
                        hour: 'numeric',
                        minute: '2-digit',
                      })}
                    </span>
                  </div>
                  <p className="mt-1 text-sm font-semibold text-slate-900">{n.title}</p>
                  <p className="mt-0.5 text-sm text-slate-600">{n.message}</p>
                </div>
                {!n.read && (
                  <button
                    type="button"
                    onClick={() => onMarkRead(n.id)}
                    className="text-xs font-semibold text-[#2563EB] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Mark read
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Browser Push Settings */}
      <aside className="xl:col-span-4 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div>
          <div className="flex items-center gap-2 text-slate-900">
            <BellRing className="w-5 h-5 text-[#7C3AED]" />
            <h3 className="text-base font-bold">Push alert settings</h3>
          </div>
          <p className="mt-1.5 text-xs text-slate-600 leading-relaxed">
            Receive instant browser alerts when a critical hazard is reported or your ticket advances through municipal dispatch.
          </p>
          <div className="mt-4">
            {browserPushPermission === 'granted' ? (
              <p className="text-xs font-semibold text-[#059669]">
                Browser push notifications are enabled.
              </p>
            ) : browserPushPermission === 'denied' ? (
              <p className="text-xs text-rose-700">
                Browser notifications are blocked. Update site permissions in your browser settings to re-enable them.
              </p>
            ) : (
              <button
                type="button"
                onClick={() => void onRequestPermission()}
                className="w-full px-4 py-2.5 rounded-lg bg-[#7C3AED] hover:bg-[#6D28D9] text-white text-sm font-semibold transition-colors cursor-pointer"
              >
                Enable browser notifications
              </button>
            )}
          </div>
        </div>

        <div className="pt-4 border-t border-slate-100 space-y-3">
          <p className="text-xs font-semibold text-slate-700">Subscribed events</p>
          <label className="flex items-center justify-between gap-3 text-sm text-slate-700 cursor-pointer">
            <span>Critical hazard alerts</span>
            <input
              type="checkbox"
              checked={prefCritical}
              onChange={(e) => setPrefCritical(e.target.checked)}
              className="w-4 h-4 accent-[#2563EB]"
            />
          </label>
          <label className="flex items-center justify-between gap-3 text-sm text-slate-700 cursor-pointer">
            <span>Dispatch status updates</span>
            <input
              type="checkbox"
              checked={prefStatus}
              onChange={(e) => setPrefStatus(e.target.checked)}
              className="w-4 h-4 accent-[#2563EB]"
            />
          </label>
          <label className="flex items-center justify-between gap-3 text-sm text-slate-700 cursor-pointer">
            <span>Ticket resolution notices</span>
            <input
              type="checkbox"
              checked={prefResolved}
              onChange={(e) => setPrefResolved(e.target.checked)}
              className="w-4 h-4 accent-[#2563EB]"
            />
          </label>
        </div>
      </aside>
    </div>
  );
}
