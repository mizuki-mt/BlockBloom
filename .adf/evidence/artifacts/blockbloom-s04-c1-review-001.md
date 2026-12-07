# S04-C1 試作レビュー

- 対象は dev `590fe615f46930d4e4c286eb931f006385dc04d9`。スナップショットは `645457c2cba1e65373ecc48a5ea33ce0cba4564bb90306a3f484bbfaab32a77b`。
- Codexが1キャラ・通常2ステージの試作、起動手順、配置から報酬選択と能力効果までの操作をレビューした。
- この版のChromium検証では1280pxのマウスと320pxのタッチエミュレーションでドラッグの配置予告と実際の配置の一致、無効配置、タッチ取消、選択配置を確認した。
- 固定seedで全報酬セットの経路を再生し、第2ステージのクリアを確認した。能動能力と同時消去・追加消去は固定例でも確認した。

```text
Invalid placement, intersection clear, score, extra clear, rotation and rescue: passed
scoring SC01 stage 2 clear 1678
scoring CB01 stage 2 clear 1808
scoring BL01 stage 2 clear 1790
clearing SC01 stage 2 clear 1678
clearing DS01 stage 2 clear 1790
clearing SV02 stage 2 clear 1790
control SC01 stage 2 clear 1678
control OP01 stage 2 clear 1790
control SV02 stage 2 clear 1790
```
