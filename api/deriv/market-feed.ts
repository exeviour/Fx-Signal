import {
  ALLOWED_GRANULARITIES,
  TRACKED_DERIV_SYMBOLS,
  computeAtr,
  computeRiskTargets,
  evaluateConfluenceSetup,
  fetchDerivCandlesViaWs,
  getQueryParam,
  type ApiReq,
  type ApiRes,
} from '../_lib.ts';

export default async function handler(req: ApiReq, res: ApiRes) {
  const rawGranularity = Number.parseInt(getQueryParam(req, 'granularity', '300'), 10);
  const granularity = ALLOWED_GRANULARITIES.has(rawGranularity) ? rawGranularity : 300;
  const timeframeLabel = ALLOWED_GRANULARITIES.get(granularity) ?? 'M5';

  const rawAtrMult = Number.parseFloat(getQueryParam(req, 'atrMult', '2.0'));
  const atrMult = Number.isFinite(rawAtrMult) ? Math.min(Math.max(rawAtrMult, 1.0), 5.0) : 2.0;

  const rawRr = Number.parseFloat(getQueryParam(req, 'rr', '2.2'));
  const riskReward = Number.isFinite(rawRr) ? Math.min(Math.max(rawRr, 1.0), 10.0) : 2.2;

  try {
    const seriesList = await fetchDerivCandlesViaWs(TRACKED_DERIV_SYMBOLS, granularity);
    const signals: Array<Record<string, unknown>> = [];

    for (const s of seriesList) {
      if (s.candles.length < 36) continue;
      const candles = s.candles;
      const latest = candles[candles.length - 1];
      const closedCandles = candles.slice(0, -1);
      const atr14 = computeAtr(closedCandles, 14);

      const candidate = evaluateConfluenceSetup(s.code, closedCandles);
      if (!candidate) continue;

      // Anchor up to 3 closed candles back so consecutive bars in the same setup keep one stable ID
      // without drifting into stale 40-minute-old prices.
      let entrySliceLen = closedCandles.length;
      const maxLookback = Math.min(3, closedCandles.length - 35);
      for (let step = 1; step <= maxLookback; step += 1) {
        const prevCandles = closedCandles.slice(0, closedCandles.length - step);
        const prevCandidate = evaluateConfluenceSetup(s.code, prevCandles);
        if (prevCandidate && prevCandidate.side === candidate.side) {
          entrySliceLen = prevCandles.length;
        } else {
          break;
        }
      }

      const entryClosedSlice = closedCandles.slice(0, entrySliceLen);
      const entryBar = entryClosedSlice[entryClosedSlice.length - 1];
      const entryNum = entryBar.close;

      // Skip if price already moved too far away from entry bar before signal was picked up
      if (
        entrySliceLen === closedCandles.length &&
        Math.abs(latest.close - entryNum) > atr14 * 1.15
      ) {
        continue;
      }

      const isBullish = candidate.side === 'BUY';
      const { slNum, tp1Num, tp2Num } = computeRiskTargets({
        code: s.code,
        side: candidate.side,
        entryNum,
        closedCandles: entryClosedSlice,
        atr14,
        atrMult,
        riskReward,
      });

      const profitTargetNum = entryNum + (tp1Num - entryNum) * 0.18;
      const candlesSinceEntry = candles.filter((c) => c.epoch >= entryBar.epoch);
      const evalCandles = candlesSinceEntry.length > 0 ? candlesSinceEntry : [latest];

      let sawInProfit = false;
      let sawTp1 = false;
      let sawTp2 = false;
      let sawSl = false;
      let eventEpoch = latest.epoch;

      for (const c of evalCandles) {
        // After TP 1 hits, protect capital by checking breakeven (entryNum) instead of initial SL
        const activeSl = sawTp1 ? entryNum : slNum;
        const hitSl = isBullish ? c.low <= activeSl : c.high >= activeSl;
        const hitTp2 = isBullish ? c.high >= tp2Num : c.low <= tp2Num;
        const hitTp1 = isBullish ? c.high >= tp1Num : c.low <= tp1Num;
        const hitProfit = isBullish ? c.high >= profitTargetNum : c.low <= profitTargetNum;

        if (hitProfit && !sawInProfit) {
          sawInProfit = true;
          eventEpoch = c.epoch;
        }
        if (hitTp1 && !sawTp1) {
          sawTp1 = true;
          eventEpoch = c.epoch;
        }
        if (hitTp2 && !sawTp2) {
          sawTp2 = true;
          eventEpoch = c.epoch;
          break;
        }
        if (hitSl && !sawTp1 && !sawSl) {
          sawSl = true;
          eventEpoch = c.epoch;
          break;
        }
      }

      let status = 'OPEN';
      let hitLevel: string | undefined;
      let hitPrice: string | undefined;

      if (sawTp2) {
        status = 'TP 2 HIT';
        hitLevel = 'TP 2';
        hitPrice = tp2Num.toFixed(s.decimals);
      } else if (sawSl) {
        status = 'SL HIT';
        hitLevel = 'SL';
        hitPrice = slNum.toFixed(s.decimals);
      } else if (sawTp1) {
        status = 'TP 1 HIT';
        hitLevel = 'TP 1';
        hitPrice = tp1Num.toFixed(s.decimals);
      } else if (sawInProfit) {
        status = 'IN PROFITS';
        hitLevel = 'In Profits';
        hitPrice = latest.close.toFixed(s.decimals);
      }

      signals.push({
        id: `deriv-live-${s.code}-${granularity}-${entryBar.epoch}`,
        side: candidate.side,
        symbol: s.symbol,
        entry: entryNum.toFixed(s.decimals),
        sl: slNum.toFixed(s.decimals),
        tp: tp2Num.toFixed(s.decimals),
        tp1: tp1Num.toFixed(s.decimals),
        tp2: tp2Num.toFixed(s.decimals),
        hitLevel,
        hitPrice,
        status,
        market: s.code.startsWith('frx') ? 'Deriv FX & Metals' : 'Deriv Synthetics',
        timeframe: timeframeLabel,
        timestamp: new Date(eventEpoch * 1000).toISOString(),
        notes: `${candidate.reason} · Swing SL · TP1 0.9R / TP2 1.7R`,
      });
    }

    res.status(200).json({
      signals,
      fetchedAt: new Date().toISOString(),
      source: 'deriv-live-ws',
    });
  } catch (err) {
    res.status(502).json({
      error: err instanceof Error ? err.message : 'Unable to fetch live Deriv market feed.',
    });
  }
}
