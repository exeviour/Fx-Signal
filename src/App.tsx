import { useCallback, useEffect, useState } from 'react';
import {
  TrendingUp,
  User,
  MessageCircle,
  Globe,
  Phone,
  Settings,
  CheckCircle2,
  ArrowRight,
  Radio,
  LayoutDashboard,
} from 'lucide-react';
import type { AppSettings, SignalFeedResponse, TradingSignal } from './types/signal';
import { sanitizeExternalHttpUrl, sanitizeTelHref, formatRelativeTime } from './utils/url';
import { SignalsView } from './components/SignalsView';
import { SettingsModal } from './components/SettingsModal';
import { ProfileModal } from './components/ProfileModal';
import { SignalDetailModal } from './components/SignalDetailModal';

const STORAGE_KEY = 'signalpulse_settings_v1';

const DEFAULT_SETTINGS: AppSettings = {
  feedUrl: '',
  telegramUrl: 'https://t.me/',
  websiteUrl: 'https://example.com',
  phoneNumber: '',
  autoRefreshSeconds: 30,
};

function loadSavedSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<AppSettings>;
    return {
      feedUrl: typeof parsed.feedUrl === 'string' ? parsed.feedUrl : '',
      telegramUrl: typeof parsed.telegramUrl === 'string' ? parsed.telegramUrl : 'https://t.me/',
      websiteUrl: typeof parsed.websiteUrl === 'string' ? parsed.websiteUrl : 'https://example.com',
      phoneNumber: typeof parsed.phoneNumber === 'string' ? parsed.phoneNumber : '',
      autoRefreshSeconds:
        typeof parsed.autoRefreshSeconds === 'number' ? parsed.autoRefreshSeconds : 30,
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

type ActiveTab = 'overview' | 'signals';

export default function App() {
  const [settings, setSettings] = useState<AppSettings>(() => loadSavedSettings());
  const [activeTab, setActiveTab] = useState<ActiveTab>('overview');

  const [signals, setSignals] = useState<TradingSignal[]>([]);
  const [loadingSignals, setLoadingSignals] = useState(false);
  const [feedError, setFeedError] = useState<string | null>(null);
  const [lastFetchedAt, setLastFetchedAt] = useState<string | null>(null);
  const [isSampleActive, setIsSampleActive] = useState(false);

  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const [selectedSignal, setSelectedSignal] = useState<TradingSignal | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
  }, []);

  useEffect(() => {
    if (!toastMessage) return;
    const timer = setTimeout(() => setToastMessage(null), 3200);
    return () => clearTimeout(timer);
  }, [toastMessage]);

  const fetchSignals = useCallback(
    async (options?: { useSample?: boolean; customUrl?: string }) => {
      const useSample = options?.useSample ?? isSampleActive;
      const targetUrl = (options?.customUrl ?? settings.feedUrl).trim();

      if (!useSample && !targetUrl) {
        setSignals([]);
        setFeedError(null);
        return;
      }

      setLoadingSignals(true);
      setFeedError(null);

      try {
        const endpoint = useSample
          ? '/api/sample-feed'
          : `/api/feed?url=${encodeURIComponent(targetUrl)}`;

        const res = await fetch(endpoint);
        const body = (await res.json()) as Partial<SignalFeedResponse> & { error?: string };

        if (!res.ok) {
          throw new Error(body.error || `HTTP ${res.status}`);
        }

        setSignals(Array.isArray(body.signals) ? body.signals : []);
        setLastFetchedAt(body.fetchedAt || new Date().toISOString());
        setIsSampleActive(useSample);
      } catch (err) {
        setFeedError(err instanceof Error ? err.message : 'Unable to fetch signals.');
      } finally {
        setLoadingSignals(false);
      }
    },
    [isSampleActive, settings.feedUrl],
  );

  // Initial fetch if user already saved a custom feedUrl
  useEffect(() => {
    if (settings.feedUrl.trim()) {
      void fetchSignals({ useSample: false, customUrl: settings.feedUrl });
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Optional auto-refresh timer when configured
  useEffect(() => {
    if (settings.autoRefreshSeconds <= 0) return;
    if (!settings.feedUrl.trim() && !isSampleActive) return;

    const interval = setInterval(() => {
      void fetchSignals();
    }, settings.autoRefreshSeconds * 1000);

    return () => clearInterval(interval);
  }, [settings.autoRefreshSeconds, settings.feedUrl, isSampleActive, fetchSignals]);

  const handleSaveSettings = (next: AppSettings) => {
    setSettings(next);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Storage unavailable
    }

    if (next.feedUrl.trim()) {
      setIsSampleActive(false);
      void fetchSignals({ useSample: false, customUrl: next.feedUrl });
    } else {
      setSignals([]);
      setLastFetchedAt(null);
      setIsSampleActive(false);
    }

    showToast('Feed settings saved.');
  };

  const handleLoadSampleFeed = () => {
    setActiveTab('signals');
    void fetchSignals({ useSample: true });
    showToast('Sample Deriv & MT5 feed loaded.');
  };

  const handleOpenExternalLink = (raw: string, label: string) => {
    const safeUrl = sanitizeExternalHttpUrl(raw);
    if (!safeUrl) {
      showToast(`Configure a valid ${label} URL in Settings.`);
      setIsSettingsOpen(true);
      return;
    }
    const anchor = document.createElement('a');
    anchor.href = safeUrl;
    anchor.target = '_blank';
    anchor.rel = 'noopener noreferrer';
    anchor.click();
  };

  const handleContactAction = () => {
    const telHref = sanitizeTelHref(settings.phoneNumber);
    if (!telHref) {
      showToast('Add your contact phone number in Settings first.');
      setIsSettingsOpen(true);
      return;
    }
    const anchor = document.createElement('a');
    anchor.href = telHref;
    anchor.click();
  };

  const safeTelegramHref = sanitizeExternalHttpUrl(settings.telegramUrl);
  const safeWebsiteHref = sanitizeExternalHttpUrl(settings.websiteUrl);
  const hasCustomFeed = Boolean(settings.feedUrl.trim());
  const isFeedReady = hasCustomFeed || isSampleActive;

  const dashboardTiles = [
    {
      id: 'signals',
      title: 'Signals',
      subtitle: 'View live feed',
      accent: '#0F3560',
      tintBg: 'bg-[#0F3560]/10',
      icon: TrendingUp,
      onClick: () => {
        setActiveTab('signals');
        if (isFeedReady) {
          void fetchSignals();
        }
      },
    },
    {
      id: 'profile',
      title: 'My Profile',
      subtitle: 'Account & feeds',
      accent: '#E0A800',
      tintBg: 'bg-[#E0A800]/15',
      icon: User,
      onClick: () => setIsProfileOpen(true),
    },
    {
      id: 'telegram',
      title: 'Telegram',
      subtitle: 'Open alerts chat',
      accent: '#198754',
      tintBg: 'bg-[#198754]/12',
      icon: MessageCircle,
      onClick: () => handleOpenExternalLink(settings.telegramUrl, 'Telegram'),
    },
    {
      id: 'website',
      title: 'Website',
      subtitle: 'Open portal',
      accent: '#0D6EFD',
      tintBg: 'bg-[#0D6EFD]/12',
      icon: Globe,
      onClick: () => handleOpenExternalLink(settings.websiteUrl, 'Website'),
    },
    {
      id: 'contact',
      title: 'Contact',
      subtitle: settings.phoneNumber ? settings.phoneNumber : 'Get in touch',
      accent: '#0F3560',
      tintBg: 'bg-[#0F3560]/10',
      icon: Phone,
      onClick: handleContactAction,
    },
    {
      id: 'settings',
      title: 'Settings',
      subtitle: 'Feed URL & links',
      accent: '#495057',
      tintBg: 'bg-slate-600/10',
      icon: Settings,
      onClick: () => setIsSettingsOpen(true),
    },
  ];

  return (
    <div className="min-h-screen bg-[#F3F5F8] text-slate-900 flex flex-col pb-20 md:pb-0">
      {/* Top Bar Contract: 3 zones separated by gap-8 */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single-line Brand Wordmark */}
          <button
            type="button"
            onClick={() => setActiveTab('overview')}
            className="flex items-center gap-2.5 text-lg font-bold tracking-tight text-[#0F3560] whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span className="w-8 h-8 rounded-lg bg-[#0F3560] text-white flex items-center justify-center">
              <TrendingUp className="w-4 h-4" />
            </span>
            <span>SignalPulse</span>
          </button>

          {/* Zone 2: Clean single-line nav links */}
          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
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
              onClick={() => setIsProfileOpen(true)}
              className="py-1 border-b-2 border-transparent hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Account &amp; Feeds
            </button>
            {safeTelegramHref && (
              <a
                href={safeTelegramHref}
                target="_blank"
                rel="noopener noreferrer"
                className="py-1 border-b-2 border-transparent hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
              >
                Telegram
              </a>
            )}
            {safeWebsiteHref && (
              <a
                href={safeWebsiteHref}
                target="_blank"
                rel="noopener noreferrer"
                className="py-1 border-b-2 border-transparent hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
              >
                Website
              </a>
            )}
          </nav>

          {/* Zone 3: Single Primary Action */}
          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={() => setIsSettingsOpen(true)}
              className="min-h-[40px] px-4 py-2 rounded-xl bg-[#0F3560] text-white text-xs sm:text-sm font-semibold hover:bg-[#0B2849] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Feed Settings
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Workspace */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-8">
        {activeTab === 'overview' ? (
          <>
            {/* Hero Header Banner */}
            <section className="bg-[#0F3560] text-white rounded-3xl p-6 sm:p-8 lg:p-10">
              <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
                <div className="space-y-3 max-w-2xl">
                  <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#BFD4EC]">
                    <CheckCircle2 className="w-4 h-4 text-[#4ADE80]" />
                    <span>
                      {hasCustomFeed
                        ? 'HTTPS JSON Relay Configured'
                        : isSampleActive
                          ? 'Sample MT5 & Deriv Feed Active'
                          : 'Native HTTPS Feed Ready'}
                    </span>
                  </div>
                  <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-balance">
                    SignalPulse — Deriv &amp; MT5 Live Feed
                  </h1>
                  <p className="text-sm sm:text-base text-[#BFD4EC] leading-relaxed max-w-xl">
                    Monitor entry, stop-loss, and take-profit levels from your MT5 or Deriv JSON webhook relay, jump to Telegram alerts, and copy setups with one tap.
                  </p>
                </div>

                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setActiveTab('signals');
                      if (isFeedReady) void fetchSignals();
                    }}
                    className="min-h-[48px] px-6 py-3 rounded-xl bg-[#198754] text-white text-sm font-semibold hover:bg-[#157347] transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Open Live Signals
                    <ArrowRight className="w-4 h-4" />
                  </button>
                  {!hasCustomFeed && !isSampleActive && (
                    <button
                      type="button"
                      onClick={handleLoadSampleFeed}
                      className="min-h-[48px] px-5 py-3 rounded-xl bg-white/10 text-white text-sm font-semibold hover:bg-white/20 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Preview Sample Feed
                    </button>
                  )}
                </div>
              </div>
            </section>

            {/* 6-Tile Action Grid */}
            <section aria-label="Quick Actions">
              <div className="grid grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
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

            {/* Active Feed Status & Latest Preview */}
            <section className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6">
              {signals.length > 0 ? (
                <div className="space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                    <div>
                      <h2 className="text-base font-bold text-slate-900">Recent Feed Signals</h2>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Showing latest {Math.min(3, signals.length)} of {signals.length} signals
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
                    {signals.slice(0, 3).map((s) => {
                      const isBuy =
                        s.side.toUpperCase().includes('BUY') || s.side.toUpperCase().includes('CALL');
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
                                Entry: {s.entry} · SL: {s.sl} · TP: {s.tp}
                              </div>
                            </div>
                          </div>
                          <span className="text-xs font-semibold text-[#0F3560] sm:text-right">
                            {s.status}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-[#D1E7DD]/65 border border-[#A3CFBB] rounded-xl p-4">
                  <div className="flex items-start sm:items-center gap-3">
                    <CheckCircle2 className="w-5 h-5 text-[#0A3622] shrink-0 mt-0.5 sm:mt-0" />
                    <p className="text-sm font-semibold text-[#0A3622]">
                      Welcome back! Native HTTPS feed active — set your JSON Signals URL in Settings or preview the sample MT5 feed.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsSettingsOpen(true)}
                    className="min-h-[40px] px-4 py-2 rounded-lg bg-[#0A3622] text-white text-xs font-semibold hover:bg-[#072618] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Configure URL
                  </button>
                </div>
              )}
            </section>
          </>
        ) : (
          <SignalsView
            signals={signals}
            loading={loadingSignals}
            error={feedError}
            feedUrl={settings.feedUrl}
            isSampleActive={isSampleActive}
            lastFetchedAt={lastFetchedAt}
            onRefresh={() => void fetchSignals()}
            onOpenSettings={() => setIsSettingsOpen(true)}
            onLoadSampleFeed={handleLoadSampleFeed}
            onSelectSignal={(sig) => setSelectedSignal(sig)}
          />
        )}
      </main>

      {/* Mobile Bottom Navigation Bar (< 15% mobile viewport cap) */}
      <nav
        aria-label="Mobile Navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 h-14 bg-white/95 backdrop-blur-md border-t border-slate-200 grid grid-cols-4"
      >
        <button
          type="button"
          onClick={() => setActiveTab('overview')}
          className={`flex flex-col items-center justify-center min-h-[44px] text-[11px] font-medium cursor-pointer ${
            activeTab === 'overview' ? 'text-[#0F3560] font-semibold' : 'text-slate-500'
          }`}
        >
          <LayoutDashboard className="w-5 h-5 mb-0.5" />
          <span>Dashboard</span>
        </button>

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
          onClick={() => setIsProfileOpen(true)}
          className="flex flex-col items-center justify-center min-h-[44px] text-[11px] font-medium text-slate-500 cursor-pointer"
        >
          <User className="w-5 h-5 mb-0.5" />
          <span>Profile</span>
        </button>

        <button
          type="button"
          onClick={() => setIsSettingsOpen(true)}
          className="flex flex-col items-center justify-center min-h-[44px] text-[11px] font-medium text-slate-500 cursor-pointer"
        >
          <Settings className="w-5 h-5 mb-0.5" />
          <span>Settings</span>
        </button>
      </nav>

      {/* Modals */}
      <SettingsModal
        isOpen={isSettingsOpen}
        settings={settings}
        onClose={() => setIsSettingsOpen(false)}
        onSave={handleSaveSettings}
        onUseSampleFeed={handleLoadSampleFeed}
      />

      <ProfileModal
        isOpen={isProfileOpen}
        settings={settings}
        isSampleActive={isSampleActive}
        onClose={() => setIsProfileOpen(false)}
        onOpenSettings={() => setIsSettingsOpen(true)}
      />

      <SignalDetailModal
        signal={selectedSignal}
        onClose={() => setSelectedSignal(null)}
      />

      {/* Snackbar / Toast Notification */}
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
