import { useCallback, useEffect, useRef, useState } from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
  testConnection,
} from '../lib/firebase';
import {
  ADMIN_EMAIL,
  type Grievance,
  type GrievanceCategory,
  type GrievanceSeverity,
  type GrievanceStatus,
  type NotificationItem,
  type PrioritizationWeights,
} from '../types/grievance';
import {
  calculatePriorityScore,
  DEFAULT_WEIGHTS,
  generateTrackingId,
  getDefaultSlaHours,
  routeDepartment,
} from '../utils/grievanceLogic';

const STORAGE_GRIEVANCES = 'civicpulse_grievances_v3';
const STORAGE_NOTIFICATIONS = 'civicpulse_notifications_v2';
const STORAGE_WEIGHTS = 'civicpulse_weights_v1';

function toIso(val: unknown): string {
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (typeof val === 'string') return val;
  return new Date().toISOString();
}

function loadLocal<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export interface CreateGrievancePayload {
  title: string;
  description: string;
  category: GrievanceCategory;
  severity: GrievanceSeverity;
  ward: string;
  address: string;
  lat: number;
  lng: number;
  department?: string;
  slaHours?: number;
  flaggedSuspicious?: boolean;
  suspiciousReason?: string;
  aiSummary?: string;
  photoUrl?: string;
}

