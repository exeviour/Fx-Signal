import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Send,
  ArrowRight,
  Radio,
  LayoutGrid,
  User,
  ArrowUpRight,
  ArrowDownRight,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  BellRing,
  X,
} from 'lucide-react';
import type {
  AutoScannerStatus,
  FeedSourceMode,
  IntegrationsStatus,
  ScannerConfig,
  SignalFeedResponse,
  TradingSignal,
} from './types/signal';
import {
  formatMt5Timeframe,
  formatRelativeTime,
  formatSideTitle,
  readJsonSafe,
  resolveSignalTargets,
} from './utils/url';
import { SignalsView } from './components/SignalsView';
import { ProfileModal, type AccountModalTab } from './components/ProfileModal';
import { SignalDetailModal } from './components/SignalDetailModal';
import { PWAInstallButton } from './components/PWAInstallButton';
import { OfflineIndicator } from './components/OfflineIndicator';

const DEFAULT_SCANNER: ScannerConfig = {
  granularity: 300,
  atrMult: 2.0,
  riskReward: 2.2,
  autoSendTelegram: true,
};

type ActiveTab = 'signals' | 'desk';

interface LivePopupAlert {
  id: string;
  title: string;
  body?: string;
  tone: 'profit' | 'sl' | 'open';
  signal: TradingSignal;
}

const TELEGRAM_DISPATCH_STORAGE_KEY = 'sp_telegram_dispatched_v2';
const OPEN_RELAY_COOLDOWN_MS = 30 * 60_000;
const STATUS_RELAY_TTL_MS = 6 * 60 * 60_000;

function loadDispatchedMap(): Map<string, number> {
  const now = Date.now();
  const map = new Map<string, number>();
  try {
    const raw = localStorage.getItem(TELEGRAM_DISPATCH_STORAGE_KEY);
    if (!raw) return map;
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (parsed && typeof parsed === 'object') {
      for (const [key, exp] of Object.entries(parsed)) {
        if (typeof exp === 'number' && exp > now) {
          map.set(key, exp);
        }
      }
    }
  } catch {
    // Ignore parse errors
  }
  return map;
}

function saveDispatchedMap(map: Map<string, number>) {
  try {
    const entries = Array.from(map.entries()).slice(-200);
    localStorage.setItem(TELEGRAM_DISPATCH_STORAGE_KEY, JSON.stringify(Object.fromEntries(entries)));
  } catch {
    // Ignore storage quota errors
  }
}

