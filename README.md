# actions

自分のリポジトリで共通に使う GitHub Actions の action。

| ディレクトリ | 内容 |
|---|---|
| [`autofix/`](autofix/README.md) | PR の生成ファイル（`mise.lock`、`actions.lock`、terraform-docs の README）を作り直して push する。Terraform の整形と lock ファイルの更新もできる |

バージョンはリポジトリ全体で 1 つ。`v1.0.0` の形のタグを打ち、使う側は commit の SHA で固定する。

## 開発

```sh
mise install
pnpm install
pnpm run typecheck && pnpm run lint && pnpm test
```
