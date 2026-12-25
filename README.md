# actions

自分のリポジトリで共通に使う GitHub Actions の action。

| ディレクトリ | 内容 |
|---|---|
| [`autofix/`](autofix/README.md) | PR の生成ファイル（`mise.lock`、`actions.lock`、terraform-docs の README）を作り直して push する。Terraform の整形と lock ファイルの更新もできる |

バージョンはリポジトリ全体で 1 つ。使う側は、リリースのタグが指す commit の SHA で固定する。

## リリース

main に入った commit から、release-please が次のバージョンと `CHANGELOG.md` を書いたリリースの PR を作り、更新し続ける。その PR をマージすると、`v1.0.0` の形のタグと GitHub Release ができる。

バージョンは commit のタイトル（Conventional Commits）で決まる。`feat` はマイナー、`fix` はパッチ、`feat!` のような互換性のない変更はメジャーを上げる。`docs` や `ci` だけではリリースの PR を作らない。

リポジトリの Settings > Actions > General で「Allow GitHub Actions to create and approve pull requests」をオンにしておく。オフだと、リリースの PR を作れずに落ちる。

## 開発

```sh
mise install
pnpm install
pnpm run typecheck && pnpm run lint && pnpm test
```
