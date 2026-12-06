# 導入後の運用ガイド

状態: Phase 07承認済み。初期化CLIはPhase 08実装済み。Phase 09で工程管理・ゲートを実装。Phase 10で検証実行・差分検証、Phase 11で検証レポート、Phase 12で更新機能を実装。

## 最初の作業
1. README.md、AGENTS.md、Docs/、.adf/manifest.jsonの導入版と共通規則を確認する。
2. 企画・目的、要件、対象外、完成条件、使用技術、変更範囲を整理する。
3. .adf/project.jsonの11工程・26標準チェックを具体化する。初期値は全工程承認必須、全チェック適用・非免除、委任なし、計画未承認。条件付き工程の承認頻度・対象外・免除可否は計画で具体化できるが共通必須条件を維持する。
4. 各criterionの対象、操作、期待結果、環境、証拠を定義する。初期値review/manualは仮の手段であり、実際のビルドや自動テスト等はcommandに変更する。実機・主観評価はmanualで実施する。未確定の文書・チェックを合格と扱わない。
5. 計画と委任範囲を人間が承認するまで本実装・自動コマンド実行・正式完了を行わない。承認は [データ契約](DATA_CONTRACT.md) に従う実際の判断に基づく記録のみ。
6. 承認済み範囲で実装、検証、修正、品質ゲート、記録を反復する。問題・未確認・例外は分離する。
7. 完成候補の文書・版情報をS09前に確定し、S09/S10の間は対象を変更しない。最終証拠・承認は除外対象の .adf/evidence/、approvals/、state.json、reports/ に記録する。
8. 完成後に振り返りを作成し、共有可能な知見を提案する。

## AIへの開始指示例
このリポジトリのAGENTS.mdと参照先を確認し、現在の企画と仕様から開発計画・品質基準・検証方法を提案してください。計画の承認までは本実装を開始せず、必要な人間判断と未確定事項を示してください。

## 承認・証拠
[データ契約](DATA_CONTRACT.md)と[Schemas/](Schemas/)を参照。plan_hashはapproved_plan_idを除外して算出する。人間の実際の承認を記録し、計画承認時にapproved_plan_idを該当IDへ設定する。最終的なsnapshot_idの算出はその設定後に行う。架空の承認や証拠の初期ファイルは作らない。state.jsonは初期状態で空。承認・証拠は追記型で、本人認証を代替するものではない。

## 軽量運用
文書を統合する場合はrequired_documentsと参照先を整合させ、承認済み計画で範囲を決める。標準IDと必須条件を維持する。不要な機能や検証ツールを機械的に追加しない。

## CLIについて
初期化は配布元で python Tools/adf.py init --target ../NewProject --name NewProject --dry-run を実行し、変更計画を確認してから --dry-run を外す。日本語名などには --id NewProject を指定する。導入先をGitリポジトリとして、ルートで python .adf/framework/Tools/adf.py validate / status を個別に実行する。gate --stage S01 は判定、complete --stage S01 は条件成立時の完了記録。承認・証拠は現時点でデータ契約に沿って実際の確認を記録する。run/diff/reportは実装済み、updateはPhase 12で実装。

## AI主体のCLI運用
- 実行環境と承認範囲を確認したAIが、初期化、validate、status、gate、completeおよび後続実装の検証・レポート機能を原則実行する。人間に定型コマンドを毎回要求しない。
- validateで構造を確認し、statusで現在工程を把握し、gateで阻害理由を確認して実際の検証・必要な承認を得る。completeはゲート成立後のみ実行する。ready_with_exceptionsは例外付きであり、全項目合格とは報告しない。
- 実機・主観評価や承認をAIが代替できない場合は人間に対象・手順・必要な判断を提示する。CLIを実行できないAIは結果を推測しない。実行可能なAIへ引き継ぐか、必要最小限の手動操作を依頼する。
- 人間も障害対応・確認のためCLIを直接実行できる。ローカル環境の権限や利用ツールによる制約を尊重する。

## 検証の実行（Phase 10）
初回Gitコミットを用意し、実際に人間が承認した計画のcommandチェックを run --check ID で実行する。任意の未承認コマンドをCLIに渡さない。diff --base REV --allow PATH は許可パスを複数指定可能。diffは変更を行わず判定を返す。検証結果・ログは .adf/evidence/ に自動保存される。runのblockedは終了コード3、failedは1、passedは0。validateで必須文書の存在を確認するが、文書の内容の合格は自動保証しない。manual/reviewは実際の確認に基づく記録を使用する。詳細はTESTING.md。

## レポート（Phase 11）
AIは report --stage ID を実行し、生成されたMarkdownとJSON（既定は両方）を確認する。--format markdown/jsonで片方だけ生成可能。保存先は.adf/reports/。blockedでも判定と理由を保存し、終了コード1を返す。ready_with_exceptionsを通常の合格と混同しない。証拠ID、承認IDから実行条件と実際の判断を追跡する。データ整合性エラーの場合はレポートを捏造せず修復・再検証する。レポートは状態・承認を変更せず、再生成時は別名で保存する。共有前に理由等の機密情報を確認する。

## 更新（Phase 12）
AIは新しい信頼済みフレームワークのチェックアウトで update --source . --root TARGET --dry-run を実行する。既定はプレビューのみ。変更・追加・削除候補・競合・source_revisionを人間に提示し、明示承認後に --apply --expected-revision REVIEWED_SHA を指定する。対象Gitはクリーン、旧管理対象は追跡・ハッシュ一致が必要。スキーマ/標準工程の変更、管理対象削除、ローカル編集、同じ版での配布内容変更は自動適用しない。個別資料・製品・計画・証拠・承認・完了履歴は更新しない。更新後の証拠は新しい基盤版・snapshotを対象に取得する。旧版の履歴を新しい合格として使用しない。

## Gitの改行変換対策（Phase 14）
AIは導入先の初回コミット前に、既存の.gitattributesを確認し、管理データのバイト列を保持する設定を既存ルールと競合しない形で追加する。

```gitattributes
/.adf/** -text
```

設定は個別プロジェクトのファイルとして管理し、initは.gitattributesを自動生成・上書きしない。既存の.gitattributes、より深い階層の属性、Gitフィルタと競合する場合は無断変更せず確認する。git check-attr text -- .adf/framework/Core/QUALITY.md .adf/manifest.json と初回コミット後のvalidateで確認し、別checkoutでも再検証する。改行変換でハッシュ不一致が出た場合は合格記録やmanifestを改変せず、信頼済み版・Git設定・属性・既存変更を確認して復旧する。製品ファイルの改行変更もsnapshot変更として再検証が必要。Linuxでautocrlf=trueのcloneと対策を検証済み。Windows実機は未確認。
