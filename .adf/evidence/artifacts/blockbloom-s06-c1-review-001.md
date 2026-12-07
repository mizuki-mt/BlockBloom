# S06-C1 検証基盤の文書レビュー

- レビュー対象は dev `d309c1f2cca4a1a212dac1edc1b82007591825bf`、スナップショットは `58aa88e3dcfa15438e0efae431e43f9a424496cc1ed92dbc8918089886f38e69`。
- [README](../../../README.md) の開発資料から品質基準・検証計画に到達できる。[品質基準](../../../Docs/QUALITY.md) の自動ブラウザ5構成、PCとスマホの実機確認、配布パスを [検証計画](../../../Docs/TEST_PLAN.md#s06-検証基盤の再現手順) および実際の設定と照合した。
- 検証計画のNode.js、npm、Python、ブラウザの前提とコマンドを、package.json、package-lock.json、Tools/verify.mjs、CIワークフローに照合した。直接依存の固定値とロックの解決値・integrityを確認した。
- 検証フィクスチャ、期待コード・診断、起動不能とタイムアウト、再実行方法、ADFログの保存場所を確認した。S06-C2の保存ログのSHA-256が記録と一致し、13件とPlaywrightの5構成が合格している。
- Viteの `/BlockBloom/` 設定と、ビルドしたHTML・JavaScriptを静的プレビューで読み込み、操作結果まで照合する配布物検査を確認した。製品素材・ライセンスの確認はT-16で扱う。
- [GitHub Actions](https://github.com/mizuki-mt/BlockBloom/actions/runs/47732095478) は同じコミットのWindows・Ubuntuの両ジョブが成功。実機評価の対象と方法は品質基準/T-12に記載されている。
- README末尾にはS02時点の工程表示が残る。現行の進捗はロードマップとADF完了履歴を参照する。S06の再現手順はREADMEの開発資料から辿れる検証計画に集約している。
