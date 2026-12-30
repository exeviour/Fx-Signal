import { useCallback, useEffect, useMemo, useState } from 'react';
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
  readJsonSafe,
  resolveSignalTargets,
} from './utils/url';
import { SignalsView } from './components/SignalsView';
import { ProfileModal } from './components/ProfileModal';
import { SignalDetailModal } from './components/SignalDetailModal';
import { PWAInstallButton } from './components/PWAInstallButton';
import { OfflineIndicator } from './components/OfflineIndicator';

const DEFAULT_SCANNER: ScannerConfig = {
  granularity: 300,
  atrMult: 1.5,
  riskReward: 2.2,
  autoSendTelegram: true,
};

type ActiveTab = 'signals' | 'desk';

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
  const [selectedSignal, setSelectedSignal] = useState<TradingSignal | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
  }, []);

  useEffect(() => {
    if (!toastMessage) return;
    const timer = setTimeout(() => setToastMessage(null), 3500);
    return () => clearTimeout(timer);
  }, [toastMessage]);

  const refreshIntegrationsStatus = useCallback(async () => {
    try {
      const [statusRes, autoRes] = await Promise.all([
        fetch('/api/integrations/status'),
        fetch('/api/auto-scanner/status'),
      ]);
      if (statusRes.ok) {
        const data = (await statusRes.json()) as IntegrationsStatus;
        setIntegrations(data);
      }
      if (autoRes.ok) {
        const autoData = (await autoRes.json()) as AutoScannerStatus;
        setAutoStatus(autoData);
        setScanner((prev) => ({
          ...prev,
          autoSendTelegram: autoData.enabled,
          granularity: autoData.granularity || prev.granularity,
        }));
      }
    } catch {
      // Ignore status check error
    }
  }, []);

  useEffect(() => {
    void refreshIntegrationsStatus();
  }, [refreshIntegrationsStatus]);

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

        const res = await fetch(endpoint);
        const body = await readJsonSafe<Partial<SignalFeedResponse> & { error?: string }>(res);

        if (!res.ok) {
          throw new Error(body.error || `HTTP ${res.status}`);
        }

        const loaded = Array.isArray(body.signals) ? body.signals : [];
        setSignals(loaded);
        setLastFetchedAt(body.fetchedAt || new Date().toISOString());
        setFeedMode(targetMode);
        void refreshIntegrationsStatus();
      } catch (err) {
        setFeedError(err instanceof Error ? err.message : 'Unable to fetch signals.');
      } finally {
        setLoadingSignals(false);
      }
    },
    [feedMode, refreshIntegrationsStatus, scanner],
  );

  // Initial Deriv live scan on mount
  useEffect(() => {
    void fetchSignals({ mode: 'deriv', nextScanner: scanner });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Auto-refresh live feed every 30s
  useEffect(() => {
    if (feedMode !== 'deriv') return;
    const interval = setInterval(() => {
      void fetchSignals({ mode: 'deriv' });
    }, 30_000);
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
    const openCount = signals.filter((s) =>
      String(s.status ?? '').toUpperCase().includes('OPEN'),
    ).length;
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
    <div className="min-h-screen bg-[#090B0F] text-[#F4F1EA] flex flex-col pb-20 md:pb-0">
      {/* Top Bar Contract: 3 zones separated by gap-8 */}
      <header className="sticky top-0 z-30 bg-[#090B0F]/92 backdrop-blur-md border-b border-[#1E2533]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => setActiveTab('signals')}
            className="flex items-center gap-2.5 text-lg font-display font-bold tracking-tight text-[#F4F1EA] whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4A853] rounded-lg"
          >
            <svg
              viewBox="0 0 32 32"
              className="w-7 h-7 shrink-0"
              aria-hidden="true"
            >
              <rect
                x="1"
                y="1"
                width="30"
                height="30"
                rx="8"
                fill="#11151D"
                stroke="#D4A853"
                strokeWidth="1.5"
              />
              <path
                d="M7 20L12.5 14L16.5 17.5L24.5 9.5"
                fill="none"
                stroke="#D4A853"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <path
                d="M20.5 9.5H24.5V13.5"
                fill="none"
                stroke="#22C55E"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            <span>SignalPulse</span>
          </button>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-[#9AA4B8]">
            <button
              type="button"
              onClick={() => setActiveTab('signals')}
              className={`py-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer border-b-2 ${
                activeTab === 'signals'
                  ? 'text-[#F4F1EA] font-semibold border-[#D4A853]'
                  : 'border-transparent hover:text-[#F4F1EA]'
              }`}
            >
              Live Signals
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('desk')}
              className={`py-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer border-b-2 ${
                activeTab === 'desk'
                  ? 'text-[#F4F1EA] font-semibold border-[#D4A853]'
                  : 'border-transparent hover:text-[#F4F1EA]'
              }`}
            >
              Command Desk
            </button>
            <button
              type="button"
              onClick={() => setIsProfileOpen(true)}
              className="py-1.5 border-b-2 border-transparent hover:text-[#F4F1EA] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Connections
            </button>
          </nav>

          <div className="flex items-center gap-2.5 shrink-0">
            <PWAInstallButton variant="header" />
            <button
              type="button"
              disabled={broadcastingTelegram || signals.length === 0}
              onClick={() => void handleBroadcastTelegram(signals)}
              className="min-h-[40px] px-3.5 sm:px-4 py-2 rounded-xl bg-[#D4A853] text-[#090B0F] text-xs sm:text-sm font-semibold hover:bg-[#E2BA6B] disabled:opacity-45 transition-colors inline-flex items-center gap-1.5 sm:gap-2 whitespace-nowrap shrink-0 cursor-pointer"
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
          <div className="bg-[#161B26] border border-[#D4A853]/35 rounded-2xl px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <p className="text-xs sm:text-sm text-[#E9DFC8] leading-relaxed">
              Add <code className="font-mono text-[#D4A853] font-semibold">TELEGRAM_BOT_TOKEN</code>,{' '}
              <code className="font-mono text-[#D4A853] font-semibold">TELEGRAM_CHAT_ID</code>,{' '}
              <code className="font-mono text-[#D4A853] font-semibold">DERIV_API_TOKEN</code>, and{' '}
              <code className="font-mono text-[#D4A853] font-semibold">DERIV_APP_ID</code> in{' '}
              <strong>AI Studio → Settings → Secrets</strong> (or{' '}
              <strong>Vercel → Environment Variables</strong>, then redeploy).
            </p>
            <button
              type="button"
              onClick={() => setIsProfileOpen(true)}
              className="min-h-[40px] px-4 py-2 rounded-xl bg-[#D4A853] text-[#090B0F] text-xs font-semibold hover:bg-[#E2BA6B] transition-colors whitespace-nowrap shrink-0 cursor-pointer self-start sm:self-auto"
            >
              Connection Guide
            </button>
          </div>
        )}

        {activeTab === 'desk' ? (
          <div className="space-y-6">
            {/* Focal Executive Desk Header */}
            <section className="bg-[#11151D] border border-[#1E2533] rounded-2xl p-6 sm:p-8 space-y-6">
              <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
                <div className="space-y-2.5 max-w-2xl">
                  <div className="flex items-center flex-wrap gap-2 text-xs text-[#9AA4B8]">
                    <span>{feedMode === 'deriv' ? 'Deriv Live Feed' : 'Sample MT5 Feed'}</span>
                    <span aria-hidden="true">·</span>
                    <span>Timeframe {activeTimeframeLabel}</span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {lastFetchedAt ? `Synced ${formatRelativeTime(lastFetchedAt)}` : 'Syncing market candles...'}
                    </span>
                  </div>
                  <h1 className="text-2xl sm:text-3xl font-display font-bold tracking-tight text-[#F4F1EA] text-balance">
                    Deriv &amp; Telegram Command Desk
                  </h1>
                  <p className="text-sm sm:text-base text-[#9AA4B8] leading-relaxed max-w-xl">
                    Monitor closed-candle EMA and RSI setups, track TP 1, TP 2, and SL executions, and relay clean trade tickets directly to your Telegram channels.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-3 shrink-0">
                  <PWAInstallButton variant="hero" />
                  <button
                    type="button"
                    disabled={broadcastingTelegram || signals.length === 0}
                    onClick={() => void handleBroadcastTelegram(signals)}
                    className="min-h-[46px] px-5 py-2.5 rounded-xl bg-[#D4A853] text-[#090B0F] text-sm font-semibold hover:bg-[#E2BA6B] disabled:opacity-45 transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Send className="w-4 h-4" />
                    Push Active Signals
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('signals')}
                    className="min-h-[46px] px-5 py-2.5 rounded-xl border border-[#2A3346] bg-[#161B26] text-[#F4F1EA] text-sm font-semibold hover:border-[#D4A853]/60 transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Open Signal Stream
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* 4-Column Quantitative Ledger Strip */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-5 pt-6 border-t border-[#1E2533]">
                <div>
                  <p className="text-xs font-medium text-[#8B95A7]">Active Setups</p>
                  <p className="text-2xl font-bold font-mono tabular-nums text-[#F4F1EA] mt-1">
                    {deskSummary.openCount}
                    <span className="text-sm font-normal text-[#8B95A7]"> / {deskSummary.total}</span>
                  </p>
                </div>
                <div>
                  <p className="text-xs font-medium text-[#8B95A7]">Buy / Sell Split</p>
                  <p className="text-2xl font-bold font-mono tabular-nums mt-1">
                    <span className="text-[#22C55E]">{deskSummary.buyCount}</span>
                    <span className="text-[#566175] mx-1.5">/</span>
                    <span className="text-[#EF4444]">{deskSummary.sellCount}</span>
                  </p>
                </div>
                <div>
                  <p className="text-xs font-medium text-[#8B95A7]">Alerts Dispatched</p>
                  <p className="text-2xl font-bold font-mono tabular-nums text-[#D4A853] mt-1">
                    {autoStatus?.alertsSentCount ?? 0}
                  </p>
                </div>
                <div>
                  <p className="text-xs font-medium text-[#8B95A7]">Target Outcomes</p>
                  <p className="text-2xl font-bold font-mono tabular-nums mt-1">
                    <span className="text-[#22C55E]">{autoStatus?.tpHitsCount ?? 0} TP</span>
                    <span className="text-[#566175] mx-1.5">·</span>
                    <span className="text-[#EF4444]">{autoStatus?.slHitsCount ?? 0} SL</span>
                  </p>
                </div>
              </div>
            </section>

            {/* 2-Column Asymmetric Desk Grid */}
            <div className="grid grid-cols-1 lg:grid-cols-[1.5fr_1fr] gap-6 items-start">
              {/* Left: High-Density Signal Matrix Table */}
              <section className="bg-[#11151D] border border-[#1E2533] rounded-2xl overflow-hidden">
                <div className="px-6 py-4 border-b border-[#1E2533] flex items-center justify-between gap-4">
                  <div>
                    <h2 className="text-base font-display font-semibold text-[#F4F1EA]">
                      Live Market Matrix
                    </h2>
                    <p className="text-xs text-[#8B95A7] mt-0.5">
                      Tap any row to preview its exact Telegram alert or copy levels
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void fetchSignals()}
                    disabled={loadingSignals}
                    className="min-h-[38px] px-3.5 py-1.5 rounded-xl border border-[#2A3346] bg-[#161B26] text-xs font-semibold text-[#F4F1EA] hover:border-[#D4A853]/60 disabled:opacity-50 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${loadingSignals ? 'animate-spin' : ''}`} />
                    {loadingSignals ? 'Scanning...' : 'Refresh'}
                  </button>
                </div>

                {signals.length === 0 ? (
                  <div className="p-8 text-center space-y-3">
                    <p className="text-sm font-medium text-[#F4F1EA]">
                      No live setups available in the current scan.
                    </p>
                    <p className="text-xs text-[#8B95A7]">
                      Run a fresh scan or load the sample MT5 &amp; Deriv feed to inspect signal tickets.
                    </p>
                    <div className="flex items-center justify-center gap-2.5 pt-2">
                      <button
                        type="button"
                        onClick={handleLoadDerivFeed}
                        className="min-h-[40px] px-4 py-2 rounded-xl bg-[#D4A853] text-[#090B0F] text-xs font-semibold hover:bg-[#E2BA6B] transition-colors cursor-pointer"
                      >
                        Scan Deriv Live
                      </button>
                      <button
                        type="button"
                        onClick={handleLoadSampleFeed}
                        className="min-h-[40px] px-4 py-2 rounded-xl border border-[#2A3346] text-xs font-semibold text-[#F4F1EA] hover:border-[#D4A853]/60 transition-colors cursor-pointer"
                      >
                        Load Sample Feed
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-[#1E2533] text-[11px] font-semibold text-[#8B95A7]">
                          <th className="py-3 px-5">Instrument</th>
                          <th className="py-3 px-3">Side</th>
                          <th className="py-3 px-3 text-right">TP 1</th>
                          <th className="py-3 px-3 text-right">TP 2</th>
                          <th className="py-3 px-3 text-right">SL</th>
                          <th className="py-3 px-5 text-right">Relay</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#1E2533] text-sm">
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
                              className="hover:bg-[#161B26] transition-colors cursor-pointer"
                            >
                              <td className="py-3 px-5">
                                <div className="font-semibold text-[#F4F1EA]">{s.symbol}</div>
                                <div className="text-xs text-[#8B95A7]">
                                  {tf || 'M5'} · {s.status}
                                </div>
                              </td>
                              <td className="py-3 px-3">
                                <span
                                  className={`inline-flex items-center gap-1 text-xs font-semibold ${
                                    isBuy ? 'text-[#22C55E]' : 'text-[#EF4444]'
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
                              <td className="py-3 px-3 text-right font-mono tabular-nums text-xs text-[#22C55E]">
                                {targets.tp1}
                              </td>
                              <td className="py-3 px-3 text-right font-mono tabular-nums text-xs text-[#22C55E]">
                                {targets.tp2}
                              </td>
                              <td className="py-3 px-3 text-right font-mono tabular-nums text-xs text-[#EF4444]">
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
                                  className="min-h-[34px] px-3 py-1 rounded-lg border border-[#2A3346] bg-[#161B26] hover:border-[#D4A853] text-xs font-semibold text-[#F4F1EA] disabled:opacity-50 transition-colors whitespace-nowrap cursor-pointer"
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
              <section className="bg-[#11151D] border border-[#1E2533] rounded-2xl p-6 space-y-5">
                <div>
                  <h2 className="text-base font-display font-semibold text-[#F4F1EA]">
                    Delivery Pipeline
                  </h2>
                  <p className="text-xs text-[#8B95A7] mt-0.5">
                    Server-side relay status and quick verification controls
                  </p>
                </div>

                <div className="divide-y divide-[#1E2533] border-y border-[#1E2533] text-sm">
                  <div className="py-3 flex items-center justify-between gap-3">
                    <span className="text-[#9AA4B8]">Deriv Live Feed</span>
                    {integrations.derivConfigured ? (
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#22C55E]">
                        <CheckCircle2 className="w-4 h-4" />
                        Connected
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#D4A853]">
                        <AlertCircle className="w-4 h-4" />
                        Pending Secrets
                      </span>
                    )}
                  </div>

                  <div className="py-3 flex items-center justify-between gap-3">
                    <span className="text-[#9AA4B8]">Telegram Bot Relay</span>
                    {integrations.telegramConfigured ? (
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#22C55E]">
                        <CheckCircle2 className="w-4 h-4" />
                        Ready
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#D4A853]">
                        <AlertCircle className="w-4 h-4" />
                        Pending Secrets
                      </span>
                    )}
                  </div>

                  <div className="py-3 flex items-center justify-between gap-3">
                    <span className="text-[#9AA4B8]">Background Scanner</span>
                    <span className="font-mono tabular-nums text-xs font-semibold text-[#F4F1EA]">
                      {scanner.autoSendTelegram ? 'Active · Every 20s' : 'Paused'}
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => void handleTestTelegramAlert()}
                    disabled={testingTelegram}
                    className="min-h-[44px] px-4 py-2 rounded-xl bg-[#161B26] border border-[#2A3346] hover:border-[#D4A853] text-xs font-semibold text-[#F4F1EA] disabled:opacity-50 transition-colors cursor-pointer"
                  >
                    {testingTelegram ? 'Sending Test...' : 'Test Telegram Bot'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsProfileOpen(true)}
                    className="min-h-[44px] px-4 py-2 rounded-xl bg-[#161B26] border border-[#2A3346] hover:border-[#D4A853] text-xs font-semibold text-[#F4F1EA] transition-colors cursor-pointer"
                  >
                    Verify Deriv Account
                  </button>
                  <button
                    type="button"
                    onClick={handleLoadDerivFeed}
                    className="min-h-[44px] px-4 py-2 rounded-xl bg-[#D4A853] text-[#090B0F] hover:bg-[#E2BA6B] text-xs font-semibold transition-colors cursor-pointer"
                  >
                    Switch to Deriv Live
                  </button>
                  <button
                    type="button"
                    onClick={handleLoadSampleFeed}
                    className="min-h-[44px] px-4 py-2 rounded-xl border border-[#2A3346] text-xs font-semibold text-[#9AA4B8] hover:text-[#F4F1EA] hover:border-[#3A455C] transition-colors cursor-pointer"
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
          />
        )}
      </main>

      {/* Mobile Bottom Navigation Bar */}
      <nav
        aria-label="Mobile Navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 h-15 bg-[#0D1017]/95 backdrop-blur-md border-t border-[#1E2533] grid grid-cols-3"
      >
        <button
          type="button"
          onClick={() => setActiveTab('signals')}
          className={`flex flex-col items-center justify-center min-h-[44px] text-[11px] font-medium cursor-pointer ${
            activeTab === 'signals' ? 'text-[#D4A853] font-semibold' : 'text-[#8B95A7]'
          }`}
        >
          <Radio className="w-5 h-5 mb-0.5" />
          <span>Signals</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('desk')}
          className={`flex flex-col items-center justify-center min-h-[44px] text-[11px] font-medium cursor-pointer ${
            activeTab === 'desk' ? 'text-[#D4A853] font-semibold' : 'text-[#8B95A7]'
          }`}
        >
          <LayoutGrid className="w-5 h-5 mb-0.5" />
          <span>Desk</span>
        </button>

        <button
          type="button"
          onClick={() => setIsProfileOpen(true)}
          className="flex flex-col items-center justify-center min-h-[44px] text-[11px] font-medium text-[#8B95A7] cursor-pointer"
        >
          <User className="w-5 h-5 mb-0.5" />
          <span>Account</span>
        </button>
      </nav>

      {/* Modals */}
      <ProfileModal
        isOpen={isProfileOpen}
        feedMode={feedMode}
        integrations={integrations}
        testingTelegram={testingTelegram}
        onClose={() => setIsProfileOpen(false)}
        onLoadDerivFeed={handleLoadDerivFeed}
        onTestTelegram={() => void handleTestTelegramAlert()}
        onRefreshStatus={refreshIntegrationsStatus}
      />

      <SignalDetailModal
        signal={selectedSignal}
        sendingTelegram={selectedSignal ? sendingSignalId === selectedSignal.id : false}
        onSendTelegram={(sig) => void handleSendTelegramAlert(sig)}
        onClose={() => setSelectedSignal(null)}
      />

      <OfflineIndicator />

      {/* Toast Notification */}
      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-18 md:bottom-6 right-4 left-4 sm:left-auto sm:max-w-sm z-50 bg-[#161B26] border border-[#D4A853]/40 text-[#F4F1EA] text-sm font-medium px-4 py-3 rounded-xl shadow-xl flex items-center justify-between gap-3"
        >
          <span>{toastMessage}</span>
          <button
            type="button"
            onClick={() => setToastMessage(null)}
            className="text-xs font-semibold text-[#D4A853] hover:text-[#E2BA6B] shrink-0 cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}
    </div>
  );
}
