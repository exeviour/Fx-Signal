import React, { useMemo, useState } from 'react';
import {
  RefreshCw,
  Search,
  Copy,
  Check,
  AlertTriangle,
  Send,
  ArrowUpRight,
  ArrowDownRight,
  Bell,
  BellRing,
} from 'lucide-react';
import type {
  AutoScannerStatus,
  FeedSourceMode,
  ScannerConfig,
  TradingSignal,
} from '../types/signal';
import {
  computeRiskReward,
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
  notificationPermission?: NotificationPermission | 'unsupported';
  onEnableNotifications?: () => void;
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
  notificationPermission = 'default',
  onEnableNotifications,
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
      const isActiveStatus = upperStatus.includes('OPEN') || upperStatus.includes('IN PROFIT');
      const matchesStatus =
        statusFilter === 'ALL' ||
        (statusFilter === 'OPEN' && isActiveStatus) ||
        (statusFilter === 'CLOSED' && !isActiveStatus);

      return matchesSearch && matchesSide && matchesStatus;
    });
  }, [signals, searchQuery, sideFilter, statusFilter]);

  const stats = useMemo(() => {
    const openCount = signals.filter((s) => {
      const u = String(s.status ?? '').toUpperCase();
      return u.includes('OPEN') || u.includes('IN PROFIT');
    }).length;
    const buyCount = signals.filter((s) => {
      const u = String(s.side ?? '').toUpperCase();
      return u.includes('BUY') || u.includes('CALL');
    }).length;
    const sellCount = signals.filter((s) => {
      const u = String(s.side ?? '').toUpperCase();
      return u.includes('SELL') || u.includes('PUT');
    }).length;
    return { total: signals.length, openCount, buyCount, sellCount };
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

  const sourceLabel = feedMode === 'sample' ? 'Sample Feed' : 'Deriv Live';

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[300px_1fr] gap-6 items-start">
      {/* Left Rail: Scanner Engine & Session Ledger */}
      <aside
        aria-label="Scanner Controls"
        className="bg-white border border-slate-200 rounded-2xl p-5 space-y-5 lg:sticky lg:top-22"
      >
        <div className="space-y-1">
          <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
            <span>{sourceLabel}</span>
            <span className="tabular-nums">
              {lastFetchedAt ? formatRelativeTime(lastFetchedAt) : 'Syncing...'}
            </span>
          </div>
          <h1 className="text-xl font-display font-bold tracking-tight text-[#0F3560]">
            Scanner Engine
          </h1>
        </div>

        {/* Source Switcher */}
        <div className="space-y-2">
          <p className="text-xs font-medium text-slate-600">Feed Source</p>
          <div className="grid grid-cols-2 gap-1.5 p-1 bg-[#F3F5F8] border border-slate-200 rounded-xl">
            <button
              type="button"
              onClick={onLoadDerivFeed}
              disabled={loading}
              className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                feedMode === 'deriv'
                  ? 'bg-[#0F3560] text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Deriv Live
            </button>
            <button
              type="button"
              onClick={onLoadSampleFeed}
              disabled={loading}
              className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                feedMode === 'sample'
                  ? 'bg-[#0F3560] text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Sample MT5
            </button>
          </div>
        </div>

        {/* MT5 Timeframe Matrix */}
        <div className="space-y-2">
          <p className="text-xs font-medium text-slate-600">Candle Timeframe</p>
          <div
            className="grid grid-cols-3 gap-1.5 p-1 bg-[#F3F5F8] border border-slate-200 rounded-xl"
            role="group"
            aria-label="Scanner timeframe"
          >
            {TIMEFRAME_OPTIONS.map((tf) => (
              <button
                key={tf.value}
                type="button"
                onClick={() => onChangeTimeframe(tf.value)}
                className={`min-h-[38px] px-2 py-1 text-xs font-mono font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                  scanner.granularity === tf.value
                    ? 'bg-[#0F3560] text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tf.label}
              </button>
            ))}
          </div>
        </div>

        {/* Auto-Send Switch */}
        <div className="pt-4 border-t border-slate-200 flex items-center justify-between gap-3">
          <div>
            <p className="text-sm font-medium text-slate-900">Auto-Telegram</p>
            <p className="text-xs text-slate-500">New setups &amp; TP/SL hits</p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={scanner.autoSendTelegram}
            aria-label="Toggle automatic Telegram alerts"
            onClick={() => onToggleAutoSend(!scanner.autoSendTelegram)}
            className={`relative w-12 h-7 rounded-full transition-colors shrink-0 cursor-pointer ${
              scanner.autoSendTelegram ? 'bg-[#198754]' : 'bg-slate-300'
            }`}
          >
            <span
              className={`block w-5 h-5 rounded-full bg-white shadow-xs transition-transform duration-150 ${
                scanner.autoSendTelegram ? 'translate-x-6' : 'translate-x-1'
              }`}
            />
          </button>
        </div>

        {/* Session Ledger */}
        {!error && (
          <div className="divide-y divide-slate-200 border-y border-slate-200 text-xs">
            <div className="py-2.5 flex items-center justify-between">
              <span className="text-slate-500">Active / Total</span>
              <span className="font-mono tabular-nums font-semibold text-slate-900">
                {stats.openCount} / {stats.total}
              </span>
            </div>
            <div className="py-2.5 flex items-center justify-between">
              <span className="text-slate-500">Buy / Sell</span>
              <span className="font-mono tabular-nums font-semibold">
                <span className="text-[#198754]">{stats.buyCount}</span>
                <span className="text-slate-300 mx-1">/</span>
                <span className="text-red-600">{stats.sellCount}</span>
              </span>
            </div>
            {autoStatus && (
              <>
                <div className="py-2.5 flex items-center justify-between">
                  <span className="text-slate-500">Alerts Sent</span>
                  <span className="font-mono tabular-nums font-semibold text-[#0F3560]">
                    {autoStatus.alertsSentCount}
                  </span>
                </div>
                <div className="py-2.5 flex items-center justify-between">
                  <span className="text-slate-500">TP / SL Outcomes</span>
                  <span className="font-mono tabular-nums font-semibold">
                    <span className="text-[#198754]">{autoStatus.tpHitsCount ?? 0} TP</span>
                    <span className="text-slate-300 mx-1">·</span>
                    <span className="text-red-600">{autoStatus.slHitsCount ?? 0} SL</span>
                  </span>
                </div>
              </>
            )}
          </div>
        )}

        {/* Rail Actions */}
        <div className="space-y-2.5">
          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-[#198754] text-white text-sm font-semibold hover:bg-[#157347] disabled:opacity-50 transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            {loading ? 'Scanning Markets...' : 'Scan Markets Now'}
          </button>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => onBroadcastTelegram(filteredSignals)}
              disabled={broadcastingTelegram || filteredSignals.length === 0}
              className="min-h-[42px] px-3 py-2 rounded-xl bg-[#0D6EFD] hover:bg-[#0B5ED7] disabled:opacity-50 text-xs font-semibold text-white transition-colors inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
              {broadcastingTelegram ? 'Sending...' : 'Push Filtered'}
            </button>

            <button
              type="button"
              onClick={onTestTelegram}
              disabled={testingTelegram}
              className="min-h-[42px] px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-50 text-xs font-semibold text-slate-700 transition-colors whitespace-nowrap cursor-pointer"
            >
              {testingTelegram ? 'Testing...' : 'Test Bot'}
            </button>
          </div>

          {onEnableNotifications && (
            <button
              type="button"
              onClick={onEnableNotifications}
              className={`w-full min-h-[40px] px-3 py-2 rounded-xl border text-xs font-semibold transition-colors inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer ${
                notificationPermission === 'granted'
                  ? 'border-emerald-200 bg-emerald-50 text-[#198754] hover:bg-emerald-100'
                  : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
              }`}
            >
              {notificationPermission === 'granted' ? (
                <>
                  <BellRing className="w-3.5 h-3.5" />
                  Pop-up Alerts On
                </>
              ) : (
                <>
                  <Bell className="w-3.5 h-3.5" />
                  Enable Pop-up Alerts
                </>
              )}
            </button>
          )}
        </div>
      </aside>

      {/* Main Signal Stream */}
      <section aria-label="Live Signal Stream" className="space-y-4">
        {/* Filter & Search Bar */}
        <div className="bg-white border border-slate-200 rounded-2xl p-3.5 flex flex-col xl:flex-row xl:items-center gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search symbol (e.g. Boom 500, Crash 1000, XAUUSD, V75)"
              aria-label="Filter signals by symbol"
              className="w-full h-11 pl-10 pr-4 rounded-xl bg-[#F3F5F8] border border-slate-200 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#0F3560]"
            />
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <div
              className="flex items-center gap-1 p-1 bg-[#F3F5F8] border border-slate-200 rounded-xl"
              role="group"
              aria-label="Filter by direction"
            >
              {(['ALL', 'BUY', 'SELL'] as SideFilter[]).map((opt) => (
                <button
                  key={opt}
                  type="button"
                  onClick={() => setSideFilter(opt)}
                  className={`min-h-[36px] px-3.5 py-1 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    sideFilter === opt
                      ? 'bg-[#0F3560] text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {opt === 'ALL' ? 'All Sides' : opt === 'BUY' ? 'Buy' : 'Sell'}
                </button>
              ))}
            </div>

            <div
              className="flex items-center gap-1 p-1 bg-[#F3F5F8] border border-slate-200 rounded-xl"
              role="group"
              aria-label="Filter by status"
            >
              {(['ALL', 'OPEN', 'CLOSED'] as StatusFilter[]).map((opt) => (
                <button
                  key={opt}
                  type="button"
                  onClick={() => setStatusFilter(opt)}
                  className={`min-h-[36px] px-3.5 py-1 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    statusFilter === opt
                      ? 'bg-[#0F3560] text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {opt === 'ALL' ? 'All Status' : opt === 'OPEN' ? 'Open' : 'Hits / Closed'}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Loading Skeleton */}
        {loading && signals.length === 0 && (
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4" aria-busy="true">
            {[1, 2, 3, 4].map((card) => (
              <div
                key={card}
                className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4 animate-pulse"
              >
                <div className="flex justify-between">
                  <div className="h-3.5 bg-slate-200 rounded w-28" />
                  <div className="h-3.5 bg-slate-200 rounded w-12" />
                </div>
                <div className="h-6 bg-slate-200 rounded w-44" />
                <div className="grid grid-cols-4 gap-3 pt-2">
                  <div className="h-9 bg-slate-100 rounded" />
                  <div className="h-9 bg-slate-100 rounded" />
                  <div className="h-9 bg-slate-100 rounded" />
                  <div className="h-9 bg-slate-100 rounded" />
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Error State */}
        {error && !loading && (
          <div className="bg-white border border-red-200 rounded-2xl p-6 sm:p-8 text-center">
            <div className="w-12 h-12 rounded-2xl bg-red-50 text-red-600 flex items-center justify-center mx-auto mb-3">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <h2 className="text-base font-display font-bold text-slate-900">
              Unable to load signals feed
            </h2>
            <p className="text-sm text-red-600 mt-1.5 break-words max-w-xl mx-auto">{error}</p>
            <div className="flex flex-wrap items-center justify-center gap-3 mt-5">
              <button
                type="button"
                onClick={onRefresh}
                className="min-h-[44px] px-5 py-2 rounded-xl bg-[#198754] text-white text-sm font-semibold hover:bg-[#157347] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Retry Scan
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

        {/* Signal Ticket Grid */}
        {!error && !(loading && signals.length === 0) && (
          <>
            {filteredSignals.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center space-y-2">
                <p className="text-sm font-semibold text-slate-900">
                  {signals.length === 0
                    ? 'Waiting for high-confluence setups (sideways markets filtered).'
                    : 'No signals match your current filter.'}
                </p>
                <p className="text-xs text-slate-500 max-w-lg mx-auto">
                  {signals.length === 0
                    ? 'The scanner skips choppy noise and emits tickets only when EMA trend, RSI momentum, and closed candles align.'
                    : 'Try clearing the symbol filter or switching back to All Sides.'}
                </p>
                {signals.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      setSideFilter('ALL');
                      setStatusFilter('ALL');
                    }}
                    className="mt-3 min-h-[40px] px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
                  >
                    Reset Filters
                  </button>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 items-start">
                {filteredSignals.map((signal) => {
                  const upperStatus = String(signal.status ?? '').toUpperCase();
                  const isTp1 = upperStatus.includes('TP 1') || upperStatus.includes('TP1');
                  const isTp2 = upperStatus.includes('TP 2') || upperStatus.includes('TP2');
                  const isTpHit = isTp1 || isTp2 || upperStatus.includes('TP HIT');
                  const isSlHit = upperStatus.includes('SL HIT') || upperStatus === 'SL';
                  const isInProfit = upperStatus.includes('IN PROFIT');
                  const upperSide = String(signal.side ?? '').toUpperCase();
                  const isBuy = upperSide.includes('BUY') || upperSide.includes('CALL');
                  const isSending = sendingSignalId === signal.id;

                  const targets = resolveSignalTargets(signal);
                  const tfLabel = formatMt5Timeframe(signal.timeframe);
                  const msgTime = formatTelegramTime(signal.timestamp) || formatRelativeTime(signal.timestamp);
                  const hitLevel = signal.hitLevel || (isTp1 ? 'TP 1' : isTp2 ? 'TP 2' : 'TP 1');
                  const hitPrice = signal.hitPrice ?? (isSlHit ? signal.sl : isTp1 ? targets.tp1 : targets.tp2);
                  const rrRatio = computeRiskReward(signal.entry, signal.sl, targets.tp2);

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
                      className="group bg-white border border-slate-200 hover:border-[#0F3560]/45 rounded-2xl p-5 transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F3560]"
                    >
                      {/* Row 1: Quiet Unboxed Metadata + Direction */}
                      <div className="flex items-center justify-between gap-3 text-xs">
                        <div className="flex items-center gap-1.5 text-slate-500 min-w-0">
                          <span className="truncate">{signal.market || sourceLabel}</span>
                          {tfLabel && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono font-medium text-slate-700">{tfLabel}</span>
                            </>
                          )}
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums shrink-0">{msgTime}</span>
                        </div>

                        <span
                          className={`inline-flex items-center gap-1 font-semibold whitespace-nowrap shrink-0 ${
                            isBuy ? 'text-[#198754]' : 'text-red-600'
                          }`}
                        >
                          {isBuy ? (
                            <ArrowUpRight className="w-3.5 h-3.5" />
                          ) : (
                            <ArrowDownRight className="w-3.5 h-3.5" />
                          )}
                          {formatSideTitle(signal.side)}
                        </span>
                      </div>

                      {/* Row 2: Instrument Title & Outcome State */}
                      <div className="mt-2.5 flex items-baseline justify-between gap-3">
                        <h2 className="text-lg font-display font-bold tracking-tight text-slate-900 truncate">
                          {signal.symbol}
                        </h2>
                        <span
                          className={`text-xs font-semibold whitespace-nowrap shrink-0 ${
                            isTpHit || isInProfit
                              ? 'text-[#198754]'
                              : isSlHit
                              ? 'text-red-600'
                              : 'text-[#0F3560]'
                          }`}
                        >
                          {isTpHit
                            ? `Successful · ${hitLevel} Hit`
                            : isSlHit
                            ? 'Closed · SL Hit'
                            : isInProfit
                            ? 'In Profits 🔥🔥'
                            : 'Active Setup'}
                        </span>
                      </div>

                      {/* Row 3: Architectural Price Ladder */}
                      {isTpHit || isSlHit ? (
                        <div className="mt-4 py-3 border-y border-slate-100 grid grid-cols-2 sm:grid-cols-4 gap-3">
                          <div>
                            <p className="text-[11px] text-slate-500">Outcome</p>
                            <p
                              className={`text-sm font-mono font-semibold mt-0.5 ${
                                isTpHit ? 'text-[#198754]' : 'text-red-600'
                              }`}
                            >
                              {isTpHit ? `${hitLevel} Hit` : 'SL Hit'}
                            </p>
                          </div>
                          <div>
                            <p className="text-[11px] text-slate-500">Hit Price</p>
                            <p className="text-sm font-mono tabular-nums font-semibold text-slate-900 mt-0.5">
                              @ {hitPrice}
                            </p>
                          </div>
                          <div>
                            <p className="text-[11px] text-slate-500">TP 1 / TP 2</p>
                            <p className="text-xs font-mono tabular-nums text-slate-600 mt-1">
                              {targets.tp1} / {targets.tp2}
                            </p>
                          </div>
                          <div>
                            <p className="text-[11px] text-slate-500">SL</p>
                            <p className="text-xs font-mono tabular-nums text-slate-600 mt-1">
                              {signal.sl}
                            </p>
                          </div>
                        </div>
                      ) : (
                        <div className="mt-4 py-3 border-y border-slate-100 grid grid-cols-2 sm:grid-cols-4 gap-3">
                          <div>
                            <p className="text-[11px] text-slate-500">Entry</p>
                            <p className="text-sm font-mono tabular-nums font-semibold text-slate-900 mt-0.5">
                              {signal.entry}
                            </p>
                          </div>
                          <div>
                            <p className="text-[11px] text-slate-500">TP 1</p>
                            <p className="text-sm font-mono tabular-nums font-semibold text-[#198754] mt-0.5">
                              {targets.tp1}
                            </p>
                          </div>
                          <div>
                            <p className="text-[11px] text-slate-500">TP 2</p>
                            <p className="text-sm font-mono tabular-nums font-semibold text-[#198754] mt-0.5">
                              {targets.tp2}
                            </p>
                          </div>
                          <div>
                            <p className="text-[11px] text-slate-500">SL</p>
                            <p className="text-sm font-mono tabular-nums font-semibold text-red-600 mt-0.5">
                              {signal.sl}
                            </p>
                          </div>
                        </div>
                      )}

                      {/* Row 4: Ticket Footer */}
                      <div className="mt-3.5 flex items-center justify-between gap-2">
                        <span className="text-xs font-mono tabular-nums text-slate-500">
                          {rrRatio ? `R:R ${rrRatio}` : 'Tap for Telegram preview'}
                        </span>

                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={(e) => handleQuickCopy(e, signal)}
                            aria-label={`Copy ${signal.symbol} signal`}
                            className="min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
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
                            className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[#0D6EFD]/10 hover:bg-[#0D6EFD] text-[#0D6EFD] hover:text-white disabled:opacity-50 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
                          >
                            <Send className="w-3.5 h-3.5" />
                            {isSending ? 'Sending...' : 'Telegram'}
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </>
        )}
      </section>
    </div>
  );
};
