# Block Bloom W03 ローカル試遊

ZIP全体を展開し、Tools と dist があるフォルダで次を実行します。Node.js 18以降が必要です。npmや依存パッケージの導入は不要です。

```sh
node Tools/serve-build.mjs
```

表示されたURLを同じ端末のブラウザで開きます。既定は `http://127.0.0.1:5173/BlockBloom/` です。ピースを選び、盤面の配置位置をクリックします。終了はターミナルで `Ctrl+C` です。ポートが使用中なら `node Tools/serve-build.mjs 5174` で変更できます。
