# 品質ゲート・データ契約 v1

状態: Phase 06設計承認済み（2026-12-04）。JSON Schemaは構造の定義。Python標準ライブラリによる構造・意味検査は後続実装であり、外部jsonschemaライブラリを実行時必須としない。

## 1. ファイル
| ファイル | スキーマ |
|---|---|
| .adf/project.json | [project](Schemas/project.schema.json) |
| .adf/manifest.json | [manifest](Schemas/manifest.schema.json) |
| .adf/state.json | [state](Schemas/state.schema.json) |
| .adf/evidence/<evidence_id>.json | [evidence](Schemas/evidence.schema.json) |
| .adf/approvals/<approval_id>.json | [approval](Schemas/approval.schema.json) |
| .adf/reports/<report_id>.json | [report](Schemas/report.schema.json) |

すべてUTF-8 JSON、schema_version=1。未知のキー・型・列挙値・重複JSONキーを拒否。日時はタイムゾーン付きRFC 3339（UTC比較）、SHA-256は小文字64桁。IDはファイル名に一致する安全な識別子。相対パスはPOSIX区切りでルート内の正規パスとし、絶対パス・..・特殊ファイル・シンボリックリンク経由・Windowsの予約名や大文字小文字衝突を拒否する。構造検査に加え、参照・一意性・パス・条件を意味検査する。

## 2. 計画
project.jsonは標準工程S01〜S11・26チェックのIDと所属・依存・必須性を保持し、具体的な合格条件と手段を記載する。チェックの追加は可能だが標準チェックの削除・任意化は禁止。標準の必須工程承認をfalseにできない。工程・チェック・委任の参照は有効で、ID重複・循環を拒否。任意チェックは追加チェックのみ。チェックはmethod=commandならargv非空、cwd非null、timeout_seconds非null。manual/reviewではargv空、cwdとtimeout_secondsはnull。applicableならapplicability_reason=null、not_applicableなら非空の理由。標準の目的・最終判断等、本来対象外になり得ないチェックはnot_applicableにできない。具体的にはS01、S02、S05、S10、S11の全標準チェックはapplicableかつwaivable=false。残りも承認済み適用条件に限る。適用条件をcriterionとapplicability_reasonに記録する。

required_documentsは承認済みの必須文書を指定し存在を検証。空の初期文書を仕様合格とは判定しない。委任レベルは運用の制約であり、stage.approval_requiredと必須人間評価を無効化しない。

## 3. ハッシュと対象
JSONハッシュはUTF-8、キー昇順、余分な空白なし、非ASCIIをエスケープせず、NaN/Infinity拒否の正規化JSONをSHA-256で算出する。Python実装はjson.dumps(sort_keys=True, separators=(",", ":"), ensure_ascii=False, allow_nan=False)を使用する。plan_hashはproject.jsonのapproved_plan_idを除いた全体のハッシュとし、承認レコード参照との循環を防ぐ。check_definition_hashは当該checkオブジェクト全体のハッシュ。

snapshot_idはGit追跡ファイルと非ignore未追跡ファイルのルート相対パス、ファイル種類、内容SHA-256の昇順リストをハッシュ化する。作業ツリーを対象とし、削除はmissingとして記録、現在HEADは別途実行環境欄に含める。Git管理外の必要な入力を確認できない場合はblocked。v1ではignoreされた必須入力は運用上blockedとし、明示入力宣言による追跡は将来拡張。固定除外は.adf/state.json、.adf/evidence/、.adf/approvals/、.adf/reports/のみ。除外領域を製品・テスト入力に使わない。

manifestのmanaged_filesは配布元の許可リストに基づく.adf/framework/配下に限定。配布管理ファイルの欠落・ハッシュ不一致は整合性エラー。個別文書は更新対象に含めない。

## 4. 証拠
evidenceは実行の事実を記録する。project_id・stage_id・check_id・plan_hash・snapshot_id・check_definition_hash・framework_version・methodが現在の要求と一致するもののみ評価対象。started_at<=ended_at。commandのpassedはexit_code=0、failedは非0。blockedはreason必須でexit_codeは取得できない場合null。manual/reviewはexit_code=null、manualはhuman_reference必須。passed/failedは少なくとも1つのartifacts（実行ログまたはレビュー記録）を必要とする。blockedも取得可能な証拠を添え、なければ理由を残す。artifactsは.adf/evidence/配下の通常ファイルで、存在・内容ハッシュを確認する。ID・ファイル名の重複、参照不正、破損はエラー。

