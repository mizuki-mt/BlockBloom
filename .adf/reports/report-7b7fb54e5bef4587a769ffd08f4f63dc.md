# ADF 検証レポート

## 判定

| 項目 | 値 |
|---|---|
| schema_version | 1 |
| project_id | BlockBloom |
| stage_id | S03 |
| framework_version | 1\.0\.0\-rc\.1 |
| plan_hash | 9a7902a3423211962cfd072b87008d0cfff61ae09be691ac5256eebb605153e2 |
| snapshot_id | d82ec1c9450ec5d169ed0a8b0c513205744692727d4abdd0f171aa6f1ebe1503 |
| generated_at | 2026\-12\-06T13:40:21\.690190\+00:00 |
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
| S03\-C1 | yes | passed | blockbloom\-s03\-c1\-review\-001 | — | passed |
| S03\-C2 | yes | passed | f0714597f017445896328cb3d6308a23 | — | passed |

## 移行阻害理由

なし（任意未達・例外は上表を参照）

## 承認参照

- blockbloom\-plan\-001
- blockbloom\-s03\-stage\-001

証拠IDは .adf/evidence/ID.json、承認IDは .adf/approvals/ID.json を参照。
実行環境・日時・終了コード・ログのハッシュは証拠記録、検証条件は対象計画を参照。
ログ本文は転載しない。共有前に理由等の機密情報を確認する。
本レポートは生成時点の判定であり、承認や工程完了を新規発行しない。
