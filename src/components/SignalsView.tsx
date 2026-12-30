import React, { useMemo, useState } from 'react';
import {
  RefreshCw,
  Search,
  Copy,
  Check,
  AlertTriangle,
  Send,
  Activity,
} from 'lucide-react';
import type {
  AutoScannerStatus,
  FeedSourceMode,
  ScannerConfig,
  TradingSignal,
} from '../types/signal';
import {
  formatMt5Timeframe,
  formatRelativeTime,
  formatSideTitle,
  formatSignalCardText,
  formatTelegramTime,
  resolveSignalTargets,
} from '../utils/url';

interface SignalsViewProps {
  signals: TradingSignal[];
  loading: boolean;
  error: string | null;
  feedMode: FeedSourceMode;
  scanner: ScannerConfig;
  autoStatus?: AutoScannerStatus | null;
  lastFetchedAt: string | null;
  sendingSignalId: string | null;
  broadcastingTelegram: boolean;
  testingTelegram: boolean;
  onRefresh: () => void;
  onChangeTimeframe: (granularity: number) => void;
  onToggleAutoSend: (enabled: boolean) => void;
  onLoadDerivFeed: () => void;
  onLoadSampleFeed: () => void;
  onSelectSignal: (signal: TradingSignal) => void;
  onSendTelegram: (signal: TradingSignal) => void;
  onBroadcastTelegram: (signals: TradingSignal[]) => void;
  onTestTelegram: () => void;
}

type SideFilter = 'ALL' | 'BUY' | 'SELL';
type StatusFilter = 'ALL' | 'OPEN' | 'CLOSED';

const TIMEFRAME_OPTIONS = [
  { label: 'M1', value: 60 },
  { label: 'M5', value: 300 },
  { label: 'M15', value: 900 },
  { label: 'M30', value: 1800 },
  { label: 'H1', value: 3600 },
  { label: 'H4', value: 14400 },
];

