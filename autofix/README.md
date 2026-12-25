# autofix

PR で変わったファイルに合わせて生成ファイルを作り直し、差分を PR のブランチに push する GitHub Actions の action。対象は `mise.lock`、`.github/workflows/actions.lock`、`terraform/**/README.md`（terraform-docs）。`fix-terraform: "true"` を渡すと、`terraform fmt` の整形と `.terraform.lock.hcl` の更新もする。

| action | 役割 |
|---|---|
| `detect` | PR で変わったファイルから、作り直すかどうか（`regenerate`）と、`mise lock` も実行するか（`lock-mise`）を決める |
| `update` | 生成ファイルを作り直し、差分があれば commit して push する。push したら `pushed` が `true` になる |

どちらもランナーに付属の Node 24 で TypeScript を直接実行する。ビルドも実行時の依存もない。

## 使い方

<!-- x-release-please-start-version -->
```yaml
autofix:
  runs-on: ubuntu-26.04
  permissions:
    contents: read
    pull-requests: read # detect
  outputs:
    pushed: ${{ steps.update.outputs.pushed }}
  steps:
    - id: detect
      uses: NaokiTsuchiya/actions/autofix/detect@<SHA> # v1.1.0

    - id: app-token
      if: ${{ steps.detect.outputs.regenerate == 'true' }}
      uses: actions/create-github-app-token@<SHA>
      with:
        client-id: ${{ secrets.APP_CLIENT_ID }}
        private-key: ${{ secrets.APP_PRIVATE_KEY }}
        permission-contents: write
        permission-workflows: write

    - if: ${{ steps.detect.outputs.regenerate == 'true' }}
      uses: actions/checkout@<SHA>
      with:
        ref: ${{ github.head_ref }}
        token: ${{ steps.app-token.outputs.token }}

    # mise と gh actions-lock をここで入れる

    - id: update
      if: ${{ steps.detect.outputs.regenerate == 'true' }}
      uses: NaokiTsuchiya/actions/autofix/update@<SHA> # v1.1.0
      with:
        lock-mise: ${{ steps.detect.outputs.lock-mise }}
```
<!-- x-release-please-end -->

## 呼び出す側に残すもの

- **App トークンの発行と checkout。** この action には App の秘密鍵を渡さない。push は checkout が残した認証情報で行う（`persist-credentials: false` にしない）
- **mise と `gh actions-lock` の導入。** 版は呼び出す側のリポジトリが決める。`gh actions-lock` は、検証（`--verify`）と同じ版で lockfile を作る必要がある
- **mise のタスク `generate:terraform-docs`。** terraform-docs を回すディレクトリは、リポジトリごとに違う

`mise.lock` を作り直すのは、`.mise.toml`、`mise.lock`、`.github/actions/setup-mise/action.yml` のどれかが変わったときだけ。

## Terraform の整形と lock ファイル

`update` に `fix-terraform: "true"` を渡すと、README を作り直す前に次を実行し、ほかの生成ファイルと同じ commit に入れる。

- `terraform fmt -recursive terraform`
- provider の制約か `.terraform.lock.hcl` が変わった root で、`terraform providers lock`。制約と合わない版が lock ファイルに残っていれば、その provider だけを消して選び直す

root は、`terraform/` の下で `.terraform.lock.hcl` か、`backend` / `cloud` ブロックのある `.tf` を持つディレクトリ。root が相対パスで呼ぶ module（module が呼ぶ module も）の変更は、その root の変更として扱う。一覧の設定は要らない。

platform は `terraform-platforms`（空白区切り。既定は `linux_amd64 linux_arm64 darwin_arm64`）で変える。Terraform は `mise exec` で動かすので、`.mise.toml` に `terraform` が要る。変わったファイルの一覧を読むので、job に `pull-requests: read` が要る。
