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
        className="bg-[#11151D] border border-[#1E2533] rounded-2xl p-5 space-y-5 lg:sticky lg:top-22"
      >
        <div className="space-y-1">
          <div className="flex items-center justify-between gap-2 text-xs text-[#8B95A7]">
            <span>{sourceLabel}</span>
            <span className="tabular-nums">
              {lastFetchedAt ? formatRelativeTime(lastFetchedAt) : 'Syncing...'}
            </span>
          </div>
          <h1 className="text-xl font-display font-bold tracking-tight text-[#F4F1EA]">
            Scanner Engine
          </h1>
        </div>

        {/* Source Switcher */}
        <div className="space-y-2">
          <p className="text-xs font-medium text-[#8B95A7]">Feed Source</p>
          <div className="grid grid-cols-2 gap-1.5 p-1 bg-[#090B0F] border border-[#1E2533] rounded-xl">
            <button
              type="button"
              onClick={onLoadDerivFeed}
              disabled={loading}
              className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                feedMode === 'deriv'
                  ? 'bg-[#D4A853] text-[#090B0F]'
                  : 'text-[#8B95A7] hover:text-[#F4F1EA]'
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
                  ? 'bg-[#D4A853] text-[#090B0F]'
                  : 'text-[#8B95A7] hover:text-[#F4F1EA]'
              }`}
            >
              Sample MT5
            </button>
          </div>
        </div>

        {/* MT5 Timeframe Matrix */}
        <div className="space-y-2">
          <p className="text-xs font-medium text-[#8B95A7]">Candle Timeframe</p>
          <div
            className="grid grid-cols-3 gap-1.5 p-1 bg-[#090B0F] border border-[#1E2533] rounded-xl"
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
                    ? 'bg-[#D4A853] text-[#090B0F]'
                    : 'text-[#8B95A7] hover:text-[#F4F1EA]'
                }`}
              >
                {tf.label}
              </button>
            ))}
          </div>
        </div>

        {/* Auto-Send Switch */}
        <div className="pt-4 border-t border-[#1E2533] flex items-center justify-between gap-3">
          <div>
            <p className="text-sm font-medium text-[#F4F1EA]">Auto-Telegram</p>
            <p className="text-xs text-[#8B95A7]">New setups &amp; TP/SL hits</p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={scanner.autoSendTelegram}
            aria-label="Toggle automatic Telegram alerts"
            onClick={() => onToggleAutoSend(!scanner.autoSendTelegram)}
            className={`relative w-12 h-7 rounded-full transition-colors shrink-0 cursor-pointer ${
              scanner.autoSendTelegram ? 'bg-[#D4A853]' : 'bg-[#232A38]'
            }`}
          >
            <span
              className={`block w-5 h-5 rounded-full bg-[#090B0F] transition-transform duration-150 ${
                scanner.autoSendTelegram ? 'translate-x-6' : 'translate-x-1'
              }`}
            />
          </button>
        </div>

        {/* Session Ledger */}
        {!error && (
          <div className="divide-y divide-[#1E2533] border-y border-[#1E2533] text-xs">
            <div className="py-2.5 flex items-center justify-between">
              <span className="text-[#8B95A7]">Active / Total</span>
              <span className="font-mono tabular-nums font-semibold text-[#F4F1EA]">
                {stats.openCount} / {stats.total}
              </span>
            </div>
            <div className="py-2.5 flex items-center justify-between">
              <span className="text-[#8B95A7]">Buy / Sell</span>
              <span className="font-mono tabular-nums font-semibold">
                <span className="text-[#22C55E]">{stats.buyCount}</span>
                <span className="text-[#566175] mx-1">/</span>
                <span className="text-[#EF4444]">{stats.sellCount}</span>
              </span>
            </div>
            {autoStatus && (
              <>
                <div className="py-2.5 flex items-center justify-between">
                  <span className="text-[#8B95A7]">Alerts Sent</span>
                  <span className="font-mono tabular-nums font-semibold text-[#D4A853]">
                    {autoStatus.alertsSentCount}
                  </span>
                </div>
                <div className="py-2.5 flex items-center justify-between">
                  <span className="text-[#8B95A7]">TP / SL Outcomes</span>
                  <span className="font-mono tabular-nums font-semibold">
                    <span className="text-[#22C55E]">{autoStatus.tpHitsCount ?? 0} TP</span>
                    <span className="text-[#566175] mx-1">·</span>
                    <span className="text-[#EF4444]">{autoStatus.slHitsCount ?? 0} SL</span>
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
            className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-[#D4A853] text-[#090B0F] text-sm font-semibold hover:bg-[#E2BA6B] disabled:opacity-45 transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            {loading ? 'Scanning Markets...' : 'Scan Markets Now'}
          </button>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => onBroadcastTelegram(filteredSignals)}
              disabled={broadcastingTelegram || filteredSignals.length === 0}
              className="min-h-[42px] px-3 py-2 rounded-xl border border-[#2A3346] bg-[#161B26] hover:border-[#D4A853]/70 disabled:opacity-45 text-xs font-semibold text-[#F4F1EA] transition-colors inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <Send className="w-3.5 h-3.5 text-[#D4A853]" />
              {broadcastingTelegram ? 'Sending...' : 'Push Filtered'}
            </button>

            <button
              type="button"
              onClick={onTestTelegram}
              disabled={testingTelegram}
              className="min-h-[42px] px-3 py-2 rounded-xl border border-[#2A3346] bg-[#161B26] hover:border-[#D4A853]/70 disabled:opacity-45 text-xs font-semibold text-[#9AA4B8] hover:text-[#F4F1EA] transition-colors whitespace-nowrap cursor-pointer"
            >
              {testingTelegram ? 'Testing...' : 'Test Bot'}
            </button>
          </div>
        </div>
      </aside>

      {/* Main Signal Stream */}
      <section aria-label="Live Signal Stream" className="space-y-4">
        {/* Filter & Search Bar */}
        <div className="bg-[#11151D] border border-[#1E2533] rounded-2xl p-3.5 flex flex-col xl:flex-row xl:items-center gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[#6B768B] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search symbol (e.g. Boom 500, Crash 1000, XAUUSD, V75)"
              aria-label="Filter signals by symbol"
              className="w-full h-11 pl-10 pr-4 rounded-xl bg-[#090B0F] border border-[#1E2533] text-sm text-[#F4F1EA] placeholder:text-[#6B768B] focus:outline-none focus:border-[#D4A853]"
            />
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <div
              className="flex items-center gap-1 p-1 bg-[#090B0F] border border-[#1E2533] rounded-xl"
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
                      ? 'bg-[#D4A853] text-[#090B0F]'
                      : 'text-[#8B95A7] hover:text-[#F4F1EA]'
                  }`}
                >
                  {opt === 'ALL' ? 'All Sides' : opt === 'BUY' ? 'Buy' : 'Sell'}
                </button>
              ))}
            </div>

            <div
              className="flex items-center gap-1 p-1 bg-[#090B0F] border border-[#1E2533] rounded-xl"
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
                      ? 'bg-[#1F2737] text-[#F4F1EA]'
                      : 'text-[#8B95A7] hover:text-[#F4F1EA]'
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
                className="bg-[#11151D] border border-[#1E2533] rounded-2xl p-5 space-y-4 animate-pulse"
              >
                <div className="flex justify-between">
                  <div className="h-3.5 bg-[#1E2533] rounded w-28" />
                  <div className="h-3.5 bg-[#1E2533] rounded w-12" />
                </div>
                <div className="h-6 bg-[#1E2533] rounded w-44" />
                <div className="grid grid-cols-4 gap-3 pt-2">
                  <div className="h-9 bg-[#1E2533] rounded" />
                  <div className="h-9 bg-[#1E2533] rounded" />
                  <div className="h-9 bg-[#1E2533] rounded" />
                  <div className="h-9 bg-[#1E2533] rounded" />
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Error State */}
        {error && !loading && (
          <div className="bg-[#11151D] border border-[#EF4444]/40 rounded-2xl p-6 sm:p-8 text-center">
            <div className="w-12 h-12 rounded-2xl bg-[#EF4444]/10 text-[#EF4444] flex items-center justify-center mx-auto mb-3">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <h2 className="text-base font-display font-bold text-[#F4F1EA]">
              Unable to load signals feed
            </h2>
            <p className="text-sm text-[#FCA5A5] mt-1.5 break-words max-w-xl mx-auto">{error}</p>
            <div className="flex flex-wrap items-center justify-center gap-3 mt-5">
              <button
                type="button"
                onClick={onRefresh}
                className="min-h-[44px] px-5 py-2 rounded-xl bg-[#D4A853] text-[#090B0F] text-sm font-semibold hover:bg-[#E2BA6B] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Retry Scan
              </button>
              <button
                type="button"
                onClick={onLoadSampleFeed}
                className="min-h-[44px] px-5 py-2 rounded-xl border border-[#2A3346] bg-[#161B26] text-[#F4F1EA] text-sm font-semibold hover:border-[#D4A853] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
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
              <div className="bg-[#11151D] border border-[#1E2533] rounded-2xl p-8 text-center space-y-2">
                <p className="text-sm font-semibold text-[#F4F1EA]">
                  {signals.length === 0
                    ? 'Waiting for high-confluence setups (sideways markets filtered).'
                    : 'No signals match your current filter.'}
                </p>
                <p className="text-xs text-[#8B95A7] max-w-lg mx-auto">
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
                    className="mt-3 min-h-[40px] px-4 py-2 rounded-xl border border-[#2A3346] text-xs font-semibold text-[#F4F1EA] hover:border-[#D4A853] transition-colors cursor-pointer"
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
                      className="group bg-[#11151D] border border-[#1E2533] hover:border-[#344057] rounded-2xl p-5 transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4A853]"
                    >
                      {/* Row 1: Quiet Unboxed Metadata + Direction */}
                      <div className="flex items-center justify-between gap-3 text-xs">
                        <div className="flex items-center gap-1.5 text-[#8B95A7] min-w-0">
                          <span className="truncate">{signal.market || sourceLabel}</span>
                          {tfLabel && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono text-[#CBD5E1]">{tfLabel}</span>
                            </>
                          )}
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums shrink-0">{msgTime}</span>
                        </div>

                        <span
                          className={`inline-flex items-center gap-1 font-semibold whitespace-nowrap shrink-0 ${
                            isBuy ? 'text-[#22C55E]' : 'text-[#EF4444]'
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
                        <h2 className="text-lg font-display font-bold tracking-tight text-[#F4F1EA] truncate">
                          {signal.symbol}
                        </h2>
                        <span
                          className={`text-xs font-semibold whitespace-nowrap shrink-0 ${
                            isTpHit
                              ? 'text-[#22C55E]'
                              : isSlHit
                              ? 'text-[#EF4444]'
                              : 'text-[#D4A853]'
                          }`}
                        >
                          {isTpHit
                            ? `Successful · ${hitLevel} Hit`
                            : isSlHit
                            ? 'Closed · SL Hit'
                            : 'Active Setup'}
                        </span>
                      </div>

                      {/* Row 3: Architectural Price Ladder */}
                      {isTpHit || isSlHit ? (
                        <div className="mt-4 py-3 border-y border-[#1E2533] grid grid-cols-2 sm:grid-cols-4 gap-3">
                          <div>
                            <p className="text-[11px] text-[#8B95A7]">Outcome</p>
                            <p
                              className={`text-sm font-mono font-semibold mt-0.5 ${
                                isTpHit ? 'text-[#22C55E]' : 'text-[#EF4444]'
                              }`}
                            >
                              {isTpHit ? `${hitLevel} Hit` : 'SL Hit'}
                            </p>
                          </div>
                          <div>
                            <p className="text-[11px] text-[#8B95A7]">Hit Price</p>
                            <p className="text-sm font-mono tabular-nums font-semibold text-[#F4F1EA] mt-0.5">
                              @ {hitPrice}
                            </p>
                          </div>
                          <div>
                            <p className="text-[11px] text-[#8B95A7]">TP 1 / TP 2</p>
                            <p className="text-xs font-mono tabular-nums text-[#9AA4B8] mt-1">
                              {targets.tp1} / {targets.tp2}
                            </p>
                          </div>
                          <div>
                            <p className="text-[11px] text-[#8B95A7]">SL</p>
                            <p className="text-xs font-mono tabular-nums text-[#9AA4B8] mt-1">
                              {signal.sl}
                            </p>
                          </div>
                        </div>
                      ) : (
                        <div className="mt-4 py-3 border-y border-[#1E2533] grid grid-cols-2 sm:grid-cols-4 gap-3">
                          <div>
                            <p className="text-[11px] text-[#8B95A7]">Entry</p>
                            <p className="text-sm font-mono tabular-nums font-semibold text-[#F4F1EA] mt-0.5">
                              {signal.entry}
                            </p>
                          </div>
                          <div>
                            <p className="text-[11px] text-[#8B95A7]">TP 1</p>
                            <p className="text-sm font-mono tabular-nums font-semibold text-[#22C55E] mt-0.5">
                              {targets.tp1}
                            </p>
                          </div>
                          <div>
                            <p className="text-[11px] text-[#8B95A7]">TP 2</p>
                            <p className="text-sm font-mono tabular-nums font-semibold text-[#22C55E] mt-0.5">
                              {targets.tp2}
                            </p>
                          </div>
                          <div>
                            <p className="text-[11px] text-[#8B95A7]">SL</p>
                            <p className="text-sm font-mono tabular-nums font-semibold text-[#EF4444] mt-0.5">
                              {signal.sl}
                            </p>
                          </div>
                        </div>
                      )}

                      {/* Row 4: Ticket Footer */}
                      <div className="mt-3.5 flex items-center justify-between gap-2">
                        <span className="text-xs font-mono tabular-nums text-[#8B95A7]">
                          {rrRatio ? `R:R ${rrRatio}` : 'Tap for Telegram preview'}
                        </span>

                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={(e) => handleQuickCopy(e, signal)}
                            aria-label={`Copy ${signal.symbol} signal`}
                            className="min-h-[38px] px-3 py-1.5 rounded-xl border border-[#232A38] bg-[#161B26] hover:border-[#3B4760] text-[#CBD5E1] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
                          >
                            {copiedId === signal.id ? (
                              <>
                                <Check className="w-3.5 h-3.5 text-[#22C55E]" />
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
                            className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[#D4A853]/15 border border-[#D4A853]/35 hover:bg-[#D4A853] hover:text-[#090B0F] text-[#D4A853] disabled:opacity-45 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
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
