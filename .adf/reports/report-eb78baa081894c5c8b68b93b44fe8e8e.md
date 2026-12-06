# ADF 検証レポート

## 判定

| 項目 | 値 |
|---|---|
| schema_version | 1 |
| project_id | BlockBloom |
| stage_id | S01 |
| framework_version | 1\.0\.0\-rc\.1 |
| plan_hash | 9a7902a3423211962cfd072b87008d0cfff61ae09be691ac5256eebb605153e2 |
| snapshot_id | 57ff76e9611af61e6bb4c15b02abd54be9dd12ed08e0c5afba6a3aeaafffc522 |
| generated_at | 2026\-12\-06T12:47:48\.555663\+00:00 |
| decision | ready |
| approval_status | approved |

## 検証状態の集計

| 状態 | 件数 |
|---|---:|
| passed | 2 |
| failed | 0 |
| blocked | 0 |
| not_run | 0 |
| waived | 0 |
| not_applicable | 0 |

集計は当該工程のみ。移行許可は全項目合格を意味しない。

## 全検証項目

| ID | 必須 | 状態 | 証拠ID | 承認ID | 理由 |
|---|---|---|---|---|---|
| S01\-C1 | yes | passed | blockbloom\-s01\-c1\-review\-001 | — | passed |
| S01\-C2 | yes | passed | blockbloom\-s01\-c2\-review\-001 | — | passed |

## 移行阻害理由

なし（任意未達・例外は上表を参照）

## 承認参照

- blockbloom\-plan\-001
- blockbloom\-s01\-stage\-001

証拠IDは .adf/evidence/ID.json、承認IDは .adf/approvals/ID.json を参照。
実行環境・日時・終了コード・ログのハッシュは証拠記録、検証条件は対象計画を参照。
ログ本文は転載しない。共有前に理由等の機密情報を確認する。
本レポートは生成時点の判定であり、承認や工程完了を新規発行しない。
