// 비트코인 매매 전략 5종 백테스트 엔진
// 연구 문서의 공통 조건을 그대로 따릅니다.
//  - 현물, 롱 온리, 초기 자본 10,000달러
//  - 당일 종가로 신호 판단, 익일 시가에 체결
//  - 체결당 수수료 0.10%, 슬리피지 0.05%
//  - 최대낙폭은 직전 최고 자산 대비 (최고치 하한은 초기 자본)
// 브라우저(window.Backtest)와 Node(require) 양쪽에서 동작합니다.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.Backtest = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const INITIAL_CAPITAL = 10000;
  const FEE = 0.001;
  const SLIPPAGE = 0.0005;

  // ---------- 지표 ----------
  function sma(src, n) {
    const out = new Array(src.length).fill(NaN);
    let sum = 0;
    for (let i = 0; i < src.length; i++) {
      sum += src[i];
      if (i >= n) sum -= src[i - n];
      if (i >= n - 1) out[i] = sum / n;
    }
    return out;
  }

  function ema(src, n) {
    const out = new Array(src.length).fill(NaN);
    const k = 2 / (n + 1);
    for (let i = 0; i < src.length; i++) {
      out[i] = i === 0 ? src[0] : src[i] * k + out[i - 1] * (1 - k);
    }
    return out;
  }

  // 표본 표준편차 (pandas rolling().std() 기본값과 동일, ddof=1)
  function rollingStd(src, n) {
    const out = new Array(src.length).fill(NaN);
    for (let i = n - 1; i < src.length; i++) {
      let mean = 0;
      for (let j = i - n + 1; j <= i; j++) mean += src[j];
      mean /= n;
      let ss = 0;
      for (let j = i - n + 1; j <= i; j++) ss += (src[j] - mean) ** 2;
      out[i] = Math.sqrt(ss / (n - 1));
    }
    return out;
  }

  // i일 기준 "직전 n일"(i-n ~ i-1)의 최고/최저
  function priorMax(src, n) {
    const out = new Array(src.length).fill(NaN);
    for (let i = n; i < src.length; i++) {
      let m = -Infinity;
      for (let j = i - n; j < i; j++) if (src[j] > m) m = src[j];
      out[i] = m;
    }
    return out;
  }

  function priorMin(src, n) {
    const out = new Array(src.length).fill(NaN);
    for (let i = n; i < src.length; i++) {
      let m = Infinity;
      for (let j = i - n; j < i; j++) if (src[j] < m) m = src[j];
      out[i] = m;
    }
    return out;
  }

  function atr(h, l, c, n) {
    const tr = h.map((hi, i) =>
      i === 0 ? hi - l[i] : Math.max(hi - l[i], Math.abs(hi - c[i - 1]), Math.abs(l[i] - c[i - 1]))
    );
    return sma(tr, n);
  }

  // 다음 날 신호에 쓰일 "오늘 포함 최근 n일" 최고/최저 (현재 기준선 표시용)
  function lastMax(src, i, n) {
    let m = -Infinity;
    for (let j = i - n + 1; j <= i; j++) if (src[j] > m) m = src[j];
    return m;
  }
  function lastMin(src, i, n) {
    let m = Infinity;
    for (let j = i - n + 1; j <= i; j++) if (src[j] < m) m = src[j];
    return m;
  }

  // ---------- 데이터 ----------
  function prepare(raw) {
    const rows = raw.rows || raw;
    const d = {
      date: rows.map((r) => r[0]),
      o: rows.map((r) => r[1]),
      h: rows.map((r) => r[2]),
      l: rows.map((r) => r[3]),
      c: rows.map((r) => r[4]),
    };
    const { h, l, c } = d;
    d.ind = {
      dcHigh28: priorMax(h, 28),
      dcLow20: priorMin(l, 20),
      ttHigh30: priorMax(h, 30),
      atr20: atr(h, l, c, 20),
      ema5: ema(c, 5),
      ema30: ema(c, 30),
      sma20: sma(c, 20),
      sma10: sma(c, 10),
      std10: rollingStd(c, 10),
      sma200: sma(c, 200),
    };
    return d;
  }

  // ---------- 전략 정의 ----------
  // signal(d, i, pos) → "buy" | "sell" | null  (pos: 현재 포지션 정보)
  const STRATEGIES = {
    donchian: {
      name: "돈치안 채널 돌파",
      short: "돈치안 28/20",
      en: "Donchian Channel Breakout",
      family: "추세추종 · 채널 돌파",
      signal(d, i, pos) {
        const { dcHigh28, dcLow20 } = d.ind;
        if (!pos.qty && d.c[i] > dcHigh28[i]) return "buy";
        if (pos.qty && d.c[i] < dcLow20[i]) return "sell";
        return null;
      },
      levels(d, i, pos) {
        return [
          { label: "매수 기준 (28일 최고가)", value: lastMax(d.h, i, 28) },
          { label: "매도 기준 (20일 최저가)", value: lastMin(d.l, i, 20) },
        ];
      },
    },
    turtle: {
      name: "터틀 트레이딩 시스템",
      short: "터틀 30/20",
      en: "Turtle Trading System",
      family: "추세추종 · 채널 돌파",
      turtle: true,
      levels(d, i, pos) {
        const out = [
          { label: "매수 기준 (30일 최고가)", value: lastMax(d.h, i, 30) },
          { label: "매도 기준 (20일 최저가)", value: lastMin(d.l, i, 20) },
        ];
        if (pos.qty) {
          out.push({ label: "손절 (마지막 매수가 − 2N)", value: pos.lastBuy - 2 * pos.n });
          if (pos.units < 4) out.push({ label: "추가 매수 (+0.5N)", value: pos.lastBuy + 0.5 * pos.n });
        } else {
          out.push({ label: "N (20일 ATR)", value: d.ind.atr20[i] });
        }
        return out;
      },
    },
    ema: {
      name: "이동평균 교차",
      short: "EMA 5/30",
      en: "Moving Average Crossover",
      family: "추세추종 · 이동평균",
      signal(d, i, pos) {
        const { ema5, ema30 } = d.ind;
        if (!pos.qty && ema5[i] > ema30[i]) return "buy";
        if (pos.qty && ema5[i] < ema30[i]) return "sell";
        return null;
      },
      levels(d, i) {
        return [
          { label: "EMA 5", value: d.ind.ema5[i] },
          { label: "EMA 30", value: d.ind.ema30[i] },
        ];
      },
    },
    pricema: {
      name: "가격-이동평균 교차",
      short: "SMA20 ±2%",
      en: "Price–Moving Average Crossover",
      family: "추세추종 · 이동평균",
      signal(d, i, pos) {
        const m = d.ind.sma20[i];
        if (!pos.qty && d.c[i] > m * 1.02) return "buy";
        if (pos.qty && d.c[i] < m * 0.98) return "sell";
        return null;
      },
      levels(d, i) {
        const m = d.ind.sma20[i];
        return [
          { label: "매수 기준 (SMA20 × 1.02)", value: m * 1.02 },
          { label: "매도 기준 (SMA20 × 0.98)", value: m * 0.98 },
        ];
      },
    },
    bollinger: {
      name: "볼린저 밴드 평균회귀",
      short: "볼린저 10일·1σ",
      en: "Bollinger Bands Mean Reversion",
      family: "평균회귀",
      signal(d, i, pos) {
        const { sma10, std10, sma200 } = d.ind;
        const lower = sma10[i] - std10[i];
        if (!pos.qty && d.c[i] > sma200[i] && d.c[i] < lower) return "buy";
        if (pos.qty && (d.c[i] > sma10[i] || i - pos.entryIdx >= 30)) return "sell";
        return null;
      },
      levels(d, i, pos) {
        const { sma10, std10, sma200 } = d.ind;
        const out = [
          { label: "매수 기준 (하단 밴드)", value: sma10[i] - std10[i] },
          { label: "매도 기준 (중심선 SMA10)", value: sma10[i] },
          { label: "추세 필터 (SMA200)", value: sma200[i] },
        ];
        if (pos.qty) out.push({ label: "시간 손절까지", value: Math.max(0, 30 - (i - pos.entryIdx)), unit: "일" });
        return out;
      },
    },
  };

  // ---------- 시뮬레이션 ----------
  function indexOfDate(d, date, after) {
    if (after) {
      for (let i = 0; i < d.date.length; i++) if (d.date[i] >= date) return i;
      return d.date.length - 1;
    }
    for (let i = d.date.length - 1; i >= 0; i--) if (d.date[i] <= date) return i;
    return 0;
  }

  function run(d, key, opts) {
    const st = STRATEGIES[key];
    const start = indexOfDate(d, (opts && opts.start) || "2018-01-01", true);
    const end = indexOfDate(d, (opts && opts.end) || "9999-12-31", false);

    let cash = INITIAL_CAPITAL;
    const pos = { qty: 0, units: 0, lastBuy: 0, n: 0, entryIdx: -1, cost: 0 };
    let pending = null; // { type: "buy"|"sell"|"add", qty? }
    const equity = [];
    const markers = [];
    const trades = [];
    let exposed = 0;

    function buy(i, qtyWanted) {
      const px = d.o[i] * (1 + SLIPPAGE);
      const maxQty = cash / (px * (1 + FEE));
      const qty = qtyWanted == null ? maxQty : Math.min(qtyWanted, maxQty);
      if (qty <= 0) return false;
      const spend = qty * px * (1 + FEE);
      cash -= spend;
      if (!pos.qty) pos.entryIdx = i;
      pos.qty += qty;
      pos.cost += spend;
      pos.lastBuy = px;
      return px;
    }

    function sell(i, px) {
      px = px || d.o[i] * (1 - SLIPPAGE);
      const proceeds = pos.qty * px * (1 - FEE);
      cash += proceeds;
      trades.push({
        entryDate: d.date[pos.entryIdx],
        exitDate: d.date[i],
        pnl: proceeds - pos.cost,
        ret: proceeds / pos.cost - 1,
        days: i - pos.entryIdx,
      });
      Object.assign(pos, { qty: 0, units: 0, lastBuy: 0, n: 0, entryIdx: -1, cost: 0 });
    }

    for (let i = start; i <= end; i++) {
      // 1) 전일 신호를 오늘 시가에 체결
      if (pending) {
        if (pending.type === "sell" && pos.qty) {
          sell(i);
          markers.push({ date: d.date[i], type: "sell", price: d.o[i] });
        } else if (pending.type === "buy" && !pos.qty) {
          const px = buy(i, pending.qty);
          if (px) {
            pos.units = 1;
            if (pending.n) pos.n = pending.n;
            markers.push({ date: d.date[i], type: "buy", price: d.o[i] });
          }
        } else if (pending.type === "add" && pos.qty) {
          const px = buy(i, pending.qty);
          if (px) {
            pos.units += 1;
            markers.push({ date: d.date[i], type: "add", price: d.o[i] });
          }
        }
        pending = null;
      }

      // 2) 종가 기준 평가
      const value = cash + pos.qty * d.c[i];
      equity.push({ date: d.date[i], value });
      if (pos.qty) exposed++;

      // 3) 종가로 다음 날 신호 판단
      if (i === end) break;
      if (st.turtle) {
        const n = d.ind.atr20[i];
        if (!pos.qty) {
          if (d.c[i] > d.ind.ttHigh30[i] && n > 0) pending = { type: "buy", qty: (value * 0.03) / n, n };
        } else if (d.c[i] < d.ind.dcLow20[i] || d.c[i] <= pos.lastBuy - 2 * pos.n) {
          pending = { type: "sell" };
        } else if (pos.units < 4 && d.c[i] >= pos.lastBuy + 0.5 * pos.n) {
          pending = { type: "add", qty: (value * 0.03) / pos.n };
        }
      } else {
        const s = st.signal(d, i, pos);
        if (s) pending = { type: s };
      }
    }

    // 끝까지 보유 중인 포지션은 마지막 종가로 평가해 통계에 포함
    const openTrade = pos.qty
      ? {
          entryDate: d.date[pos.entryIdx],
          exitDate: null,
          pnl: pos.qty * d.c[end] * (1 - FEE) - pos.cost,
          ret: (pos.qty * d.c[end] * (1 - FEE)) / pos.cost - 1,
          days: end - pos.entryIdx,
        }
      : null;

    return {
      key,
      start: d.date[start],
      end: d.date[end],
      equity,
      markers,
      trades,
      openTrade,
      stats: stats(equity, openTrade ? trades.concat(openTrade) : trades, exposed),
      state: {
        holding: pos.qty > 0,
        units: pos.units,
        entryDate: pos.qty ? d.date[pos.entryIdx] : null,
        entryPrice: pos.qty ? pos.lastBuy : null,
        pending: pending ? pending.type : null,
        levels: st.levels(d, end, pos),
        close: d.c[end],
        date: d.date[end],
      },
    };
  }

  function buyHold(d, opts) {
    const start = indexOfDate(d, (opts && opts.start) || "2018-01-01", true);
    const end = indexOfDate(d, (opts && opts.end) || "9999-12-31", false);
    const px = d.o[start] * (1 + SLIPPAGE);
    const qty = INITIAL_CAPITAL / (px * (1 + FEE));
    const equity = [];
    for (let i = start; i <= end; i++) equity.push({ date: d.date[i], value: qty * d.c[i] });
    return { equity, stats: stats(equity, [], equity.length) };
  }

  function stats(equity, trades, exposed) {
    const first = equity[0], last = equity[equity.length - 1];
    const days = (Date.parse(last.date) - Date.parse(first.date)) / 86400000 || 1;
    const cagr = Math.pow(last.value / INITIAL_CAPITAL, 365 / days) - 1;

    let peak = INITIAL_CAPITAL, mdd = 0;
    const rets = [];
    for (let i = 0; i < equity.length; i++) {
      const v = equity[i].value;
      if (v > peak) peak = v;
      mdd = Math.min(mdd, v / peak - 1);
      if (i > 0) rets.push(v / equity[i - 1].value - 1);
    }
    const mean = rets.reduce((a, b) => a + b, 0) / (rets.length || 1);
    const sd = Math.sqrt(rets.reduce((a, b) => a + (b - mean) ** 2, 0) / ((rets.length - 1) || 1));
    const sharpe = sd ? (mean / sd) * Math.sqrt(365) : 0;

    const wins = trades.filter((t) => t.pnl > 0);
    const grossWin = wins.reduce((a, t) => a + t.pnl, 0);
    const grossLoss = -trades.filter((t) => t.pnl <= 0).reduce((a, t) => a + t.pnl, 0);

    return {
      totalReturn: last.value / INITIAL_CAPITAL - 1,
      cagr,
      mdd,
      sharpe,
      calmar: mdd ? cagr / Math.abs(mdd) : 0,
      trades: trades.length,
      winRate: trades.length ? wins.length / trades.length : NaN,
      profitFactor: grossLoss ? grossWin / grossLoss : NaN,
      avgDays: trades.length ? trades.reduce((a, t) => a + t.days, 0) / trades.length : NaN,
      exposure: exposed / equity.length,
      finalValue: last.value,
    };
  }

  return { INITIAL_CAPITAL, STRATEGIES, prepare, run, buyHold };
});
