// 웹 백테스트 엔진 결과를 연구 문서(7.2절) 수치와 비교합니다.
// 사용법: node scripts/verify-backtest.cjs
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const Backtest = require("../js/backtest.js");

const ctx = { window: {} };
vm.runInNewContext(fs.readFileSync(path.join(__dirname, "../data/btc-daily.js"), "utf8"), ctx);
const d = Backtest.prepare(ctx.window.BTC_DAILY);

// 문서 수치: [개발 구간 연평균, 검증 연평균, 검증 MDD, 검증 거래 횟수]
const DOC = {
  donchian: [0.883, 0.023, -0.442, 20],
  turtle: [0.934, 0.004, -0.373, 25],
  ema: [0.603, 0.155, -0.477, 42],
  pricema: [0.829, 0.12, -0.47, 42],
  bollinger: [0.076, 0.059, -0.282, 48],
};
const pct = (v) => (v * 100).toFixed(1).padStart(6) + "%";
const IS = { start: "2018-01-01", end: "2021-12-31" };
const OOS = { start: "2022-01-01", end: "2026-10-31" };

console.log("전략          | 개발 연평균(웹/문서) | 검증 연평균(웹/문서) | 검증 MDD(웹/문서) | 거래(웹/문서)");
for (const key of Object.keys(DOC)) {
  const a = Backtest.run(d, key, IS).stats;
  const b = Backtest.run(d, key, OOS).stats;
  const doc = DOC[key];
  console.log(
    `${key.padEnd(13)} | ${pct(a.cagr)} /${pct(doc[0])} | ${pct(b.cagr)} /${pct(doc[1])} | ${pct(b.mdd)} /${pct(doc[2])} | ${String(b.trades).padStart(3)} / ${doc[3]}`
  );
}
const bhA = Backtest.buyHold(d, IS).stats, bhB = Backtest.buyHold(d, OOS).stats;
console.log(`buy&hold      | ${pct(bhA.cagr)} /  34.5% | ${pct(bhB.cagr)} /  11.2% | ${pct(bhB.mdd)} / -66.9% |`);
