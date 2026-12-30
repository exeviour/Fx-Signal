import {
  ALLOWED_GRANULARITIES,
  TRACKED_DERIV_SYMBOLS,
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

  const rawAtrMult = Number.parseFloat(getQueryParam(req, 'atrMult', '1.5'));
  const atrMult = Number.isFinite(rawAtrMult) ? Math.min(Math.max(rawAtrMult, 0.5), 5.0) : 1.5;

  const rawRr = Number.parseFloat(getQueryParam(req, 'rr', '2.2'));
  const riskReward = Number.isFinite(rawRr) ? Math.min(Math.max(rawRr, 0.5), 10.0) : 2.2;

  try {
    const seriesList = await fetchDerivCandlesViaWs(TRACKED_DERIV_SYMBOLS, granularity);
    const signals: Array<Record<string, unknown>> = [];

    for (const s of seriesList) {
      if (s.candles.length < 30) continue;
      const candles = s.candles;
      const latest = candles[candles.length - 1];
      const closedCandles = candles.slice(0, -1);

      let trSum = 0;
      for (let i = 1; i < candles.length; i += 1) {
        const cur = candles[i];
        const prev = candles[i - 1];
        trSum += Math.max(
          cur.high - cur.low,
          Math.abs(cur.high - prev.close),
          Math.abs(cur.low - prev.close),
        );
      }
      const atr = Math.max(trSum / Math.max(candles.length - 1, 1), latest.close * 0.0006);

      const candidate = evaluateConfluenceSetup(s.code, closedCandles);
      if (!candidate) continue;

      // Anchor entry to the first closed candle in the current unbroken setup streak
      // so consecutive candles in the same trend do not spawn duplicate new-trade IDs/entries.
      let entrySliceLen = closedCandles.length;
      const maxLookback = Math.min(8, closedCandles.length - 30);
      for (let step = 1; step <= maxLookback; step += 1) {
        const prevCandles = closedCandles.slice(0, closedCandles.length - step);
        const prevCandidate = evaluateConfluenceSetup(s.code, prevCandles);
        if (prevCandidate && prevCandidate.side === candidate.side) {
          entrySliceLen = prevCandles.length;
        } else {
          break;
        }
      }

      const entryBar = closedCandles[entrySliceLen - 1];
      const isBullish = candidate.side === 'BUY';
      const effectiveAtrMult = Math.max(atrMult, 1.4);
      const riskDist = atr * effectiveAtrMult;
      const tp1Dist = riskDist * 1.2;
      const tp2Dist = riskDist * Math.max(riskReward, 2.0);
      const entryNum = entryBar.close;
      const slNum = isBullish ? entryNum - riskDist : entryNum + riskDist;
      const tp1Num = isBullish ? entryNum + tp1Dist : entryNum - tp1Dist;
      const tp2Num = isBullish ? entryNum + tp2Dist : entryNum - tp2Dist;
      const profitTargetNum = isBullish
        ? entryNum + tp1Dist * 0.15
        : entryNum - tp1Dist * 0.15;

      const candlesSinceEntry = candles.filter((c) => c.epoch >= entryBar.epoch);
      const evalCandles = candlesSinceEntry.length > 0 ? candlesSinceEntry : [latest];

      let sawInProfit = false;
      let sawTp1 = false;
      let sawTp2 = false;
      let sawSl = false;
      let eventEpoch = latest.epoch;

      for (const c of evalCandles) {
        const hitSl = isBullish ? c.low <= slNum : c.high >= slNum;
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
        if (hitSl && !sawSl) {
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
        notes: `${candidate.reason} · SL ${effectiveAtrMult.toFixed(1)}x ATR · TP1 1.2R / TP2 ${Math.max(riskReward, 2.0).toFixed(1)}R`,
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
