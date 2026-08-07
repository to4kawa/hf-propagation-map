# 簡易伝播計算モデル

実装は `public/js/propagation.js` / `public/js/geo.js` / `public/js/map.js`。  
計画書: [plans/hop-zones-1-2.yaml](./plans/hop-zones-1-2.yaml)

## 基本定数

| 定数 | 値 |
|------|-----|
| 地球半径 `R` | 6371 km |
| 電離層仮想高度 `h` | 300 km（F2 層仮定） |

## foF2 簡易推定

```
昼間: foF2 ≈ 0.5 × (1 + 0.01 × sunspot_number) × 10 MHz
夜間: foF2 ≈ 3 MHz
```

## 1 ホップ最大距離

```
D1_max_geom = 2 × R × acos(R / (R + h))  ≈ 3836 km（h = 300 km）
```

高仰角側の下限（スキップ内縁の目安）:

```
D1_min_floor ≈ max(50, hopDistance(60°))
```

## 2 ホップ幾何包絡（スケール案）

```
D2_min_geom = D1_max_geom + D1_min_floor
D2_max_geom = 2 × D1_max_geom
```

## MUF（距離依存の簡易補正）

1 ホップ相当の区間長 `segment = D / hop` に対し:

```
x = clamp(segment / D1_max_geom, 0, 1)
MUF ≈ foF2 × (1 + 2.2 × x)
```

`freqMHz > MUF` の距離は到達不可。

## 受信電力（hop 次数付き）

```
pathKm = D_km × (1 + 0.35 × (hop - 1))
FSPL = 20×log10(pathKm) + 20×log10(f_MHz) + 32.44
吸収 = hop × (10 dB 昼 / 3 dB 夜)
反射損失 = hop × 3 dB
追加マルチホップ損失 = 12 dB × (hop - 1)

rx = P_tx(dBm) + G_tx − FSPL − 吸収 − 反射 − 追加損失
```

## 到達帯（zones）

各地点の結果は `zones[]` を持つ。

| hop | 内容 | 地図 |
|-----|------|------|
| 1 | D1_min – D1_max の円環 | 半透明塗り（主表示） |
| 2 | D2_min – D2_max の円環 | **破線アウトラインのみ**（fill なし） |

- **スキップゾーン**: 0 – hop1.minKm（塗らない＝穴）
- hop 間ギャップ: hop1.max ～ hop2.min（塗らない）

## 地図描画

- 方位分割は距離適応: `clamp(round(D/25), 96, 256)`（大きい 2hop ほど密）
- 送信経度基準で経度 unwrap（日付変更線対策）
- Leaflet `polygon([outer, innerReversed])` でホール付き円環
- UI: 1hop/2hop・地点1–3 の表示トグル（再計算なしで再描画）

## 検証メモ（phase1 後）

`test_result/2hop_propagation_wrong.png`: 日本のスキップ＋1hop は概ね良好（~70%）。  
課題は 2hop の巨大塗り・折れ線弦・3 地点重畳 → phase2 でアウトライン化・密サンプリング・レイヤ切替・2hop 損失強化。

## 制約

- ITU-R 精密モデルではない
- 地形・ノイズ・偏波・ビームは未考慮
- 2 ホップは幾何スケールの簡易モデル（将来は仰角スイープへ置換可）