function buildSignalPopup(signal: TradingSignal): LivePopupAlert {
  const upperStatus = String(signal.status ?? '').toUpperCase();
  const tf = formatMt5Timeframe(signal.timeframe) || 'M5';
  const sideLabel = formatSideTitle(signal.side);
  const targets = resolveSignalTargets(signal);

  const isTp1 = upperStatus.includes('TP 1') || upperStatus.includes('TP1');
  const isTp2 = upperStatus.includes('TP 2') || upperStatus.includes('TP2');
  const isTpHit = isTp1 || isTp2 || upperStatus.includes('TP HIT');
  const isSlHit = upperStatus.includes('SL HIT') || upperStatus === 'SL';
  const isInProfit = upperStatus.includes('IN PROFIT');

  if (isTpHit) {
    const hitLevel = signal.hitLevel || (isTp1 ? 'TP 1' : 'TP 2');
    const hitPrice = signal.hitPrice ?? (isTp1 ? targets.tp1 : targets.tp2);
    return {
      id: `${signal.id}:${upperStatus}`,
      title: `🎯 ${signal.symbol} — ${hitLevel} Hit`,
      body: `${sideLabel} · ${tf} @ ${hitPrice}`,
      tone: 'profit',
      signal,
    };
  }

  if (isSlHit) {
    return {
      id: `${signal.id}:${upperStatus}`,
      title: `❌ ${signal.symbol} — SL Triggered`,
      body: `${sideLabel} · ${tf} @ ${signal.hitPrice ?? signal.sl}`,
      tone: 'sl',
      signal,
    };
  }

  if (isInProfit) {
    return {
      id: `${signal.id}:${upperStatus}`,
      title: `${signal.symbol} in Profits 🔥🔥`,
      tone: 'profit',
      signal,
    };
  }

  const upperSide = String(signal.side ?? '').toUpperCase();
  const sideEmoji = upperSide.includes('SELL') || upperSide.includes('PUT') ? '📈' : '📉';

  return {
    id: `${signal.id}:${upperStatus}`,
    title: `🔔SIGNALPULSE · 🔮${signal.symbol}`,
    body: `🕛${tf} · ${sideEmoji}${sideLabel} · 🧪TP 1: ${targets.tp1} · 🧪TP 2: ${targets.tp2} · 🦠SL: ${signal.sl}`,
    tone: 'open',
    signal,
  };
}

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('signals');
  const [feedMode, setFeedMode] = useState<FeedSourceMode>('deriv');
  const [scanner, setScanner] = useState<ScannerConfig>(DEFAULT_SCANNER);

  const [signals, setSignals] = useState<TradingSignal[]>([]);
  const [loadingSignals, setLoadingSignals] = useState(false);
  const [feedError, setFeedError] = useState<string | null>(null);
  const [lastFetchedAt, setLastFetchedAt] = useState<string | null>(null);
  const [sendingSignalId, setSendingSignalId] = useState<string | null>(null);
  const [broadcastingTelegram, setBroadcastingTelegram] = useState(false);
  const [testingTelegram, setTestingTelegram] = useState(false);

  const [integrations, setIntegrations] = useState<IntegrationsStatus>({
    derivConfigured: false,
    telegramConfigured: false,
  });
  const [autoStatus, setAutoStatus] = useState<AutoScannerStatus | null>(null);

  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const [accountModalTab, setAccountModalTab] = useState<AccountModalTab>('connections');
  const [selectedSignal, setSelectedSignal] = useState<TradingSignal | null>(null);

  const openAccountModal = useCallback((tab: AccountModalTab = 'connections') => {
    setAccountModalTab(tab);
    setIsProfileOpen(true);
  }, []);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [livePopup, setLivePopup] = useState<LivePopupAlert | null>(null);
  const [notificationPermission, setNotificationPermission] = useState<
    NotificationPermission | 'unsupported'
  >(() => (typeof Notification !== 'undefined' ? Notification.permission : 'unsupported'));

  const seenStatusByModeRef = useRef<Record<string, Map<string, string>>>({
    deriv: new Map(),
    sample: new Map(),
  });
  const initializedModeRef = useRef<Record<string, boolean>>({
    deriv: false,
    sample: false,
  });
  const seenPopupKeysRef = useRef<Set<string>>(new Set());

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
  }, []);

  useEffect(() => {
    if (!toastMessage) return;
    const timer = setTimeout(() => setToastMessage(null), 4000);
    return () => clearTimeout(timer);
  }, [toastMessage]);

  useEffect(() => {
    if (!livePopup) return;
    const timer = setTimeout(() => setLivePopup(null), 8500);
    return () => clearTimeout(timer);
  }, [livePopup]);

  const fireBrowserNotification = useCallback((title: string, body?: string, tag?: string) => {
    if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
    const options: NotificationOptions = {
      tag,
      icon: '/pwa-192x192.png',
      ...(body ? { body } : {}),
    };
    try {
      const notif = new Notification(title, options);
      notif.onclick = () => {
        window.focus();
        notif.close();
      };
    } catch {
      if ('serviceWorker' in navigator) {
        void navigator.serviceWorker.ready
          .then((reg) => reg.showNotification(title, options))
          .catch(() => {});
      }
    }
  }, []);

  const handleEnableNotifications = useCallback(async () => {
    if (typeof Notification === 'undefined') {
      setNotificationPermission('unsupported');
      showToast('Browser pop-up alerts are not supported here. In-app pop-ups stay active.');
      return;
    }
    if (Notification.permission === 'granted') {
      setNotificationPermission('granted');
      fireBrowserNotification(
        'SignalPulse Pop-up Alerts Active 🔔',
        'Crash & Boom In Profits 🔥🔥, TP 1, TP 2, and SL alerts will pop automatically.',
        'signalpulse-test',
      );
      showToast('Pop-up alerts are active.');
      return;
    }
    if (Notification.permission === 'denied') {
      setNotificationPermission('denied');
      showToast('Notifications blocked in browser settings. In-app pop-ups remain active.');
      return;
    }
    try {
      const result = await Notification.requestPermission();
      setNotificationPermission(result);
      if (result === 'granted') {
        fireBrowserNotification(
          'SignalPulse Pop-up Alerts Enabled 🔔',
          'Instant alerts enabled for In Profits 🔥🔥, TP 1, TP 2, and SL.',
          'signalpulse-enabled',
        );
        showToast('Pop-up alerts enabled.');
      } else {
        showToast('Browser permission dismissed. In-app pop-ups remain active.');
      }
    } catch {
      showToast('Could not request browser notifications. In-app pop-ups remain active.');
    }
  }, [fireBrowserNotification, showToast]);

  const refreshIntegrationsStatus = useCallback(async (): Promise<{
    integrations: IntegrationsStatus;
    autoStatus: AutoScannerStatus | null;
  }> => {
    let nextIntegrations = integrations;
    let nextAuto: AutoScannerStatus | null = autoStatus;
    try {
      const [statusRes, autoRes] = await Promise.all([
        fetch('/api/integrations/status'),
        fetch('/api/auto-scanner/status'),
      ]);
      if (statusRes.ok) {
        nextIntegrations = (await statusRes.json()) as IntegrationsStatus;
        setIntegrations(nextIntegrations);
      }
      if (autoRes.ok) {
        nextAuto = (await autoRes.json()) as AutoScannerStatus;
        setAutoStatus(nextAuto);
        setScanner((prev) => ({
          ...prev,
          autoSendTelegram: nextAuto!.enabled,
          granularity: nextAuto!.granularity || prev.granularity,
        }));
      }
    } catch {
      // Ignore status check error
    }
    return { integrations: nextIntegrations, autoStatus: nextAuto };
  }, [autoStatus, integrations]);

  useEffect(() => {
    void refreshIntegrationsStatus();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const fetchSignals = useCallback(
    async (options?: { mode?: FeedSourceMode; nextScanner?: ScannerConfig }) => {
      const cfg = options?.nextScanner ?? scanner;
      const targetMode = options?.mode ?? feedMode;

      setLoadingSignals(true);
      setFeedError(null);

      try {
        let endpoint = '/api/sample-feed';
        if (targetMode === 'deriv') {
          const params = new URLSearchParams({
            granularity: String(cfg.granularity),
            atrMult: String(cfg.atrMult),
            rr: String(cfg.riskReward),
          });
          endpoint = `/api/deriv/market-feed?${params.toString()}`;
        }

        const [res, statusSnapshot] = await Promise.all([
          fetch(endpoint),
          refreshIntegrationsStatus(),
        ]);
        const body = await readJsonSafe<Partial<SignalFeedResponse> & { error?: string }>(res);

        if (!res.ok) {
          throw new Error(body.error || `HTTP ${res.status}`);
        }

        const loaded = Array.isArray(body.signals) ? body.signals : [];
        setSignals(loaded);
        setLastFetchedAt(body.fetchedAt || new Date().toISOString());
        setFeedMode(targetMode);

        // Detect live status transitions & In Profits / TP / SL pop-up events
        const prevMap = seenStatusByModeRef.current[targetMode] ?? new Map<string, string>();
        const wasInitialized = Boolean(initializedModeRef.current[targetMode]);
        const nextMap = new Map<string, string>();
        const alertsToPop: LivePopupAlert[] = [];
        const signalsForClientTelegram: TradingSignal[] = [];
        const dispatchedMap = loadDispatchedMap();
        const shouldClientRelayTelegram =
          targetMode === 'deriv' &&
          statusSnapshot.autoStatus?.serverManaged === false &&
          cfg.autoSendTelegram &&
          statusSnapshot.integrations.telegramConfigured;
        const nowMs = Date.now();

        for (const sig of loaded) {
          const upperStatus = String(sig.status ?? '').toUpperCase();
          nextMap.set(sig.id, upperStatus);

          const prevStatus = prevMap.get(sig.id);
          const isMilestone =
            upperStatus.includes('IN PROFIT') ||
            upperStatus.includes('TP') ||
            upperStatus.includes('SL');
          const popupKey = `${targetMode}:${sig.id}:${upperStatus}`;

          if (
            !seenPopupKeysRef.current.has(popupKey) &&
            (wasInitialized ? prevStatus !== upperStatus : isMilestone)
          ) {
            seenPopupKeysRef.current.add(popupKey);
            const alert = buildSignalPopup(sig);
            alertsToPop.push(alert);
            fireBrowserNotification(alert.title, alert.body, popupKey);
          }

          if (shouldClientRelayTelegram) {
            const dispatchKey = `${sig.id}:${upperStatus}`;
            const openGuardKey = `open:${sig.symbol}:${sig.timeframe || ''}:${sig.side}`;
            const alreadySentStatus = (dispatchedMap.get(dispatchKey) ?? 0) > nowMs;
            const recentlySentOpen =
              upperStatus === 'OPEN' && (dispatchedMap.get(openGuardKey) ?? 0) > nowMs;

            if (!alreadySentStatus && !recentlySentOpen && (isMilestone || wasInitialized)) {
              dispatchedMap.set(dispatchKey, nowMs + STATUS_RELAY_TTL_MS);
              if (upperStatus === 'OPEN') {
                dispatchedMap.set(openGuardKey, nowMs + OPEN_RELAY_COOLDOWN_MS);
              }
              signalsForClientTelegram.push(sig);
            }
          }
        }

        seenStatusByModeRef.current[targetMode] = nextMap;
        initializedModeRef.current[targetMode] = true;

        if (alertsToPop.length > 0) {
          const prioritized =
            alertsToPop.find((a) => a.tone === 'profit') ??
            alertsToPop.find((a) => a.tone === 'sl') ??
            alertsToPop[0];
          setLivePopup(prioritized);
        }

        if (signalsForClientTelegram.length > 0) {
          saveDispatchedMap(dispatchedMap);
          for (const sig of signalsForClientTelegram.slice(0, 3)) {
            void fetch('/api/telegram/send', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ ...sig, auto: true }),
            }).catch(() => {});
          }
        }
      } catch (err) {
        setFeedError(err instanceof Error ? err.message : 'Unable to fetch signals.');
      } finally {
        setLoadingSignals(false);
      }
    },
    [feedMode, fireBrowserNotification, refreshIntegrationsStatus, scanner],
  );

  // Initial Deriv live scan on mount
  useEffect(() => {
    void fetchSignals({ mode: 'deriv', nextScanner: scanner });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Auto-refresh live feed every 20s to catch In Profits and TP/SL pops promptly
  useEffect(() => {
    if (feedMode !== 'deriv') return;
    const interval = setInterval(() => {
      void fetchSignals({ mode: 'deriv' });
    }, 20_000);
    return () => clearInterval(interval);
  }, [feedMode, fetchSignals]);

  const handleChangeTimeframe = (granularity: number) => {
    const next = { ...scanner, granularity };
    setScanner(next);
    void fetchSignals({ mode: 'deriv', nextScanner: next });
  };

  const handleToggleAutoSend = async (autoSendTelegram: boolean) => {
    setScanner((prev) => ({ ...prev, autoSendTelegram }));
    try {
      const res = await fetch('/api/auto-scanner/toggle', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled: autoSendTelegram }),
      });
      if (res.ok) {
        void refreshIntegrationsStatus();
      }
    } catch {
      // Ignore toggle error
    }
    showToast(
      autoSendTelegram
        ? 'Automatic server-side Telegram alerts enabled.'
        : 'Automatic server-side Telegram alerts paused.',
    );
  };

  const handleLoadSampleFeed = () => {
    setActiveTab('signals');
    setFeedMode('sample');
    void fetchSignals({ mode: 'sample' });
    showToast('Sample Deriv & MT5 feed loaded.');
  };

  const handleLoadDerivFeed = () => {
    setActiveTab('signals');
    setFeedMode('deriv');
    void fetchSignals({ mode: 'deriv' });
  };

  const handleSendTelegramAlert = async (signal: TradingSignal) => {
    setSendingSignalId(signal.id);
    try {
      const res = await fetch('/api/telegram/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(signal),
      });
      const data = await readJsonSafe<{ ok?: boolean; error?: string }>(res);
      if (!res.ok || !data.ok) {
        throw new Error(data.error || `HTTP ${res.status}`);
      }
      showToast(`Telegram alert sent for ${signal.side} ${signal.symbol}.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to send Telegram message.');
    } finally {
      setSendingSignalId(null);
    }
  };

  const handleBroadcastTelegram = async (targetSignals: TradingSignal[]) => {
    if (targetSignals.length === 0) {
      showToast('No signals available to send.');
      return;
    }
    setBroadcastingTelegram(true);
    try {
      const res = await fetch('/api/telegram/broadcast', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ signals: targetSignals }),
      });
      const data = await readJsonSafe<{ ok?: boolean; sentCount?: number; error?: string }>(res);
      if (!res.ok || !data.ok) {
        throw new Error(data.error || `HTTP ${res.status}`);
      }
      showToast(`Dispatched ${data.sentCount ?? targetSignals.length} signals to Telegram.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to broadcast to Telegram.');
    } finally {
      setBroadcastingTelegram(false);
    }
  };

  const handleTestTelegramAlert = async () => {
    setTestingTelegram(true);
    try {
      const res = await fetch('/api/telegram/test', { method: 'POST' });
      const data = await readJsonSafe<{ ok?: boolean; error?: string }>(res);
      if (!res.ok || !data.ok) {
        throw new Error(data.error || `HTTP ${res.status}`);
      }
      showToast('Test Telegram message delivered.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to send test Telegram alert.');
    } finally {
      setTestingTelegram(false);
    }
  };

  const deskSummary = useMemo(() => {
    const buyCount = signals.filter((s) => {
      const u = String(s.side ?? '').toUpperCase();
      return u.includes('BUY') || u.includes('CALL');
    }).length;
    const sellCount = signals.filter((s) => {
      const u = String(s.side ?? '').toUpperCase();
      return u.includes('SELL') || u.includes('PUT');
    }).length;
    const openCount = signals.filter((s) => {
      const u = String(s.status ?? '').toUpperCase();
      return u.includes('OPEN') || u.includes('IN PROFIT');
    }).length;
    return { buyCount, sellCount, openCount, total: signals.length };
  }, [signals]);

  const activeTimeframeLabel = useMemo(() => {
    const map: Record<number, string> = {
      60: 'M1',
      300: 'M5',
      900: 'M15',
      1800: 'M30',
      3600: 'H1',
      14400: 'H4',
    };
    return map[scanner.granularity] || `${scanner.granularity}s`;
  }, [scanner.granularity]);

  return (
    <div className="min-h-screen bg-[#F3F5F8] text-slate-900 flex flex-col pb-20 md:pb-0">
      {/* Top Bar Contract: 3 zones separated by gap-8 */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => setActiveTab('signals')}
            className="flex items-center gap-2.5 text-lg font-display font-bold tracking-tight text-[#0F3560] whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F3560] rounded-lg"
          >
            <svg viewBox="0 0 32 32" className="w-7 h-7 shrink-0" aria-hidden="true">
              <rect width="32" height="32" rx="8" fill="#0F3560" />
              <path
                d="M7 20L12.5 14L16.5 17.5L24.5 9.5"
                fill="none"
                stroke="#FFFFFF"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <path
                d="M20.5 9.5H24.5V13.5"
                fill="none"
                stroke="#4ADE80"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            <span>SignalPulse</span>
          </button>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600">
            <button
              type="button"
              onClick={() => setActiveTab('signals')}
              className={`py-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer border-b-2 ${
                activeTab === 'signals'
                  ? 'text-[#0F3560] font-semibold border-[#0F3560]'
                  : 'border-transparent hover:text-slate-900'
              }`}
            >
              Live Signals
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('desk')}
              className={`py-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer border-b-2 ${
                activeTab === 'desk'
                  ? 'text-[#0F3560] font-semibold border-[#0F3560]'
                  : 'border-transparent hover:text-slate-900'
              }`}
            >
              Command Desk
            </button>
            <button
              type="button"
              onClick={() => openAccountModal('connections')}
              className="py-1.5 border-b-2 border-transparent hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Account
            </button>
          </nav>

          <div className="flex items-center gap-2.5 shrink-0">
            <PWAInstallButton variant="header" />
            <button
              type="button"
              disabled={broadcastingTelegram || signals.length === 0}
              onClick={() => void handleBroadcastTelegram(signals)}
              className="min-h-[40px] px-3.5 sm:px-4 py-2 rounded-xl bg-[#198754] text-white text-xs sm:text-sm font-semibold hover:bg-[#157347] disabled:opacity-50 transition-colors inline-flex items-center gap-1.5 sm:gap-2 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Send className="w-4 h-4" />
              <span className="hidden sm:inline">
                {broadcastingTelegram ? 'Sending...' : 'Push to Telegram'}
              </span>
              <span className="sm:hidden">{broadcastingTelegram ? 'Sending' : 'Push'}</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Workspace */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
        {(!integrations.telegramConfigured || !integrations.derivConfigured) && (
          <div className="bg-amber-50 border border-amber-200 rounded-2xl px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <p className="text-xs sm:text-sm text-amber-950 leading-relaxed">
              Add <code className="font-mono font-semibold">TELEGRAM_BOT_TOKEN</code>,{' '}
              <code className="font-mono font-semibold">TELEGRAM_CHAT_ID</code>,{' '}
              <code className="font-mono font-semibold">DERIV_API_TOKEN</code>, and{' '}
              <code className="font-mono font-semibold">DERIV_APP_ID</code> in{' '}
              <strong>AI Studio → Settings → Secrets</strong> (or{' '}
              <strong>Vercel → Environment Variables</strong>, then redeploy).
            </p>
            <button
              type="button"
              onClick={() => openAccountModal('connections')}
              className="min-h-[40px] px-4 py-2 rounded-xl bg-amber-900 text-white text-xs font-semibold hover:bg-amber-950 transition-colors whitespace-nowrap shrink-0 cursor-pointer self-start sm:self-auto"
            >
              Connection Guide
            </button>
          </div>
        )}

        {activeTab === 'desk' ? (
          <div className="space-y-6">
            {/* Executive Desk Header */}
            <section className="bg-[#0F3560] text-white rounded-2xl p-6 sm:p-8 space-y-6">
              <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
                <div className="space-y-2.5 max-w-2xl">
                  <div className="flex items-center flex-wrap gap-2 text-xs text-[#BFD4EC]">
                    <span>{feedMode === 'deriv' ? 'Deriv Live Feed' : 'Sample MT5 Feed'}</span>
                    <span aria-hidden="true">·</span>
                    <span>Timeframe {activeTimeframeLabel}</span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {lastFetchedAt ? `Synced ${formatRelativeTime(lastFetchedAt)}` : 'Syncing market candles...'}
                    </span>
                  </div>
                  <h1 className="text-2xl sm:text-3xl font-display font-bold tracking-tight text-white text-balance">
                    Deriv &amp; Telegram Command Desk
                  </h1>
                  <p className="text-sm sm:text-base text-[#BFD4EC] leading-relaxed max-w-xl">
                    Monitor closed-candle EMA and RSI setups, track TP 1, TP 2, and SL executions, and relay clean trade tickets directly to your Telegram channels.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-3 shrink-0">
                  <PWAInstallButton variant="hero" />
                  <button
                    type="button"
                    disabled={broadcastingTelegram || signals.length === 0}
                    onClick={() => void handleBroadcastTelegram(signals)}
                    className="min-h-[46px] px-5 py-2.5 rounded-xl bg-[#198754] text-white text-sm font-semibold hover:bg-[#157347] disabled:opacity-50 transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Send className="w-4 h-4" />
                    Push Active Signals
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('signals')}
                    className="min-h-[46px] px-5 py-2.5 rounded-xl bg-white/12 text-white text-sm font-semibold hover:bg-white/20 transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Open Signal Stream
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* 4-Column Quantitative Ledger Strip */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-5 pt-6 border-t border-white/15">
                <div>
                  <p className="text-xs font-medium text-[#BFD4EC]">Active Setups</p>
                  <p className="text-2xl font-bold font-mono tabular-nums text-white mt-1">
                    {deskSummary.openCount}
                    <span className="text-sm font-normal text-[#BFD4EC]"> / {deskSummary.total}</span>
                  </p>
                </div>
                <div>
                  <p className="text-xs font-medium text-[#BFD4EC]">Buy / Sell Split</p>
                  <p className="text-2xl font-bold font-mono tabular-nums mt-1">
                    <span className="text-[#4ADE80]">{deskSummary.buyCount}</span>
                    <span className="text-white/40 mx-1.5">/</span>
                    <span className="text-[#FCA5A5]">{deskSummary.sellCount}</span>
                  </p>
                </div>
                <div>
                  <p className="text-xs font-medium text-[#BFD4EC]">Alerts Dispatched</p>
                  <p className="text-2xl font-bold font-mono tabular-nums text-white mt-1">
                    {autoStatus?.alertsSentCount ?? 0}
                  </p>
                </div>
                <div>
                  <p className="text-xs font-medium text-[#BFD4EC]">Target Outcomes</p>
                  <p className="text-2xl font-bold font-mono tabular-nums mt-1">
                    <span className="text-[#4ADE80]">{autoStatus?.tpHitsCount ?? 0} TP</span>
                    <span className="text-white/40 mx-1.5">·</span>
                    <span className="text-[#FCA5A5]">{autoStatus?.slHitsCount ?? 0} SL</span>
                  </p>
                </div>
              </div>
            </section>

            {/* 2-Column Asymmetric Desk Grid */}
            <div className="grid grid-cols-1 lg:grid-cols-[1.5fr_1fr] gap-6 items-start">
              {/* Left: High-Density Signal Matrix Table */}
              <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
                <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
                  <div>
                    <h2 className="text-base font-display font-semibold text-slate-900">
                      Live Market Matrix
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Tap any row to preview its exact Telegram alert or copy levels
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void fetchSignals()}
                    disabled={loadingSignals}
                    className="min-h-[38px] px-3.5 py-1.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-800 hover:bg-slate-100 disabled:opacity-50 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${loadingSignals ? 'animate-spin' : ''}`} />
                    {loadingSignals ? 'Scanning...' : 'Refresh'}
                  </button>
                </div>

                {signals.length === 0 ? (
                  <div className="p-8 text-center space-y-3">
                    <p className="text-sm font-medium text-slate-900">
                      No live setups available in the current scan.
                    </p>
                    <p className="text-xs text-slate-500">
                      Run a fresh scan or load the sample MT5 &amp; Deriv feed to inspect signal tickets.
                    </p>
                    <div className="flex items-center justify-center gap-2.5 pt-2">
                      <button
                        type="button"
                        onClick={handleLoadDerivFeed}
                        className="min-h-[40px] px-4 py-2 rounded-xl bg-[#0F3560] text-white text-xs font-semibold hover:bg-[#0B2849] transition-colors cursor-pointer"
                      >
                        Scan Deriv Live
                      </button>
                      <button
                        type="button"
                        onClick={handleLoadSampleFeed}
                        className="min-h-[40px] px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
                      >
                        Load Sample Feed
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-slate-200 text-[11px] font-semibold text-slate-500 bg-slate-50/70">
                          <th className="py-3 px-5">Instrument</th>
                          <th className="py-3 px-3">Side</th>
                          <th className="py-3 px-3 text-right">TP 1</th>
                          <th className="py-3 px-3 text-right">TP 2</th>
                          <th className="py-3 px-3 text-right">SL</th>
                          <th className="py-3 px-5 text-right">Relay</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 text-sm">
                        {signals.slice(0, 8).map((s) => {
                          const upperSide = String(s.side ?? '').toUpperCase();
                          const isBuy = upperSide.includes('BUY') || upperSide.includes('CALL');
                          const targets = resolveSignalTargets(s);
                          const tf = formatMt5Timeframe(s.timeframe);
                          const isSending = sendingSignalId === s.id;
                          return (
                            <tr
                              key={s.id}
                              onClick={() => setSelectedSignal(s)}
                              className="hover:bg-slate-50 transition-colors cursor-pointer"
                            >
                              <td className="py-3 px-5">
                                <div className="font-semibold text-slate-900">{s.symbol}</div>
                                <div className="text-xs text-slate-500">
                                  {tf || 'M5'} · {s.status}
                                </div>
                              </td>
                              <td className="py-3 px-3">
                                <span
                                  className={`inline-flex items-center gap-1 text-xs font-semibold ${
                                    isBuy ? 'text-[#198754]' : 'text-red-600'
                                  }`}
                                >
                                  {isBuy ? (
                                    <ArrowUpRight className="w-3.5 h-3.5" />
                                  ) : (
                                    <ArrowDownRight className="w-3.5 h-3.5" />
                                  )}
                                  {s.side}
                                </span>
                              </td>
                              <td className="py-3 px-3 text-right font-mono tabular-nums text-xs font-medium text-[#198754]">
                                {targets.tp1}
                              </td>
                              <td className="py-3 px-3 text-right font-mono tabular-nums text-xs font-medium text-[#198754]">
                                {targets.tp2}
                              </td>
                              <td className="py-3 px-3 text-right font-mono tabular-nums text-xs font-medium text-red-600">
                                {s.sl}
                              </td>
                              <td className="py-3 px-5 text-right">
                                <button
                                  type="button"
                                  disabled={isSending}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    void handleSendTelegramAlert(s);
                                  }}
                                  className="min-h-[34px] px-3 py-1 rounded-lg bg-[#0D6EFD]/10 text-[#0D6EFD] hover:bg-[#0D6EFD]/20 text-xs font-semibold disabled:opacity-50 transition-colors whitespace-nowrap cursor-pointer"
                                >
                                  {isSending ? 'Sending' : 'Send'}
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>

              {/* Right: Delivery Pipeline & Integrations */}
              <section className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
                <div>
                  <h2 className="text-base font-display font-semibold text-slate-900">
                    Delivery Pipeline
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Server-side relay status and quick verification controls
                  </p>
                </div>

                <div className="divide-y divide-slate-200 border-y border-slate-200 text-sm">
                  <div className="py-3 flex items-center justify-between gap-3">
                    <span className="text-slate-600">Deriv Live Feed</span>
                    {integrations.derivConfigured ? (
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#198754]">
                        <CheckCircle2 className="w-4 h-4" />
                        Connected
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700">
                        <AlertCircle className="w-4 h-4" />
                        Pending Secrets
                      </span>
                    )}
                  </div>

                  <div className="py-3 flex items-center justify-between gap-3">
                    <span className="text-slate-600">Telegram Bot Relay</span>
                    {integrations.telegramConfigured ? (
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#198754]">
                        <CheckCircle2 className="w-4 h-4" />
                        Ready
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700">
                        <AlertCircle className="w-4 h-4" />
                        Pending Secrets
                      </span>
                    )}
                  </div>

                  <div className="py-3 flex items-center justify-between gap-3">
                    <span className="text-slate-600">Background Scanner</span>
                    <span className="font-mono tabular-nums text-xs font-semibold text-slate-900">
                      {scanner.autoSendTelegram ? 'Active · Every 20s' : 'Paused'}
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => void handleTestTelegramAlert()}
                    disabled={testingTelegram}
                    className="min-h-[44px] px-4 py-2 rounded-xl bg-[#0D6EFD] text-white hover:bg-[#0B5ED7] text-xs font-semibold disabled:opacity-50 transition-colors cursor-pointer"
                  >
                    {testingTelegram ? 'Sending Test...' : 'Test Telegram Bot'}
                  </button>
                  <button
                    type="button"
                    onClick={() => openAccountModal('connections')}
                    className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 transition-colors cursor-pointer"
                  >
                    Verify Deriv Account
                  </button>
                  <button
                    type="button"
                    onClick={() => openAccountModal('contact')}
                    className="min-h-[44px] px-4 py-2 rounded-xl bg-[#0F3560] text-white hover:bg-[#0B2849] text-xs font-semibold transition-colors cursor-pointer"
                  >
                    Get in Touch
                  </button>
                  <button
                    type="button"
                    onClick={handleLoadSampleFeed}
                    className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:text-slate-900 hover:bg-slate-50 transition-colors cursor-pointer sm:col-span-2"
                  >
                    Preview Sample Feed
                  </button>
                </div>
              </section>
            </div>
          </div>
        ) : (
          <SignalsView
            signals={signals}
            loading={loadingSignals}
            error={feedError}
            feedMode={feedMode}
            scanner={scanner}
            autoStatus={autoStatus}
            lastFetchedAt={lastFetchedAt}
            sendingSignalId={sendingSignalId}
            broadcastingTelegram={broadcastingTelegram}
            testingTelegram={testingTelegram}
            onRefresh={() => void fetchSignals()}
            onChangeTimeframe={handleChangeTimeframe}
            onToggleAutoSend={handleToggleAutoSend}
            onLoadDerivFeed={handleLoadDerivFeed}
            onLoadSampleFeed={handleLoadSampleFeed}
            onSelectSignal={(sig) => setSelectedSignal(sig)}
            onSendTelegram={(sig) => void handleSendTelegramAlert(sig)}
            onBroadcastTelegram={(list) => void handleBroadcastTelegram(list)}
            onTestTelegram={() => void handleTestTelegramAlert()}
            notificationPermission={notificationPermission}
            onEnableNotifications={() => void handleEnableNotifications()}
          />
        )}
      </main>

      {/* Mobile Bottom Navigation Bar */}
      <nav
        aria-label="Mobile Navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 h-15 bg-white/95 backdrop-blur-md border-t border-slate-200 grid grid-cols-3"
      >
        <button
          type="button"
          onClick={() => setActiveTab('signals')}
          className={`flex flex-col items-center justify-center min-h-[44px] text-[11px] font-medium cursor-pointer ${
            activeTab === 'signals' ? 'text-[#0F3560] font-semibold' : 'text-slate-500'
          }`}
        >
          <Radio className="w-5 h-5 mb-0.5" />
          <span>Signals</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('desk')}
          className={`flex flex-col items-center justify-center min-h-[44px] text-[11px] font-medium cursor-pointer ${
            activeTab === 'desk' ? 'text-[#0F3560] font-semibold' : 'text-slate-500'
          }`}
        >
          <LayoutGrid className="w-5 h-5 mb-0.5" />
          <span>Desk</span>
        </button>

        <button
          type="button"
          onClick={() => openAccountModal('connections')}
          className="flex flex-col items-center justify-center min-h-[44px] text-[11px] font-medium text-slate-500 cursor-pointer"
        >
          <User className="w-5 h-5 mb-0.5" />
          <span>Account</span>
        </button>
      </nav>

      {/* Modals */}
      <ProfileModal
        isOpen={isProfileOpen}
        initialTab={accountModalTab}
        feedMode={feedMode}
        integrations={integrations}
        testingTelegram={testingTelegram}
        onClose={() => setIsProfileOpen(false)}
        onLoadDerivFeed={handleLoadDerivFeed}
        onTestTelegram={() => void handleTestTelegramAlert()}
        onRefreshStatus={async () => {
          await refreshIntegrationsStatus();
        }}
      />

      <SignalDetailModal
        signal={selectedSignal}
        sendingTelegram={selectedSignal ? sendingSignalId === selectedSignal.id : false}
        onSendTelegram={(sig) => void handleSendTelegramAlert(sig)}
        onClose={() => setSelectedSignal(null)}
      />

      <OfflineIndicator />

      {/* Live Signal Pop-up Notification Banner */}
      {livePopup && (
        <div
          role="alert"
          aria-live="assertive"
          className={`fixed top-20 right-4 left-4 sm:left-auto sm:w-96 z-50 rounded-2xl border shadow-xl p-4 flex items-start gap-3 transition-all ${
            livePopup.tone === 'profit'
              ? 'bg-[#0F3560] border-emerald-400/50 text-white'
              : livePopup.tone === 'sl'
              ? 'bg-red-950 border-red-400/50 text-white'
              : 'bg-white border-[#0F3560]/25 text-slate-900'
          }`}
        >
          <div
            className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
              livePopup.tone === 'profit'
                ? 'bg-[#198754] text-white'
                : livePopup.tone === 'sl'
                ? 'bg-red-600 text-white'
                : 'bg-[#0F3560] text-white'
            }`}
          >
            <BellRing className="w-4 h-4" />
          </div>
          <button
            type="button"
            onClick={() => {
              setSelectedSignal(livePopup.signal);
              setLivePopup(null);
            }}
            className="flex-1 text-left min-w-0 cursor-pointer self-center"
          >
            <p className="text-sm font-display font-bold leading-snug">{livePopup.title}</p>
            {livePopup.body && (
              <p
                className={`text-xs font-mono mt-0.5 truncate ${
                  livePopup.tone === 'open' ? 'text-slate-600' : 'text-slate-200'
                }`}
              >
                {livePopup.body}
              </p>
            )}
          </button>
          <button
            type="button"
            onClick={() => setLivePopup(null)}
            aria-label="Dismiss alert pop-up"
            className={`p-1 rounded-lg shrink-0 cursor-pointer ${
              livePopup.tone === 'open'
                ? 'text-slate-400 hover:text-slate-700 hover:bg-slate-100'
                : 'text-white/70 hover:text-white hover:bg-white/10'
            }`}
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Toast Notification */}
      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-18 md:bottom-6 right-4 left-4 sm:left-auto sm:max-w-sm z-50 bg-slate-900 text-white text-sm font-medium px-4 py-3 rounded-xl shadow-lg flex items-center justify-between gap-3"
        >
          <span>{toastMessage}</span>
          <button
            type="button"
            onClick={() => setToastMessage(null)}
            className="text-xs font-semibold text-slate-300 hover:text-white shrink-0 cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}
    </div>
  );
}
