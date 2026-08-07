# HF周波数到達範囲簡易マップ

指定した緯度・経度から HF 帯（3–30 MHz）の簡易電波伝播を計算し、到達範囲を地図上に表示するブラウザ単体ツールです。最大 **3 地点・3 周波数** を同時比較できます。

GitHub + Cloudflare Pages 向けの **純静的サイト**（Pattern A）構成です。ビルド不要で、`public/` をそのまま配信します。

## 機能

- 最大 3 地点（緯度・経度）と各地点 1 周波数（3.0–30.0 MHz）
- 送信電力（1–1500 W）、アンテナ利得、受信感度、太陽黒点数
- 昼間 / 夜間の簡易電離層モデル切替
- F2 層反射を仮定した簡易 MUF・到達距離推定
- **1 ホップ / 2 ホップの円環表示**（内側スキップは未塗り）
- 地点別色分け・**2 ホップは破線アウトラインのみ**
- 表示トグル（1hop/2hop・地点1–3）
- スキップ距離・各 hop 到達帯の数値表示
- CSV 出力（hop・inner/outer リング）

### 対象ユーザー

- アマチュア無線
- 短波放送のカバレッジ確認
- 緊急通信の伝播予測の学習
- 教育・デモ用途

## 簡易モデルの概要

精密な ITU-R モデルではなく、固定パラメータの簡易計算です。

| 項目 | 内容 |
|------|------|
| 電離層 | F2 層仮想高度 300 km 想定 |
| foF2 | 昼間: `0.5 × (1 + 0.01 × SSN) × 10` MHz / 夜間: 3 MHz |
| 経路損失 | 自由空間損失 + 吸収（昼 10 dB / 夜 3 dB） |
| 到達判定 | 推定受信電力 ≥ 受信感度 |
| 位置精度 | 簡易モデルのため ±50 km 程度の誤差を想定 |

**制約:** 地形・ノイズ・偏波は未考慮。昼/夜の 2 状態のみ。リアルタイム電離層データは使いません。

## クイックスタート

```bash
# クローン後
cd hf-propagation-map

# ローカルサーバ（package.json の dev スクリプト）
npm run dev
# → http://localhost:8080

# または public 直下を任意の静的サーバで配信
# cd public && python3 -m http.server 8080
```

ブラウザで `public/index.html` を開けば動作確認できます（地図タイルはオンラインの OpenStreetMap を参照します）。

### スクリプト

| コマンド | 内容 |
|----------|------|
| `npm run dev` | `public/` を HTTP で配信（`npx serve`） |
| `npm run build` | 静的サイト用 no-op（`scripts/noop-build.mjs`） |
| `npm test` | 測地・伝播のユニットテスト |

## Cloudflare デプロイ

静的アセットは `public/`。ルートの `wrangler.toml` で Workers Static Assets として配信します。

| 設定 | 値 |
|------|-----|
| Build command | `npm run build`（no-op 可） |
| Build output directory | `public` |
| Deploy command | `npx wrangler deploy` |
| アセット | `wrangler.toml` → `[assets] directory = "./public"` |

公開例: https://hf-propagation-map.to-4kawa.workers.dev

GitHub Actions（`.github/workflows/deploy.yml`）を使う場合は Secrets:

- `CLOUDFLARE_API_TOKEN`
- `CLOUDFLARE_ACCOUNT_ID`

## リポジトリ構成（現状）

```
hf-propagation-map/
├── .github/workflows/deploy.yml   # Cloudflare Pages デプロイ
├── public/                        # 公開ルート（Cloudflare Pages 出力先）
│   ├── index.html
│   ├── css/style.css
│   └── js/
│       ├── app.js                 # UI 制御
│       ├── propagation.js         # 伝播計算
│       ├── map.js                 # Leaflet 地図
│       ├── geo.js                 # 測地ユーティリティ
│       └── csv.js                 # CSV 出力
├── tests/
│   ├── geo.test.js
│   └── propagation.test.js
├── scripts/
│   └── noop-build.mjs
├── docs/
│   ├── requirements.md
│   └── propagation-model.md
├── package.json
├── LICENSE
└── README.md
```

| ファイル | 役割 |
|----------|------|
| `public/index.html` | 入力フォーム・地図・結果エリア |
| `public/js/app.js` | 入力 → 計算 → 地図描画 → 結果表示 |
| `public/js/propagation.js` | foF2 / MUF / 受信電力 / 到達範囲 |
| `public/js/map.js` | Leaflet 初期化・ポリゴン・マーカー |
| `public/js/geo.js` | 大圏距離・方位・目的地座標 |
| `public/js/csv.js` | 計算結果 CSV ダウンロード |

Leaflet は CDN（unpkg 1.9.4）を使用しています。オフライン完結の `vendor/` 配置は未実装です。

## 今後の拡張候補

- リアルタイム電離層データ（NOAA / SWPC）
- 時刻指定・24 時間シミュレーション
- ITU-R P.534 準拠モデル
- DEM による地形遮蔽
- モード別必要 SNR（SSB / CW / デジタル）
- 太陽黒点数の自動取得

## ライセンス

MIT（`LICENSE` 参照）