export const SignalsView: React.FC<SignalsViewProps> = ({
  signals,
  loading,
  error,
  feedMode,
  scanner,
  autoStatus,
  lastFetchedAt,
  sendingSignalId,
  broadcastingTelegram,
  testingTelegram,
  onRefresh,
  onChangeTimeframe,
  onToggleAutoSend,
  onLoadDerivFeed,
  onLoadSampleFeed,
  onSelectSignal,
  onSendTelegram,
  onBroadcastTelegram,
  onTestTelegram,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [sideFilter, setSideFilter] = useState<SideFilter>('ALL');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const filteredSignals = useMemo(() => {
    return signals.filter((s) => {
      const matchesSearch =
        !searchQuery.trim() ||
        s.symbol.toLowerCase().includes(searchQuery.trim().toLowerCase()) ||
        (s.market && s.market.toLowerCase().includes(searchQuery.trim().toLowerCase()));

      const upperSide = String(s.side ?? '').toUpperCase();
      const matchesSide =
        sideFilter === 'ALL' ||
        (sideFilter === 'BUY' && (upperSide.includes('BUY') || upperSide.includes('CALL'))) ||
        (sideFilter === 'SELL' && (upperSide.includes('SELL') || upperSide.includes('PUT')));

      const upperStatus = String(s.status ?? '').toUpperCase();
      const matchesStatus =
        statusFilter === 'ALL' ||
        (statusFilter === 'OPEN' && upperStatus.includes('OPEN')) ||
        (statusFilter === 'CLOSED' && !upperStatus.includes('OPEN'));

      return matchesSearch && matchesSide && matchesStatus;
    });
  }, [signals, searchQuery, sideFilter, statusFilter]);

  const stats = useMemo(() => {
    const openCount = signals.filter((s) => String(s.status ?? '').toUpperCase().includes('OPEN')).length;
    const hitCount = signals.filter((s) => {
      const u = String(s.status ?? '').toUpperCase();
      return u.includes('TP') || u.includes('SL HIT');
    }).length;
    const buyCount = signals.filter((s) => {
      const u = String(s.side ?? '').toUpperCase();
      return u.includes('BUY') || u.includes('CALL');
    }).length;
    const sellCount = signals.filter((s) => {
      const u = String(s.side ?? '').toUpperCase();
      return u.includes('SELL') || u.includes('PUT');
    }).length;
    return { total: signals.length, openCount, hitCount, buyCount, sellCount };
  }, [signals]);

  const handleQuickCopy = async (e: React.MouseEvent, signal: TradingSignal) => {
    e.stopPropagation();
    const formatted = formatSignalCardText(signal);
    try {
      await navigator.clipboard.writeText(formatted);
      setCopiedId(signal.id);
      setTimeout(() => setCopiedId(null), 1500);
    } catch {
      // Clipboard unavailable
    }
  };

  const sourceLabel = feedMode === 'sample' ? 'Sample MT5 & Deriv Feed' : 'Deriv Live Market';

  return (
    <section
      aria-label="Live Signals and Direct Telegram Feed"
      className="bg-[#0B1220] text-slate-100 rounded-3xl border border-slate-800 p-4 sm:p-6 space-y-5"
    >
      {/* Header & Direct Telegram Actions */}
      <div className="bg-[#111A2E] rounded-2xl border border-slate-800 p-5 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div>
            <div className="flex items-center flex-wrap gap-x-2 gap-y-1 text-xs text-slate-400">
              <span>{sourceLabel}</span>
              <span aria-hidden="true">·</span>
              <span>
                {lastFetchedAt ? `Updated ${formatRelativeTime(lastFetchedAt)}` : 'Syncing live quotes...'}
              </span>
              {autoStatus && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums text-emerald-400">
                    Alerts Sent: {autoStatus.alertsSentCount}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums text-blue-300">
                    TP Hits: {autoStatus.tpHitsCount ?? 0}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums text-red-400">
                    SL Hits: {autoStatus.slHitsCount ?? 0}
                  </span>
                </>
              )}
            </div>
            <h1 className="text-xl sm:text-2xl font-bold text-white tracking-tight mt-0.5">
              Live Signals &amp; Telegram Feed
            </h1>
          </div>

          <div className="flex items-center gap-2.5 flex-wrap">
            <button
              type="button"
              onClick={onLoadDerivFeed}
              disabled={loading}
              className={`min-h-[44px] px-4 py-2 rounded-xl border text-sm font-semibold transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer ${
                feedMode === 'deriv'
                  ? 'border-[#198754] bg-[#198754]/20 text-emerald-300'
                  : 'border-slate-700 bg-[#0B1220] text-slate-200 hover:border-slate-600'
              }`}
            >
              <Activity className="w-4 h-4" />
              Deriv Live
            </button>

            <button
              type="button"
              onClick={onRefresh}
              disabled={loading}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-[#198754] text-white text-sm font-semibold hover:bg-[#157347] disabled:opacity-50 transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
              {loading ? 'Scanning...' : 'Scan Now'}
            </button>

            <button
              type="button"
              onClick={() => onBroadcastTelegram(filteredSignals)}
              disabled={broadcastingTelegram || filteredSignals.length === 0}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-[#0D6EFD] text-white text-sm font-semibold hover:bg-[#0B5ED7] disabled:opacity-50 transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Send className="w-4 h-4" />
              {broadcastingTelegram ? 'Sending...' : 'Send All to Telegram'}
            </button>

            <button
              type="button"
              onClick={onTestTelegram}
              disabled={testingTelegram}
              className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-700 bg-[#0B1220] text-slate-200 hover:border-slate-500 disabled:opacity-50 text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {testingTelegram ? 'Testing...' : 'Test Telegram'}
            </button>
          </div>
        </div>

        {/* Timeframe Switcher + Auto-Send Telegram Toggle */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-4 border-t border-slate-800">
          <div className="flex items-center gap-1 p-1 bg-[#0B1220] border border-slate-800 rounded-xl w-fit" role="group" aria-label="Scanner timeframe">
            {TIMEFRAME_OPTIONS.map((tf) => (
              <button
                key={tf.value}
                type="button"
                onClick={() => onChangeTimeframe(tf.value)}
                className={`min-h-[36px] px-3 py-1 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  scanner.granularity === tf.value
                    ? 'bg-[#198754] text-white'
                    : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                {tf.label}
              </button>
            ))}
          </div>

          <label className="flex items-center gap-2.5 text-xs sm:text-sm text-slate-300 cursor-pointer select-none min-h-[40px]">
            <input
              type="checkbox"
              checked={scanner.autoSendTelegram}
              onChange={(e) => onToggleAutoSend(e.target.checked)}
              className="w-4 h-4 rounded accent-[#198754] cursor-pointer"
            />
            <span>Automatic Telegram alerts (new signals &amp; TP 1 / TP 2 / SL hits)</span>
          </label>
        </div>

        {/* Summary Metrics Strip */}
        {!error && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-4 border-t border-slate-800">
            <div>
              <p className="text-xs font-medium text-slate-400">Total Signals</p>
              <p className="text-xl font-bold font-mono tabular-nums text-white mt-0.5">
                {stats.total}
              </p>
            </div>
            <div>
              <p className="text-xs font-medium text-slate-400">Open Setups</p>
              <p className="text-xl font-bold font-mono tabular-nums text-blue-300 mt-0.5">
                {stats.openCount}
              </p>
            </div>
            <div>
              <p className="text-xs font-medium text-slate-400">Buy Signals</p>
              <p className="text-xl font-bold font-mono tabular-nums text-emerald-400 mt-0.5">
                {stats.buyCount}
              </p>
            </div>
            <div>
              <p className="text-xs font-medium text-slate-400">Sell Signals</p>
              <p className="text-xl font-bold font-mono tabular-nums text-red-400 mt-0.5">
                {stats.sellCount}
              </p>
            </div>
          </div>
        )}

        {/* Search & Side/Status Filters */}
        <div className="flex flex-col lg:flex-row lg:items-center gap-3 pt-4 border-t border-slate-800">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter by symbol (e.g. Boom 500, Crash 500, V75)"
              aria-label="Filter signals by symbol"
              className="w-full h-11 pl-10 pr-4 rounded-xl bg-[#0B1220] border border-slate-700 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-[#198754]"
            />
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <div className="flex items-center gap-1 p-1 bg-[#0B1220] border border-slate-800 rounded-xl" role="group" aria-label="Filter by direction">
              {(['ALL', 'BUY', 'SELL'] as SideFilter[]).map((opt) => (
                <button
                  key={opt}
                  type="button"
                  onClick={() => setSideFilter(opt)}
                  className={`min-h-[36px] px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    sideFilter === opt
                      ? 'bg-[#198754] text-white'
                      : 'text-slate-400 hover:text-slate-100'
                  }`}
                >
                  {opt === 'ALL' ? 'All Sides' : opt}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1 p-1 bg-[#0B1220] border border-slate-800 rounded-xl" role="group" aria-label="Filter by status">
              {(['ALL', 'OPEN', 'CLOSED'] as StatusFilter[]).map((opt) => (
                <button
                  key={opt}
                  type="button"
                  onClick={() => setStatusFilter(opt)}
                  className={`min-h-[36px] px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    statusFilter === opt
                      ? 'bg-[#0F3560] text-white'
                      : 'text-slate-400 hover:text-slate-100'
                  }`}
                >
                  {opt === 'ALL' ? 'All Status' : opt === 'OPEN' ? 'Open' : 'Hits / Closed'}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Loading Skeleton */}
      {loading && signals.length === 0 && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4" aria-busy="true">
          {[1, 2, 3].map((card) => (
            <div
              key={card}
              className="bg-white/90 rounded-2xl rounded-bl-sm p-5 space-y-2.5 animate-pulse"
            >
              <div className="h-4 bg-slate-200 rounded w-36" />
              <div className="h-4 bg-slate-200 rounded w-20" />
              <div className="h-4 bg-slate-200 rounded w-44" />
              <div className="h-4 bg-slate-200 rounded w-28" />
              <div className="h-4 bg-slate-200 rounded w-28" />
            </div>
          ))}
        </div>
      )}

      {/* Error State */}
      {error && !loading && (
        <div className="bg-[#111A2E] rounded-2xl border border-red-900/60 p-6 sm:p-8 text-center max-w-2xl mx-auto">
          <div className="w-12 h-12 rounded-2xl bg-red-950/60 text-red-400 flex items-center justify-center mx-auto mb-3">
            <AlertTriangle className="w-6 h-6" />
          </div>
          <h2 className="text-base font-bold text-white">Unable to load signals feed</h2>
          <p className="text-sm text-red-300 mt-1.5 break-words">{error}</p>
          <div className="flex flex-wrap items-center justify-center gap-3 mt-5">
            <button
              type="button"
              onClick={onRefresh}
              className="min-h-[44px] px-5 py-2 rounded-xl bg-[#198754] text-white text-sm font-semibold hover:bg-[#157347] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Retry
            </button>
            <button
              type="button"
              onClick={onLoadSampleFeed}
              className="min-h-[44px] px-5 py-2 rounded-xl bg-[#0D6EFD] text-white text-sm font-semibold hover:bg-[#0B5ED7] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Load Sample Feed
            </button>
          </div>
        </div>
      )}

      {/* Telegram-Style Signal Message Cards */}
      {!error && !(loading && signals.length === 0) && (
        <>
          {filteredSignals.length === 0 ? (
            <div className="bg-[#111A2E] rounded-2xl border border-slate-800 p-8 text-center">
              <p className="text-sm font-semibold text-white">
                {signals.length === 0
                  ? 'Waiting for high-confluence setups (choppy markets filtered out).'
                  : 'No signals match your current filter.'}
              </p>
              <p className="text-xs text-slate-400 mt-1">
                {signals.length === 0
                  ? 'The scanner skips sideways noise and only sends signals when EMA trend, RSI momentum, and closed-candle direction align.'
                  : 'Try clearing the symbol search or switching back to All Sides.'}
              </p>
              {signals.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setSideFilter('ALL');
                    setStatusFilter('ALL');
                  }}
                  className="mt-4 min-h-[40px] px-4 py-2 rounded-xl border border-slate-700 text-xs font-semibold text-slate-200 hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  Reset Filters
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 items-start">
              {filteredSignals.map((signal) => {
                const upperStatus = String(signal.status ?? '').toUpperCase();
                const isTp1 = upperStatus.includes('TP 1') || upperStatus.includes('TP1');
                const isTp2 = upperStatus.includes('TP 2') || upperStatus.includes('TP2');
                const isTpHit = isTp1 || isTp2 || upperStatus.includes('TP HIT');
                const isSlHit = upperStatus.includes('SL HIT') || upperStatus === 'SL';
                const upperSide = String(signal.side ?? '').toUpperCase();
                const isBuy = upperSide.includes('BUY') || upperSide.includes('CALL');
                const isSending = sendingSignalId === signal.id;

                const targets = resolveSignalTargets(signal);
                const tfLabel = formatMt5Timeframe(signal.timeframe);
                const msgTime = formatTelegramTime(signal.timestamp) || formatRelativeTime(signal.timestamp);
                const hitLevel = signal.hitLevel || (isTp1 ? 'TP 1' : isTp2 ? 'TP 2' : 'TP 1');
                const hitPrice = signal.hitPrice ?? (isSlHit ? signal.sl : isTp1 ? targets.tp1 : targets.tp2);

                return (
                  <article
                    key={signal.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => onSelectSignal(signal)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onSelectSignal(signal);
                      }
                    }}
                    className="group flex items-end gap-2.5 cursor-pointer"
                  >
                    {/* Message Bubble matching Telegram screenshot */}
                    <div className="flex-1 bg-white text-slate-900 rounded-2xl rounded-bl-sm px-4 py-3.5 shadow-md border border-slate-200/80 transition-transform duration-150 group-hover:-translate-y-0.5">
                      <div className="text-[11px] font-bold tracking-wide text-[#0F3560] mb-1">
                        SignalPulse
                      </div>

                      {isTpHit || isSlHit ? (
                        <div className="text-[17px] leading-[1.35] font-medium text-slate-900 space-y-0.5">
                          <div className={isTpHit ? 'text-slate-900 font-semibold' : 'text-red-600 font-semibold'}>
                            {isTpHit ? 'Successful Signal' : 'Signal Update'}
                          </div>
                          <div>{signal.symbol}</div>
                          <div>{isTpHit ? `${hitLevel} Hit` : 'SL Hit'}</div>
                          <div className="font-mono tabular-nums">@ {hitPrice}</div>
                        </div>
                      ) : (
                        <div className="text-[17px] leading-[1.35] font-medium text-slate-900 space-y-0.5">
                          <div className="tracking-tight font-semibold text-slate-900">
                            SIGNALPULSE
                          </div>
                          <div className={`pl-3 font-semibold ${isBuy ? 'text-[#198754]' : 'text-red-600'}`}>
                            {formatSideTitle(signal.side)}
                          </div>
                          <div className="pl-3">{signal.symbol}</div>
                          {tfLabel && <div className="pl-3">{tfLabel}</div>}
                          <div className="pl-3 font-mono tabular-nums">TP 1: {targets.tp1}</div>
                          <div className="pl-3 font-mono tabular-nums">TP 2: {targets.tp2}</div>
                          <div className="font-mono tabular-nums flex items-center gap-1.5 pt-0.5">
                            <span
                              aria-hidden="true"
                              className="inline-block w-3.5 h-3.5 rounded-full bg-slate-200 border border-slate-300 shrink-0"
                            />
                            <span>SL: {signal.sl}</span>
                          </div>
                        </div>
                      )}

                      {/* Bubble Footer: Actions + Timestamp */}
                      <div className="mt-3 pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={(e) => handleQuickCopy(e, signal)}
                            aria-label={`Copy ${signal.symbol} signal`}
                            className="min-h-[32px] px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer"
                          >
                            {copiedId === signal.id ? (
                              <>
                                <Check className="w-3.5 h-3.5 text-[#198754]" />
                                Copied
                              </>
                            ) : (
                              <>
                                <Copy className="w-3.5 h-3.5" />
                                Copy
                              </>
                            )}
                          </button>

                          <button
                            type="button"
                            disabled={isSending}
                            onClick={(e) => {
                              e.stopPropagation();
                              onSendTelegram(signal);
                            }}
                            aria-label={`Send ${signal.symbol} alert to Telegram`}
                            className="min-h-[32px] px-2.5 py-1 rounded-lg bg-[#0D6EFD]/10 hover:bg-[#0D6EFD]/20 text-[#0D6EFD] disabled:opacity-50 text-xs font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer"
                          >
                            <Send className="w-3.5 h-3.5" />
                            {isSending ? 'Sending' : 'Send'}
                          </button>
                        </div>

                        <span className="text-[11px] font-medium text-slate-400 tabular-nums shrink-0">
                          {msgTime}
                        </span>
                      </div>
                    </div>

                    {/* Telegram-style quick forward button beside bubble */}
                    <button
                      type="button"
                      disabled={isSending}
                      onClick={(e) => {
                        e.stopPropagation();
                        onSendTelegram(signal);
                      }}
                      title="Forward straight to Telegram"
                      aria-label={`Forward ${signal.symbol} straight to Telegram`}
                      className="w-9 h-9 rounded-full bg-slate-800/90 hover:bg-[#0D6EFD] text-slate-100 flex items-center justify-center shrink-0 transition-colors cursor-pointer mb-1 disabled:opacity-50"
                    >
                      <Send className="w-4 h-4" />
                    </button>
                  </article>
                );
              })}
            </div>
          )}
        </>
      )}
    </section>
  );
};
