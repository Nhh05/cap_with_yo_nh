(function () {
  "use strict";

  const S = Backtest.STRATEGIES;
  const R = window.REPORT;
  const KEYS = ["donchian", "turtle", "ema", "pricema", "bollinger"];
  const PERIODS = {
    is: { start: "2018-01-01", end: "2021-12-31", label: "개발 구간 2018.01~2021.12" },
    oos: { start: "2022-01-01", end: "2026-10-31", label: "검증 구간 2022.01~2026.10" },
    all: { start: "2018-01-01", end: "9999-12-31", label: "2018.01~최근" },
  };
  const state = { key: "ema", period: "oos" };

  const $ = (id) => document.getElementById(id);
  const usd = (v) => "$" + Math.round(v).toLocaleString("en-US");
  const pct = (v, d = 1) => (v > 0 ? "+" : v < 0 ? "−" : "") + Math.abs(v * 100).toFixed(d) + "%";
  const num = (v, d = 2) => (v < 0 ? "−" : "") + Math.abs(v).toFixed(d);
  const nameOf = (key) => (S[key] ? S[key].name : "단순 보유");
  const fmtDate = (s) => s.replace(/-/g, ".");

  // ---------- 데이터 ----------
  const data = Backtest.prepare(window.BTC_DAILY);
  const lastIdx = data.date.length - 1;
  const lastClose = data.c[lastIdx], prevClose = data.c[lastIdx - 1];
  $("metric-price").textContent = usd(lastClose);
  const chg = lastClose / prevClose - 1;
  $("metric-price-note").innerHTML = `${fmtDate(data.date[lastIdx])} 종가 · 전일 대비 <span class="${chg >= 0 ? "positive" : "negative"}">${pct(chg, 2)}</span>`;
  $("nav-date").textContent = `${fmtDate(data.date[lastIdx])} 기준`;
  $("data-source").textContent = `데이터: ${window.BTC_DAILY.source} 일봉 · ${data.date[0].slice(0, 4)}~${fmtDate(data.date[lastIdx])}`;

  // ---------- 전략 선택 칩 ----------
  const chips = $("strategy-chips");
  KEYS.forEach((key) => {
    const b = document.createElement("button");
    b.className = "chip";
    b.setAttribute("role", "tab");
    b.dataset.key = key;
    b.textContent = S[key].short;
    b.title = S[key].name;
    b.addEventListener("click", () => select(key));
    chips.appendChild(b);
  });
  document.querySelectorAll("#period-tabs button").forEach((b) =>
    b.addEventListener("click", () => {
      state.period = b.dataset.period;
      document.querySelectorAll("#period-tabs button").forEach((x) => x.classList.toggle("active", x === b));
      renderChart();
    })
  );

  // ---------- 차트 ----------
  const LC = window.LightweightCharts;
  let priceChart, equityChart, candle, stratLine, holdLine;
  const baseOpts = {
    autoSize: true,
    layout: { background: { color: "#fffefa" }, textColor: "#78827a", fontFamily: "Segoe UI, Malgun Gothic, sans-serif", fontSize: 10 },
    grid: { vertLines: { color: "#eef1ea" }, horzLines: { color: "#eef1ea" } },
    rightPriceScale: { borderColor: "#e3e8df" },
    timeScale: { borderColor: "#e3e8df" },
    crosshair: { mode: 0 },
    localization: { locale: "ko-KR", dateFormat: "yyyy.MM.dd" },
  };

  if (LC) {
    priceChart = LC.createChart($("price-chart"), baseOpts);
    candle = priceChart.addCandlestickSeries({
      upColor: "#d1414b", downColor: "#3b6fc9", borderVisible: false,
      wickUpColor: "#d1414b", wickDownColor: "#3b6fc9",
      priceFormat: { type: "price", precision: 0, minMove: 1 },
    });
    equityChart = LC.createChart($("equity-chart"), {
      ...baseOpts,
      rightPriceScale: { borderColor: "#e3e8df", mode: LC.PriceScaleMode.Logarithmic },
    });
    holdLine = equityChart.addLineSeries({ color: "#a3aba5", lineWidth: 1, priceLineVisible: false, lastValueVisible: false, priceFormat: { type: "price", precision: 0, minMove: 1 } });
    stratLine = equityChart.addLineSeries({ color: "#266d4d", lineWidth: 2, priceLineVisible: false, priceFormat: { type: "price", precision: 0, minMove: 1 } });

    // 두 차트의 시간축 동기화
    let syncing = false;
    const link = (a, b) =>
      a.timeScale().subscribeVisibleLogicalRangeChange((r) => {
        if (syncing || !r) return;
        syncing = true;
        b.timeScale().setVisibleLogicalRange(r);
        syncing = false;
      });
    link(priceChart, equityChart);
    link(equityChart, priceChart);
  } else {
    $("price-chart").innerHTML = '<p class="fine" style="padding:16px">차트 라이브러리를 불러오지 못했습니다. 인터넷 연결을 확인하세요.</p>';
    $("equity-chart").style.display = "none";
  }

  function renderChart() {
    const p = PERIODS[state.period];
    const res = Backtest.run(data, state.key, p);
    const bh = Backtest.buyHold(data, p);

    if (LC) {
      const from = data.date.indexOf(res.start), to = data.date.indexOf(res.end);
      const bars = [];
      for (let i = from; i <= to; i++) bars.push({ time: data.date[i], open: data.o[i], high: data.h[i], low: data.l[i], close: data.c[i] });
      candle.setData(bars);
      candle.setMarkers(
        res.markers.map((m) => ({
          time: m.date,
          position: m.type === "sell" ? "aboveBar" : "belowBar",
          shape: m.type === "sell" ? "arrowDown" : "arrowUp",
          color: m.type === "sell" ? "#bd5c47" : m.type === "add" ? "#d79b42" : "#266d4d",
          size: 0.6,
        }))
      );
      stratLine.setData(res.equity.map((e) => ({ time: e.date, value: e.value })));
      holdLine.setData(bh.equity.map((e) => ({ time: e.date, value: e.value })));
      priceChart.timeScale().fitContent();
      equityChart.timeScale().fitContent();
    }

    const s = res.stats, b = bh.stats;
    const cell = (label, value, cls, note) =>
      `<div class="sim-stat"><span>${label}</span><strong class="${cls || ""}">${value}</strong>${note ? `<em>${note}</em>` : ""}</div>`;
    $("sim-stats").innerHTML =
      cell("연평균 수익률", pct(s.cagr), s.cagr >= 0 ? "positive" : "negative", `보유 ${pct(b.cagr)}`) +
      cell("최대낙폭", pct(s.mdd), "negative", `보유 ${pct(b.mdd)}`) +
      cell("칼마 비율", num(s.calmar), "", `보유 ${num(b.calmar)}`) +
      cell("최종 자산", usd(s.finalValue), "", `보유 ${usd(b.finalValue)}`) +
      cell("거래 횟수", s.trades + "회", "", isNaN(s.winRate) ? "" : `승률 ${Math.round(s.winRate * 100)}%`) +
      cell("시장 노출", Math.round(s.exposure * 100) + "%", "", isNaN(s.avgDays) ? "" : `평균 ${Math.round(s.avgDays)}일 보유`);
  }

  // ---------- 현재 시그널 ----------
  function renderSignal() {
    const key = state.key;
    const res = Backtest.run(data, key, PERIODS.all);
    const st = res.state;
    $("signal-strategy").textContent = S[key].name;

    let cls, sym, title, detail;
    if (st.pending === "buy") {
      cls = "buy"; sym = "↑"; title = "매수 신호";
      detail = `${fmtDate(st.date)} 종가에서 매수 조건 충족. 다음 날 시가에 진입합니다.`;
    } else if (st.pending === "add") {
      cls = "buy"; sym = "+"; title = "추가 매수 신호";
      detail = `0.5N 상승 조건 충족. 다음 날 시가에 1유닛을 추가합니다. (현재 ${st.units}유닛)`;
    } else if (st.pending === "sell") {
      cls = "sell"; sym = "↓"; title = "매도 신호";
      detail = `${fmtDate(st.date)} 종가에서 매도 조건 충족. 다음 날 시가에 전량 청산합니다.`;
    } else if (st.holding) {
      const r = st.close / st.entryPrice - 1;
      cls = "hold"; sym = "●"; title = "보유 중";
      detail = `${fmtDate(st.entryDate)} 진입 · 평가 수익 <b class="${r >= 0 ? "positive" : "negative"}">${pct(r)}</b>${S[key].turtle ? ` · ${st.units}유닛` : ""}`;
    } else {
      cls = "flat"; sym = "–"; title = "관망 (현금)";
      detail = "매수 조건이 충족될 때까지 현금으로 대기합니다.";
    }
    $("signal-state").className = "signal-state " + cls;
    $("signal-symbol").textContent = sym;
    $("signal-title").textContent = title;
    $("signal-detail").innerHTML = detail;

    $("signal-levels").innerHTML =
      `<div class="level"><span>최근 종가 (${fmtDate(st.date)})</span><strong>${usd(st.close)}</strong></div>` +
      st.levels.map((l) => `<div class="level"><span>${l.label}</span><strong>${l.unit ? Math.round(l.value) + l.unit : usd(l.value)}</strong></div>`).join("");

    const rule = R.rules[key];
    $("signal-rules").innerHTML =
      `<dt>매수</dt><dd>${rule.buy}</dd><dt>매도</dt><dd>${rule.sell}</dd><dt>손절</dt><dd>${rule.stop}</dd><dt>사이징</dt><dd>${rule.sizing}</dd>`;
  }

  // ---------- 전략 카드 ----------
  $("strategy-grid").innerHTML = KEYS.map((key) => {
    const r = R.rules[key];
    const mr = key === "bollinger";
    return `<article class="panel s-card" data-key="${key}" tabindex="0" role="button" aria-label="${S[key].name} 차트에서 보기">
      <span class="s-tag ${mr ? "mr" : ""}">${S[key].family}</span>
      <h3>${S[key].name} <small style="color:var(--muted);font-weight:500">${S[key].short.replace(/^[^\d]+/, "")}</small></h3>
      <div class="en">${S[key].en}</div>
      <p>${r.principle}</p>
      <dl><dt>매수</dt><dd>${r.buy}</dd><dt>매도</dt><dd>${r.sell}</dd><dt>손절</dt><dd>${r.stop}</dd><dt>사이징</dt><dd>${r.sizing}</dd><dt>파라미터 선정</dt><dd>${r.param}</dd></dl>
    </article>`;
  }).join("");
  document.querySelectorAll(".s-card").forEach((c) => {
    const go = () => { select(c.dataset.key); $("dashboard").scrollIntoView({ behavior: "smooth" }); };
    c.addEventListener("click", go);
    c.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); go(); } });
  });

  // ---------- 7.2 성과 표 (정렬 가능) ----------
  const OOS_COLS = [
    { label: "연평균 수익률", f: (v) => v + "%", better: "high" },
    { label: "최대낙폭", f: (v) => v + "%", better: "high" },
    { label: "샤프", f: (v) => v.toFixed(2), better: "high" },
    { label: "칼마", f: (v) => v.toFixed(2), better: "high" },
    { label: "승률", f: (v) => v + "%", better: "high" },
    { label: "손익비", f: (v) => v.toFixed(2), better: "high" },
    { label: "거래", f: (v) => v + "회" },
    { label: "평균 보유", f: (v) => v + "일" },
    { label: "시장 노출", f: (v) => v + "%" },
    { label: "개발 구간 연평균", f: (v) => v + "%" },
  ];
  let oosSort = { col: -1, asc: false };
  function renderOos() {
    const base = R.oos.filter((r) => r.key === "buyhold");
    let rows = R.oos.filter((r) => r.key !== "buyhold");
    if (oosSort.col >= 0) rows = rows.slice().sort((a, b) => (oosSort.asc ? 1 : -1) * (a.v[oosSort.col] - b.v[oosSort.col]));
    const best = OOS_COLS.map((c, i) => (c.better ? Math.max(...R.oos.filter((r) => r.key !== "buyhold").map((r) => r.v[i])) : null));
    const head = `<thead><tr><th>전략</th>${OOS_COLS.map((c, i) => `<th class="sortable ${oosSort.col === i ? "sorted" + (oosSort.asc ? " asc" : "") : ""}" data-col="${i}">${c.label}</th>`).join("")}</tr></thead>`;
    const tr = (r) =>
      `<tr class="${r.key === "buyhold" ? "base" : ""}"><td>${r.name || nameOf(r.key)}</td>${r.v
        .map((v, i) => `<td class="${r.key !== "buyhold" && best[i] === v ? "best" : ""}">${v == null ? "–" : OOS_COLS[i].f(v)}</td>`)
        .join("")}</tr>`;
    $("oos-table").innerHTML = head + `<tbody>${base.map(tr).join("")}${rows.map(tr).join("")}</tbody>`;
    $("oos-table").querySelectorAll("th.sortable").forEach((th) =>
      th.addEventListener("click", () => {
        const c = +th.dataset.col;
        oosSort = oosSort.col === c ? { col: c, asc: !oosSort.asc } : { col: c, asc: false };
        renderOos();
      })
    );
  }

  // ---------- 5.2 워크포워드 히트맵 ----------
  function heat(v) {
    const a = Math.min(Math.abs(v) / 120, 1) * 0.55 + (v === 0 ? 0 : 0.06);
    return v >= 0 ? `background:rgba(38,109,77,${a.toFixed(3)});color:${a > 0.4 ? "#fff" : "inherit"}` : `background:rgba(200,85,62,${a.toFixed(3)});color:${a > 0.4 ? "#fff" : "inherit"}`;
  }
  $("wf-table").innerHTML =
    `<thead><tr><th>전략</th>${R.wfYears.map((y) => `<th>${y}</th>`).join("")}</tr></thead><tbody>` +
    R.wf
      .map((r, i) => {
        const first = i === 0 || R.wf[i - 1].key !== r.key;
        const label = r.key === "buyhold" ? r.name : (first ? nameOf(r.key) : "") + `<span class="ver">${r.ver}</span>`;
        return `<tr class="${r.key === "buyhold" ? "base" : ""} ${first && i ? "group-start" : ""}"><td>${label}</td>${r.v
          .map((v) => `<td class="cell" style="${heat(v)}">${v > 0 ? "+" : ""}${v.toFixed(1)}%</td>`)
          .join("")}</tr>`;
      })
      .join("") +
    "</tbody>";

  // ---------- 7.3 워크포워드 요약 ----------
  const f1 = (v, s = "") => (v == null ? "–" : typeof v === "string" ? v : v + s);
  $("wf-summary").innerHTML =
    `<thead><tr><th>전략</th><th>재최적화 연평균</th><th>재최적화 MDD</th><th>재최적화 칼마</th><th>고정 연평균</th><th>고정 MDD</th><th>고정 칼마</th><th>WFE</th><th>파라미터 변경</th><th>판정</th></tr></thead><tbody>` +
    R.wfSummary
      .map((r) => {
        const v = r.v;
        const better = (a, b) => (a != null && b != null && a > b ? "best" : "");
        return `<tr class="${r.key === "buyhold" ? "base" : ""}"><td>${r.name || nameOf(r.key)}</td>
          <td class="${better(v[0], v[3])}">${f1(v[0], "%")}</td><td>${f1(v[1], "%")}</td><td class="${better(v[2], v[5])}">${f1(v[2] != null ? v[2].toFixed(2) : null)}</td>
          <td class="${better(v[3], v[0])}">${f1(v[3], "%")}</td><td>${f1(v[4], "%")}</td><td class="${better(v[5], v[2])}">${f1(v[5] != null ? v[5].toFixed(2) : null)}</td>
          <td>${f1(v[6], "%")}</td><td>${f1(v[7])}</td><td><span class="badge ${r.tone}">${r.verdict}</span></td></tr>`;
      })
      .join("") +
    "</tbody>";

  // ---------- 선택 ----------
  function select(key) {
    state.key = key;
    document.querySelectorAll(".chip").forEach((c) => c.classList.toggle("active", c.dataset.key === key));
    document.querySelectorAll(".s-card").forEach((c) => c.classList.toggle("active", c.dataset.key === key));
    renderChart();
    renderSignal();
  }

  renderOos();
  select(state.key);
})();
