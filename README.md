# BlockBloom
PC・スマートフォン対応のローグライト型ブロックパズルゲーム。能力の獲得・強化・シナジーによるビルド構築を楽しめるブラウザゲームであり、AI開発フレームワークの実用性検証を目的としたプロジェクト。

## 開発資料

- [AI作業ルール](AGENTS.md)
- [仕様](Docs/SPEC.md)、[設計](Docs/ARCHITECTURE.md)、[開発計画](Docs/ROADMAP.md)
- [品質基準](Docs/QUALITY.md)、[テスト計画](Docs/TEST_PLAN.md)、[決定記録](Docs/DECISIONS.md)
- [変更履歴](Docs/CHANGELOG.md)、[振り返り](Docs/RETROSPECTIVE.md)

## 開発基盤

AI-Development-Framework `1.0.0-rc.1` を標準運用の候補として試験導入しています。開発ブランチは `dev`、安定版は `main` です。

- [導入版と固定コミット](.adf/manifest.json)
- [共通工程](.adf/framework/Core/WORKFLOW.md)、[工程・検証計画](.adf/project.json)
- [導入後の運用ガイド](.adf/framework/Core/PROJECT_GUIDE.md)

## ゲーム企画

正式表示名: **Block Bloom**。ブロックを消しながら、自分だけの戦略を構築するパズルゲーム。1人用・10ステージクリア型。5キャラクター・通常能力30種を目標に、PC・スマートフォン対応のブラウザゲームとしてGitHub Pagesでの公開を目指します。

開発計画は承認済みで、S01（企画・目的設定）は完了しました。現在はS02（要件定義・開発計画）の工程承認待ちです。起動・ビルド手順は実装後に整備します。チャットが企画・仕様・画像制作、Codexが技術設計・実装・検証、人間が意思決定・実機評価を担当します。