export function useCivicStore() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authError, setAuthError] = useState('');
  const [cloudLoading, setCloudLoading] = useState(false);
  const [grievances, setGrievances] = useState<Grievance[]>(() =>
    loadLocal<Grievance[]>(STORAGE_GRIEVANCES, []),
  );
  const [notifications, setNotifications] = useState<NotificationItem[]>(() =>
    loadLocal<NotificationItem[]>(STORAGE_NOTIFICATIONS, []),
  );
  const [weights, setWeights] = useState<PrioritizationWeights>(() =>
    loadLocal<PrioritizationWeights>(STORAGE_WEIGHTS, DEFAULT_WEIGHTS),
  );
  const [activeToast, setActiveToast] = useState<NotificationItem | null>(null);
  const [browserPushPermission, setBrowserPushPermission] = useState<NotificationPermission>(
    typeof window !== 'undefined' && 'Notification' in window
      ? Notification.permission
      : 'default',
  );
  const wsRef = useRef<WebSocket | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const isAdmin = Boolean(
    user?.emailVerified && user?.email?.toLowerCase() === ADMIN_EMAIL,
  );
  const usingCloud = Boolean(authReady && user);

  const showToast = useCallback(
    (item: NotificationItem, triggerBrowserPush = false) => {
      setActiveToast(item);
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = window.setTimeout(() => setActiveToast(null), 5000);

      if (
        triggerBrowserPush &&
        typeof window !== 'undefined' &&
        'Notification' in window &&
        Notification.permission === 'granted'
      ) {
        try {
          new Notification(item.title, {
            body: item.message,
            tag: item.trackingId || item.id,
          });
        } catch {
          // Ignore browser push errors in restricted sandboxes
        }
      }
    },
    [],
  );

  // Startup Firebase connectivity check
  useEffect(() => {
    void testConnection();
  }, []);

  // Auth state listener + private profile creation
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (nextUser && nextUser.emailVerified && nextUser.email) {
        const userRef = doc(db, 'users', nextUser.uid);
        try {
          const snap = await getDoc(userRef);
          if (!snap.exists()) {
            await setDoc(userRef, {
              uid: nextUser.uid,
              email: nextUser.email,
              displayName: (nextUser.displayName || 'Citizen User').slice(0, 80),
              role: 'citizen',
              notificationsEnabled: true,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
        } catch (err) {
          console.error('User profile sync skipped:', err);
        }
      }
    });
    return unsubscribe;
  }, []);

  // Persist local preview state only when signed out
  useEffect(() => {
    if (!usingCloud) {
      try {
        window.localStorage.setItem(STORAGE_GRIEVANCES, JSON.stringify(grievances));
      } catch {
        // Ignore storage quota errors
      }
    }
  }, [grievances, usingCloud]);

  useEffect(() => {
    if (!usingCloud) {
      try {
        window.localStorage.setItem(STORAGE_NOTIFICATIONS, JSON.stringify(notifications));
      } catch {
        // Ignore storage quota errors
      }
    }
  }, [notifications, usingCloud]);

  useEffect(() => {
    if (!usingCloud) {
      try {
        window.localStorage.setItem(STORAGE_WEIGHTS, JSON.stringify(weights));
      } catch {
        // Ignore storage quota errors
      }
    }
  }, [weights, usingCloud]);

  // Firestore real-time sync when authenticated
  const uid = user?.uid ?? null;
  useEffect(() => {
    if (!authReady || !uid) {
      // Restore local state cleanly on sign out
      setGrievances(loadLocal<Grievance[]>(STORAGE_GRIEVANCES, []));
      setNotifications(loadLocal<NotificationItem[]>(STORAGE_NOTIFICATIONS, []));
      setWeights(loadLocal<PrioritizationWeights>(STORAGE_WEIGHTS, DEFAULT_WEIGHTS));
      return;
    }

    setCloudLoading(true);
    const grievancesPath = 'grievances';
    const grievancesQuery = query(
      collection(db, grievancesPath),
      where('visibility', '==', 'public'),
      orderBy('createdAt', 'desc'),
      limit(50),
    );

    const unsubGrievances = onSnapshot(
      grievancesQuery,
      (snapshot) => {
        const docs: Grievance[] = snapshot.docs.map((d) => {
          const data = d.data();
          const createdAt = toIso(data.createdAt);
          const updatedAt = toIso(data.updatedAt);
          return {
            id: d.id,
            trackingId: String(data.trackingId ?? ''),
            title: String(data.title ?? ''),
            description: String(data.description ?? ''),
            category: data.category as GrievanceCategory,
            severity: data.severity as GrievanceSeverity,
            status: data.status as GrievanceStatus,
            ward: String(data.ward ?? ''),
            address: String(data.address ?? ''),
            lat: Number(data.lat ?? 0),
            lng: Number(data.lng ?? 0),
            department: String(data.department ?? ''),
            slaHours: Number(data.slaHours ?? 72),
            priorityScore: Number(data.priorityScore ?? 50),
            upvoteCount: Number(data.upvoteCount ?? 0),
            reporterUid: String(data.reporterUid ?? ''),
            reporterName: String(data.reporterName ?? 'Citizen'),
            flaggedSuspicious: Boolean(data.flaggedSuspicious),
            suspiciousReason: String(data.suspiciousReason ?? ''),
            aiSummary: String(data.aiSummary ?? ''),
            photoUrl: typeof data.photoUrl === 'string' && data.photoUrl ? data.photoUrl : undefined,
            visibility: 'public',
            createdAt,
            updatedAt,
            timeline: [
              {
                id: `${d.id}-init`,
                grievanceId: d.id,
                status: data.status as GrievanceStatus,
                note: `Current status: ${String(data.status ?? 'Submitted')}.`,
                actorName: String(data.department ?? 'CivicPulse Desk'),
                actorUid: String(data.reporterUid ?? 'system'),
                createdAt: updatedAt,
              },
            ],
          };
        });
        setGrievances(docs);
        setCloudLoading(false);
      },
      (error) => {
        setCloudLoading(false);
        handleFirestoreError(error, OperationType.LIST, grievancesPath);
      },
    );

    const notifPath = 'notifications';
    const notifQuery = query(
      collection(db, notifPath),
      where('recipientUid', '==', uid),
      orderBy('createdAt', 'desc'),
      limit(40),
    );

    const unsubNotifs = onSnapshot(
      notifQuery,
      (snapshot) => {
        const list: NotificationItem[] = snapshot.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            recipientUid: String(data.recipientUid ?? uid),
            grievanceId: String(data.grievanceId ?? ''),
            trackingId: String(data.trackingId ?? ''),
            title: String(data.title ?? ''),
            message: String(data.message ?? ''),
            severity: (data.severity ?? 'info') as NotificationItem['severity'],
            read: Boolean(data.read),
            createdAt: toIso(data.createdAt),
          };
        });
        setNotifications(list);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, notifPath);
      },
    );

    // Load prioritization weights once
    getDoc(doc(db, 'settings', 'prioritization'))
      .then((snap) => {
        if (snap.exists()) {
          const data = snap.data();
          setWeights({
            severityWeight: Number(data.severityWeight ?? 45),
            upvoteWeight: Number(data.upvoteWeight ?? 20),
            ageWeight: Number(data.ageWeight ?? 20),
            riskWeight: Number(data.riskWeight ?? 15),
          });
        }
      })
      .catch(() => {
        // Default weights remain active
      });

    return () => {
      unsubGrievances();
      unsubNotifs();
    };
  }, [authReady, uid]);

  // Real-time WebSocket connection for cross-tab push notifications
  useEffect(() => {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}/ws`;
    let socket: WebSocket | null = null;
    let reconnectTimer: number | null = null;
    let closed = false;

    const connect = () => {
      if (closed) return;
      try {
        socket = new WebSocket(wsUrl);
        wsRef.current = socket;

        socket.onmessage = (event) => {
          try {
            const payload = JSON.parse(String(event.data));
            if (payload?.type === 'notification:push' && payload.event) {
              const pushed: NotificationItem = {
                id: String(payload.event.id || `ws-${Date.now()}`),
                recipientUid: uid || 'local-citizen',
                grievanceId: String(payload.event.grievanceId || ''),
                trackingId: String(payload.event.trackingId || ''),
                title: String(payload.event.title || 'Live municipal update'),
                message: String(payload.event.message || ''),
                severity: (payload.event.severity || 'info') as NotificationItem['severity'],
                read: false,
                createdAt: String(payload.event.createdAt || new Date().toISOString()),
              };
              setNotifications((prev) =>
                prev.some((n) => n.id === pushed.id) ? prev : [pushed, ...prev].slice(0, 50),
              );
              showToast(pushed, true);
            }
          } catch {
            // Ignore malformed socket frames
          }
        };

        socket.onclose = () => {
          if (!closed) {
            reconnectTimer = window.setTimeout(connect, 4000);
          }
        };
      } catch {
        // Graceful fallback if WebSocket blocked
      }
    };

    connect();
    return () => {
      closed = true;
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      socket?.close();
    };
  }, [showToast, uid]);

  const broadcastPush = useCallback(
    async (
      notif: Omit<NotificationItem, 'id' | 'recipientUid' | 'read' | 'createdAt'> & { id?: string },
    ) => {
      try {
        await fetch('/api/notifications/broadcast', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(notif),
        });
      } catch {
        // Local toast already handles feedback if offline
      }
    },
    [],
  );

  const pushLocalNotification = useCallback(
    (item: Omit<NotificationItem, 'id' | 'recipientUid' | 'read' | 'createdAt'>) => {
      const notif: NotificationItem = {
        id: `n-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        recipientUid: uid || 'local-citizen',
        ...item,
        read: false,
        createdAt: new Date().toISOString(),
      };
      setNotifications((prev) => [notif, ...prev].slice(0, 50));
      showToast(notif, true);
      void broadcastPush({ ...item, id: notif.id });
      return notif;
    },
    [broadcastPush, showToast, uid],
  );

  const handleSignIn = useCallback(async () => {
    setAuthError('');
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Sign-in cancelled.');
    }
  }, []);

  const handleSignOut = useCallback(async () => {
    await signOut(auth);
  }, []);

  const requestPushPermission = useCallback(async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      return 'denied' as NotificationPermission;
    }
    const perm = await Notification.requestPermission();
    setBrowserPushPermission(perm);
    return perm;
  }, []);

  const createGrievance = useCallback(
    async (payload: CreateGrievancePayload): Promise<Grievance> => {
      const id = `cp-${Date.now()}`;
      const trackingId = generateTrackingId();
      const nowIso = new Date().toISOString();
      const department = payload.department || routeDepartment(payload.category);
      const slaHours = payload.slaHours || getDefaultSlaHours(payload.severity);
      const safePhoto =
        payload.photoUrl && payload.photoUrl.startsWith('/src/') && payload.photoUrl.length <= 300
          ? payload.photoUrl
          : undefined;

      const base: Grievance = {
        id,
        trackingId,
        title: payload.title.trim().slice(0, 140),
        description: payload.description.trim().slice(0, 2000),
        category: payload.category,
        severity: payload.severity,
        status: 'Submitted',
        ward: payload.ward,
        address: payload.address.trim().slice(0, 240),
        lat: Number(payload.lat),
        lng: Number(payload.lng),
        department,
        slaHours,
        priorityScore: 50,
        upvoteCount: 0,
        reporterUid: user?.uid || 'local-citizen',
        reporterName: (user?.displayName || 'Local Citizen').slice(0, 80),
        flaggedSuspicious: Boolean(payload.flaggedSuspicious),
        suspiciousReason: (payload.suspiciousReason || '').slice(0, 400),
        aiSummary: (payload.aiSummary || `${payload.severity} ${payload.category} issue queued for dispatch.`).slice(0, 500),
        photoUrl: safePhoto,
        visibility: 'public',
        createdAt: nowIso,
        updatedAt: nowIso,
        timeline: [
          {
            id: `t-${Date.now()}`,
            grievanceId: id,
            status: 'Submitted',
            note: 'Citizen submitted grievance report.',
            actorName: (user?.displayName || 'Local Citizen').slice(0, 80),
            actorUid: user?.uid || 'local-citizen',
            createdAt: nowIso,
          },
        ],
      };
      base.priorityScore = calculatePriorityScore(base, weights);

      if (usingCloud && user) {
        const docRef = doc(db, 'grievances', id);
        const timelineRef = doc(db, 'grievances', id, 'timeline', `t_${Date.now()}`);
        const notifRef = doc(db, 'notifications', `n_${Date.now()}`);
        try {
          const batch = writeBatch(db);
          const record: Record<string, unknown> = {
            trackingId: base.trackingId,
            title: base.title,
            description: base.description,
            category: base.category,
            severity: base.severity,
            status: 'Submitted',
            ward: base.ward,
            address: base.address,
            lat: base.lat,
            lng: base.lng,
            department: base.department,
            slaHours: Math.round(base.slaHours),
            priorityScore: Math.round(base.priorityScore),
            upvoteCount: 0,
            reporterUid: user.uid,
            reporterName: base.reporterName,
            flaggedSuspicious: base.flaggedSuspicious,
            suspiciousReason: base.suspiciousReason,
            aiSummary: base.aiSummary,
            visibility: 'public',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          };
          if (safePhoto) record.photoUrl = safePhoto;

          batch.set(docRef, record);
          batch.set(timelineRef, {
            grievanceId: id,
            status: 'Submitted',
            note: 'Citizen submitted grievance report.',
            actorName: base.reporterName,
            actorUid: user.uid,
            createdAt: serverTimestamp(),
          });
          batch.set(notifRef, {
            recipientUid: user.uid,
            grievanceId: id,
            trackingId: base.trackingId,
            title: `Report received: ${base.trackingId}`,
            message: `${base.title} routed to ${base.department}.`,
            severity: base.severity === 'Critical' ? 'critical' : 'info',
            read: false,
            createdAt: serverTimestamp(),
          });
          await batch.commit();
        } catch (err) {
          handleFirestoreError(err, OperationType.WRITE, `grievances/${id}`);
        }
        void broadcastPush({
          grievanceId: id,
          trackingId: base.trackingId,
          title: `New ${base.severity} report: ${base.trackingId}`,
          message: base.title,
          severity: base.severity === 'Critical' ? 'critical' : 'info',
        });
      } else {
        setGrievances((prev) => [base, ...prev]);
        pushLocalNotification({
          grievanceId: base.id,
          trackingId: base.trackingId,
          title: `Report received: ${base.trackingId}`,
          message: `${base.title} routed to ${base.department}.`,
          severity: base.severity === 'Critical' ? 'critical' : 'info',
        });
      }

      return base;
    },
    [broadcastPush, pushLocalNotification, user, usingCloud, weights],
  );

  const upvoteGrievance = useCallback(
    async (grievanceId: string) => {
      const target = grievances.find((g) => g.id === grievanceId);
      if (!target || target.upvotedByMe || target.status === 'Resolved' || target.status === 'Rejected') {
        return;
      }

      const nextCount = target.upvoteCount + 1;
      const nextScore = calculatePriorityScore({ ...target, upvoteCount: nextCount }, weights);

      if (usingCloud && user) {
        try {
          const batch = writeBatch(db);
          batch.set(doc(db, 'grievances', grievanceId, 'upvotes', user.uid), {
            voterUid: user.uid,
            createdAt: serverTimestamp(),
          });
          batch.update(doc(db, 'grievances', grievanceId), {
            upvoteCount: nextCount,
            priorityScore: nextScore,
            updatedAt: serverTimestamp(),
          });
          await batch.commit();
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, `grievances/${grievanceId}`);
        }
      }

      setGrievances((prev) =>
        prev.map((g) =>
          g.id === grievanceId
            ? {
                ...g,
                upvoteCount: nextCount,
                priorityScore: nextScore,
                upvotedByMe: true,
                updatedAt: new Date().toISOString(),
              }
            : g,
        ),
      );
    },
    [grievances, user, usingCloud, weights],
  );

  const adminUpdateGrievance = useCallback(
    async (
      grievanceId: string,
      patch: {
        status?: GrievanceStatus;
        department?: string;
        flaggedSuspicious?: boolean;
        note?: string;
      },
    ) => {
      const target = grievances.find((g) => g.id === grievanceId);
      if (!target) return;

      const nextStatus = patch.status ?? target.status;
      const nextDept = patch.department ?? target.department;
      const nextFlagged =
        patch.flaggedSuspicious !== undefined
          ? patch.flaggedSuspicious
          : target.flaggedSuspicious;
      const nowIso = new Date().toISOString();
      const nextScore = calculatePriorityScore(
        { ...target, status: nextStatus, flaggedSuspicious: nextFlagged },
        weights,
      );
      const entryNote =
        patch.note?.trim() ||
        `Updated to ${nextStatus} (${nextDept}).`;

      if (usingCloud && user && isAdmin) {
        try {
          const batch = writeBatch(db);
          batch.update(doc(db, 'grievances', grievanceId), {
            status: nextStatus,
            department: nextDept,
            flaggedSuspicious: nextFlagged,
            priorityScore: nextScore,
            updatedAt: serverTimestamp(),
          });
          batch.set(doc(db, 'grievances', grievanceId, 'timeline', `t_${Date.now()}`), {
            grievanceId,
            status: nextStatus,
            note: entryNote.slice(0, 400),
            actorName: (user.displayName || 'Municipal Admin').slice(0, 80),
            actorUid: user.uid,
            createdAt: serverTimestamp(),
          });
          batch.set(doc(db, 'notifications', `n_${Date.now()}`), {
            recipientUid: target.reporterUid || user.uid,
            grievanceId,
            trackingId: target.trackingId,
            title: `${target.trackingId} is now ${nextStatus}`,
            message: entryNote.slice(0, 400),
            severity: nextStatus === 'Resolved' ? 'success' : 'warning',
            read: false,
            createdAt: serverTimestamp(),
          });
          await batch.commit();
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, `grievances/${grievanceId}`);
        }
        void broadcastPush({
          grievanceId,
          trackingId: target.trackingId,
          title: `${target.trackingId} is now ${nextStatus}`,
          message: entryNote.slice(0, 400),
          severity: nextStatus === 'Resolved' ? 'success' : 'warning',
        });
      } else {
        setGrievances((prev) =>
          prev.map((g) =>
            g.id === grievanceId
              ? {
                  ...g,
                  status: nextStatus,
                  department: nextDept,
                  flaggedSuspicious: nextFlagged,
                  priorityScore: nextScore,
                  updatedAt: nowIso,
                  timeline: [
                    ...g.timeline,
                    {
                      id: `t-${Date.now()}`,
                      grievanceId,
                      status: nextStatus,
                      note: entryNote,
                      actorName: isAdmin ? 'Municipal Admin' : 'Dispatch Console',
                      actorUid: user?.uid || 'local-admin',
                      createdAt: nowIso,
                    },
                  ],
                }
              : g,
          ),
        );
        pushLocalNotification({
          grievanceId,
          trackingId: target.trackingId,
          title: `${target.trackingId} is now ${nextStatus}`,
          message: entryNote,
          severity: nextStatus === 'Resolved' ? 'success' : 'warning',
        });
      }
    },
    [broadcastPush, grievances, isAdmin, pushLocalNotification, user, usingCloud, weights],
  );

  const updateWeights = useCallback(
    async (next: PrioritizationWeights) => {
      setWeights(next);
      if (usingCloud && user && isAdmin) {
        try {
          await setDoc(doc(db, 'settings', 'prioritization'), {
            ...next,
            updatedBy: user.uid,
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.WRITE, 'settings/prioritization');
        }
      }
    },
    [isAdmin, user, usingCloud],
  );

  const markNotificationRead = useCallback(
    async (id: string) => {
      setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)));
      if (usingCloud && user && !id.startsWith('ws-')) {
        try {
          await updateDoc(doc(db, 'notifications', id), { read: true });
        } catch {
          // Ignore if ephemeral websocket notification
        }
      }
    },
    [user, usingCloud],
  );

  const markAllNotificationsRead = useCallback(async () => {
    const unreadIds = notifications.filter((n) => !n.read).map((n) => n.id);
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
    if (usingCloud && user) {
      try {
        const batch = writeBatch(db);
        unreadIds
          .filter((id) => !id.startsWith('ws-'))
          .slice(0, 30)
          .forEach((id) => {
            batch.update(doc(db, 'notifications', id), { read: true });
          });
        await batch.commit();
      } catch {
        // Ignore non-cloud ids
      }
    }
  }, [notifications, user, usingCloud]);

  return {
    user,
    authReady,
    authError,
    isAdmin,
    usingCloud,
    cloudLoading,
    grievances,
    notifications,
    weights,
    activeToast,
    dismissToast: () => setActiveToast(null),
    browserPushPermission,
    requestPushPermission,
    handleSignIn,
    handleSignOut,
    createGrievance,
    upvoteGrievance,
    adminUpdateGrievance,
    updateWeights,
    markNotificationRead,
    markAllNotificationsRead,
    pushLocalNotification,
  };
}
