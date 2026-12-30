import { useCallback, useEffect, useState } from 'react';
import {
  TrendingUp,
  User,
  Send,
  CheckCircle2,
  ArrowRight,
  Radio,
  LayoutDashboard,
  MessageCircle,
} from 'lucide-react';
import type {
  AutoScannerStatus,
  FeedSourceMode,
  IntegrationsStatus,
  ScannerConfig,
  SignalFeedResponse,
  TradingSignal,
} from './types/signal';
import { formatRelativeTime, readJsonSafe, resolveSignalTargets } from './utils/url';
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

type ActiveTab = 'overview' | 'signals';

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
      showToast(`Telegram message sent for ${signal.side} ${signal.symbol}.`);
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
      showToast(`Sent ${data.sentCount ?? targetSignals.length} signals straight to Telegram.`);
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

  const dashboardTiles = [
    {
      id: 'signals',
      title: 'Live Signals',
      subtitle: 'Deriv live scanner',
      accent: '#0F3560',
      tintBg: 'bg-[#0F3560]/10',
      icon: TrendingUp,
      onClick: () => handleLoadDerivFeed(),
    },
    {
      id: 'broadcast',
      title: 'Send to Telegram',
      subtitle: 'Push active signals now',
      accent: '#198754',
      tintBg: 'bg-[#198754]/12',
      icon: Send,
      onClick: () => void handleBroadcastTelegram(signals),
    },
    {
      id: 'test-telegram',
      title: 'Test Telegram',
      subtitle: 'Send direct bot message',
      accent: '#0D6EFD',
      tintBg: 'bg-[#0D6EFD]/12',
      icon: MessageCircle,
      onClick: () => void handleTestTelegramAlert(),
    },
    {
      id: 'account',
      title: 'Account & Status',
      subtitle: 'Deriv & Telegram status',
      accent: '#E0A800',
      tintBg: 'bg-[#E0A800]/15',
      icon: User,
      onClick: () => setIsProfileOpen(true),
    },
  ];

  return (
    <div className="min-h-screen bg-[#F3F5F8] text-slate-900 flex flex-col pb-20 md:pb-0">
      {/* Top Bar Contract: 3 zones separated by gap-8 */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => setActiveTab('signals')}
            className="flex items-center gap-2.5 text-lg font-bold tracking-tight text-[#0F3560] whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span className="w-8 h-8 rounded-lg bg-[#0F3560] text-white flex items-center justify-center">
              <TrendingUp className="w-4 h-4" />
            </span>
            <span>SignalPulse</span>
          </button>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
            <button
              type="button"
              onClick={() => setActiveTab('signals')}
              className={`py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer border-b-2 ${
                activeTab === 'signals'
                  ? 'text-[#0F3560] font-semibold border-[#0F3560]'
                  : 'border-transparent hover:text-slate-900'
              }`}
            >
              Live Signals
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('overview')}
              className={`py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer border-b-2 ${
                activeTab === 'overview'
                  ? 'text-[#0F3560] font-semibold border-[#0F3560]'
                  : 'border-transparent hover:text-slate-900'
              }`}
            >
              Overview
            </button>
            <button
              type="button"
              onClick={() => setIsProfileOpen(true)}
              className="py-1 border-b-2 border-transparent hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Account &amp; Status
            </button>
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton variant="header" />
            <button
              type="button"
              disabled={broadcastingTelegram || signals.length === 0}
              onClick={() => void handleBroadcastTelegram(signals)}
              className="min-h-[40px] px-3 sm:px-4 py-2 rounded-xl bg-[#198754] text-white text-xs sm:text-sm font-semibold hover:bg-[#157347] disabled:opacity-50 transition-colors inline-flex items-center gap-1.5 sm:gap-2 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Send className="w-4 h-4" />
              <span className="hidden sm:inline">
                {broadcastingTelegram ? 'Sending...' : 'Send to Telegram'}
              </span>
              <span className="sm:hidden">{broadcastingTelegram ? 'Sending' : 'Send'}</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Workspace */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
        {(!integrations.telegramConfigured || !integrations.derivConfigured) && (
          <div className="bg-amber-50 border border-amber-200 rounded-2xl px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <p className="text-xs sm:text-sm text-amber-950 leading-relaxed">
              Add <code className="font-mono font-semibold">TELEGRAM_BOT_TOKEN</code>,{' '}
              <code className="font-mono font-semibold">TELEGRAM_CHAT_ID</code>,{' '}
              <code className="font-mono font-semibold">DERIV_API_TOKEN</code>, and{' '}
              <code className="font-mono font-semibold">DERIV_APP_ID</code> in{' '}
              <strong>AI Studio → Settings → Secrets</strong> (or{' '}
              <strong>Vercel → Settings → Environment Variables</strong>, then redeploy).
            </p>
            <button
              type="button"
              onClick={() => setIsProfileOpen(true)}
              className="min-h-[38px] px-4 py-1.5 rounded-xl bg-amber-900 text-white text-xs font-semibold hover:bg-amber-950 transition-colors whitespace-nowrap shrink-0 cursor-pointer self-start sm:self-auto"
            >
              Connection Guide
            </button>
          </div>
        )}
        {activeTab === 'overview' ? (
          <>
            {/* Hero Header Banner */}
            <section className="bg-[#0F3560] text-white rounded-3xl p-6 sm:p-8 lg:p-10">
              <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
                <div className="space-y-3 max-w-2xl">
                  <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#BFD4EC]">
                    <CheckCircle2 className="w-4 h-4 text-[#4ADE80]" />
                    <span>
                      {integrations.telegramConfigured
                        ? 'Direct Telegram Bot Active'
                        : 'Deriv Live Feed Active'}
                    </span>
                  </div>
                  <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-balance">
                    SignalPulse — Deriv &amp; Telegram Live Feed
                  </h1>
                  <p className="text-sm sm:text-base text-[#BFD4EC] leading-relaxed max-w-xl">
                    Live Deriv market setups stream directly into your dashboard and push straight to your Telegram chat with one tap.
                  </p>
                </div>

                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 shrink-0">
                  <PWAInstallButton variant="hero" />
                  <button
                    type="button"
                    disabled={broadcastingTelegram || signals.length === 0}
                    onClick={() => void handleBroadcastTelegram(signals)}
                    className="min-h-[48px] px-6 py-3 rounded-xl bg-[#198754] text-white text-sm font-semibold hover:bg-[#157347] disabled:opacity-50 transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Send className="w-4 h-4" />
                    Push Signals to Telegram
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('signals')}
                    className="min-h-[48px] px-5 py-3 rounded-xl bg-white/10 text-white text-sm font-semibold hover:bg-white/20 transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Open Live Signals
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </section>

            {/* 4-Tile Action Grid */}
            <section aria-label="Quick Actions">
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-5">
                {dashboardTiles.map((tile) => {
                  const Icon = tile.icon;
                  return (
                    <button
                      key={tile.id}
                      type="button"
                      onClick={tile.onClick}
                      className="group bg-white rounded-2xl border border-slate-200 overflow-hidden text-left hover:border-slate-300 hover:-translate-y-0.5 transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F3560] cursor-pointer"
                    >
                      <div className="h-1.5 w-full" style={{ backgroundColor: tile.accent }} />
                      <div className="p-5 sm:p-6 flex flex-col items-center text-center">
                        <div
                          className={`w-13 h-13 rounded-full ${tile.tintBg} flex items-center justify-center mb-3.5 transition-transform duration-150 group-hover:scale-105`}
                        >
                          <Icon className="w-6 h-6" style={{ color: tile.accent }} />
                        </div>
                        <h2 className="text-base font-bold text-slate-900">{tile.title}</h2>
                        <p className="text-xs sm:text-sm text-slate-500 mt-1 truncate max-w-full">
                          {tile.subtitle}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Recent Signals Preview */}
            {signals.length > 0 && (
              <section className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                  <div>
                    <h2 className="text-base font-bold text-slate-900">Recent Feed Signals</h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Showing latest {Math.min(4, signals.length)} of {signals.length} signals
                      {lastFetchedAt ? ` · Synced ${formatRelativeTime(lastFetchedAt)}` : ''}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveTab('signals')}
                    className="text-sm font-semibold text-[#0F3560] hover:underline inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    View all signals
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>

                <div className="divide-y divide-slate-200 border-t border-slate-200">
                  {signals.slice(0, 4).map((s) => {
                    const isBuy =
                      String(s.side ?? '').toUpperCase().includes('BUY') ||
                      String(s.side ?? '').toUpperCase().includes('CALL');
                    const targets = resolveSignalTargets(s);
                    const upperStatus = String(s.status ?? '').toUpperCase();
                    const isHit = upperStatus.includes('TP') || upperStatus.includes('SL HIT');
                    return (
                      <div
                        key={s.id}
                        onClick={() => setSelectedSignal(s)}
                        role="button"
                        tabIndex={0}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setSelectedSignal(s);
                          }
                        }}
                        className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 hover:bg-slate-50/70 px-2 -mx-2 rounded-lg transition-colors cursor-pointer"
                      >
                        <div className="flex items-center gap-3">
                          <span
                            className={`text-xs font-bold w-11 ${
                              isBuy ? 'text-[#198754]' : 'text-red-600'
                            }`}
                          >
                            {s.side}
                          </span>
                          <div>
                            <div className="text-sm font-semibold text-slate-900">{s.symbol}</div>
                            <div className="text-xs font-mono tabular-nums text-slate-500">
                              {isHit
                                ? `${s.hitLevel ?? s.status} @ ${s.hitPrice ?? s.tp}`
                                : `TP 1: ${targets.tp1} · TP 2: ${targets.tp2} · SL: ${s.sl}`}
                            </div>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleSendTelegramAlert(s);
                          }}
                          className="min-h-[36px] px-3 py-1 rounded-lg bg-[#0D6EFD]/10 text-[#0D6EFD] text-xs font-semibold hover:bg-[#0D6EFD]/20 transition-colors self-start sm:self-auto cursor-pointer"
                        >
                          Send to Telegram
                        </button>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}
          </>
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
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 h-14 bg-white/95 backdrop-blur-md border-t border-slate-200 grid grid-cols-3"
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
          onClick={() => setActiveTab('overview')}
          className={`flex flex-col items-center justify-center min-h-[44px] text-[11px] font-medium cursor-pointer ${
            activeTab === 'overview' ? 'text-[#0F3560] font-semibold' : 'text-slate-500'
          }`}
        >
          <LayoutDashboard className="w-5 h-5 mb-0.5" />
          <span>Overview</span>
        </button>

        <button
          type="button"
          onClick={() => setIsProfileOpen(true)}
          className="flex flex-col items-center justify-center min-h-[44px] text-[11px] font-medium text-slate-500 cursor-pointer"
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
