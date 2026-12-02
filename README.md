# cap_with_yo_nh
index.html 누르면 실행됩니다잉 (차트 라이브러리를 CDN에서 받으므로 인터넷 연결 필요)

## 구성
- `index.html`, `css/style.css`: 비트코인 매매 전략 5종 백테스트 결과 대시보드
- `js/backtest.js`: 전략 5종 백테스트 엔진 (문서와 같은 조건: 익일 시가 체결, 수수료 0.10%, 슬리피지 0.05%)
- `js/report-data.js`: 중간보고서 공식 수치 (7.1~7.3절, 5.2절)
- `js/app.js`: 화면 렌더링 (차트: lightweight-charts 4.1.3)
- `data/btc-daily.js`: Yahoo Finance BTC-USD 일봉

## 데이터 갱신 / 검증
```
node scripts/fetch-btc-daily.mjs   # 최신 일봉으로 data/btc-daily.js 갱신
node scripts/verify-backtest.cjs   # 웹 엔진 결과를 문서 수치와 비교
```