同一チェックの現対象一致記録はended_atで比較し最新1件を選ぶ。同時刻に異なる記録がある場合は曖昧性エラーとし、古いpassedへのフォールバックを禁止。対象不一致の古い記録は履歴に残す。現対象の最新記録の証拠が破損していればblocked（またはデータ整合性エラー）とする。not_runは一致記録なし。waived/not_applicableは承認に基づく導出状態でありevidence.statusに書かない。

## 5. 承認
承認は追記型、project_id・kind・target_id・plan_hash・snapshot_idで対象を区別する。planはtarget_id=project_id、snapshot_id=null、evidence_ids空、project.approved_plan_idが最新の該当承認IDと一致しdecision=approved。stageはtarget_id=stage_id、snapshot_id必須、evidence_idsはそのゲートが選んだ全チェックの現対象実行証拠IDの集合と一致。waiverはtarget_id=check_id、snapshot_id必須、evidence_idsは最新対象一致実行証拠1件または未実行時空。applicabilityはtarget_id=check_id、snapshot_id=null、evidence_ids空で計画単位の適用対象外指定と一致。各kindでhuman_reference、reason、conditions、created_at必須。承認は該当証拠のended_at以降とする。最新の同対象記録はcreated_atで比較。同時刻の異なる記録はエラー。最新rejectedは旧approvedを無効とする。stage/waiverは新証拠の追加・対象変化で再承認が必要。waiverのconditionsに残るリスクと再確認条件を記録する。applicabilityは承認済み計画に指定済みの場合のみ有効。

承認は人間の明示判断を記録したもの。AIが自動発行する承認機能は設けない。スキーマとハッシュは本人認証・改ざん防止の署名ではない。

## 6. 完了とレポート
state.completed_stagesは追記履歴。completion_id一意、stage_id/plan_hash/版の対象に対応する証拠・承認参照を保持する。先行工程は現計画・基盤版の有効な完了記録を要求し、古いsnapshotは履歴として許容する。ただしS10は現snapshotとS09完了snapshotが一致しなければblocked。S09の現対象に対する証拠・承認も再評価し、最新失敗等があればS10を保留する。S11は完成候補の履歴を保持したまま振り返りを作成する。計画変更時には新計画で必要な完了を記録し直す。直接state編集は禁止。完了記録の参照が欠損・不正ならエラー。

reportはゲートの評価結果を同一構造からJSONとMarkdownに生成。全チェックを列挙し、必須/任意、導出状態、証拠、承認、理由を示す。ready_with_exceptionsは必須または任意の免除がある場合の移行許可。適用対象外や任意未達も別記する。終了コードはready/ready_with_exceptions=0、blocked=1、構造・参照不正=2、I/O・実行環境エラー=3。runの起動不能・タイムアウトはblocked記録を作成し終了コード3。gateの必須証拠なしは1。エラー時に完了記録を追加しない。

## 7. 未実装範囲
この契約は後続の初期化・工程管理・検証実行・レポート実装の受入基準。JSON Schemaだけで参照やゲート意味を検査できないため、Pythonの意味検査と回帰試験が必要。複数プロセスの同時更新は初期版非対応とし、単一作業者の運用を前提とする。

## 8. Phase 11レポート保存
report --stage ID [--format both/markdown/json]（既定both）は一回のゲート結果を検査し同一内容から生成する。JSONは既存report schema v1を変更せず、Markdownは識別情報、六状態別件数、全チェック、証拠・承認参照、阻害理由を表示する。実行環境・終了コード・ログ等は証拠記録、検証条件は対象計画で参照する。例外付き移行はS09に由来する可能性も明記する。出力先は固定の.adf/reports/、UUID別名による排他的な新規作成。書込失敗時は今回作成したファイルのみ削除を試みる。生成は工程完了・承認を更新しない。blockedを保存して1、ready/ready_with_exceptionsは0、データ不正は2、I/O異常は3。整合性エラーは正常なゲート報告と区別する。ログ本文の転載・機密情報の自動除去・複数ファイルの完全なトランザクション性は対象外。単一作業者前提。

## 9. Phase 12更新契約
update --source PATH --root PATH [--dry-run | --apply --expected-revision SHA]。既定は書込なし。旧manifestの全管理ファイルと実ファイルのSHA-256、Git追跡とクリーン状態、配布元HEADと確認済みrevisionの一致を検査する。変更・追加は管理領域に限る。削除候補、6スキーマまたはworkflow.jsonのハッシュ変化、同一版で内容変更、未管理ファイル衝突、ignoreされた追加先は拒否。manifest更新後にProjectを読み直し、失敗時は作成・置換ファイルの復旧を試みる。複数ファイルの完全な原子性は保証しない。個別の記録を保持するが、旧基盤版の証拠・完了履歴は現基盤版の判定に再利用しない。明示操作は人間の承認そのものを認証する機能ではない。