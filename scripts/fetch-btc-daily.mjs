// Yahoo Finance BTC-USD 일봉을 받아 data/btc-daily.js 로 저장합니다.
// 사용법: node scripts/fetch-btc-daily.mjs
// 연구 문서(비트코인 매매 전략 5종)와 같은 데이터 소스입니다.
import { writeFile, mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const now = Math.floor(Date.now() / 1000);
const url = `https://query1.finance.yahoo.com/v8/finance/chart/BTC-USD?period1=1410912000&period2=${now}&interval=1d`;

const res = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0" } });
if (!res.ok) throw new Error(`Yahoo 응답 오류: ${res.status}`);
const json = await res.json();
const r = json.chart.result[0];
const q = r.indicators.quote[0];
const todayUtc = new Date().toISOString().slice(0, 10);

const round = (v) => Math.round(v * 100) / 100;
const rows = [];
for (let i = 0; i < r.timestamp.length; i++) {
  const date = new Date(r.timestamp[i] * 1000).toISOString().slice(0, 10);
  if (date >= todayUtc) continue; // 아직 끝나지 않은 오늘 봉은 제외
  const o = q.open[i], h = q.high[i], l = q.low[i], c = q.close[i];
  if ([o, h, l, c].some((v) => v == null)) continue;
  rows.push([date, round(o), round(h), round(l), round(c)]);
}

const out =
  `// 자동 생성 파일: node scripts/fetch-btc-daily.mjs\n` +
  `window.BTC_DAILY = {\n` +
  `  source: "Yahoo Finance BTC-USD",\n` +
  `  fetchedAt: "${new Date().toISOString()}",\n` +
  `  columns: ["date", "open", "high", "low", "close"],\n` +
  `  rows: [\n` +
  rows.map((r) => `    ${JSON.stringify(r)}`).join(",\n") +
  `\n  ]\n};\n`;

await mkdir(join(root, "data"), { recursive: true });
await writeFile(join(root, "data", "btc-daily.js"), out, "utf8");
console.log(`${rows.length}개 일봉 저장 (${rows[0][0]} ~ ${rows.at(-1)[0]})`);
