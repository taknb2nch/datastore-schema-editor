# Datastore Schema Editor

Datastore 向けの独自 YAML 定義を Chrome で開き、Kind の配置とプロパティを編集するローカルツールです。[Datastore Console](https://github.com/taknb2nch/datastore-console) はエンティティの閲覧・操作に使います。このエディタは Datastore に接続せず、Go コードの生成は既存の Generator に任せます。

![検証用の CatalogItem、Basket、Order を配置した画面](docs/canvas.png)

## Docker Compose で起動する

イメージ公開後は `compose.yaml` だけを保存し、そのディレクトリで次を実行します。

```sh
docker compose pull
docker compose up -d
```

[ローカル画面](http://127.0.0.1:8080) を開き、終了時は `docker compose down` を実行します。既定のイメージは `ghcr.io/taknb2nch/datastore-schema-editor:latest` です。ホスト側のポートは `.env` の `EDITOR_PORT` で変更できます。

公開前やローカルでの検証時は、リポジトリ直下の `.env` に `EDITOR_IMAGE=datastore-schema-editor:local` を指定し、pull を省略して次を実行します。

```sh
make docker
docker compose up -d
```

## 単一バイナリで起動する

GitHub にログインし、Actions の成功した実行の Artifacts から `datastore-schema-editor-<コミット SHA>` をダウンロードして展開します。保持期限後はソースからビルドしてください。

対象は Linux と macOS の amd64 / arm64、Windows の amd64 です。OS と CPU に合うファイルを選んでください。起動には Go も Node.js も不要です。

```sh
chmod +x datastore-schema-editor
./datastore-schema-editor
```

macOS は darwin、Linux は linux の各 CPU 用ディレクトリで実行します。Windows は PowerShell で `.\datastore-schema-editor.exe` を実行します。Chrome で [ローカル画面](http://127.0.0.1:8080) を開き、終了時は端末で Ctrl+C を押します。

8080 が使用中なら `HTTP_ADDR=127.0.0.1:9090 ./datastore-schema-editor` のように指定します。Windows では PowerShell で `$env:HTTP_ADDR="127.0.0.1:9090"` を設定してから起動します。認証機能はありません。端末内だけで使うため、ループバックを指定してください。

## docker run で起動する

リポジトリ直下で Docker BuildKit を使ってローカルイメージを作成します。

```sh
make docker VERSION=v0.1.0
docker run --rm -p 127.0.0.1:8080:8080 datastore-schema-editor:local
```

コンテナのログに出る未認証の警告と URL はコンテナ内の待受設定です。ホストでは 127.0.0.1 と公開ポートを使って開きます。Ctrl+C で停止します。コンテナは非 root で動作し、YAML 用のボリュームは不要です。Go サーバーは埋め込んだ静的ファイルだけを配信します。YAML の解析・編集・状態管理・保存はブラウザ内で完結します。

## 基本操作

1. **New** で空の定義を作るか、**Open** でローカルの YAML を選びます。未保存なら切り替え前に確認します。読み込みに失敗しても編集中の内容は残ります。
2. **Add Kind** で追加します。左の一覧をクリックすると該当カードへ移動し、一覧またはカードのダブルクリックで編集できます。物理名は一意にします。内部識別名は追加時に自動生成され、改名後も変わりません。
3. **Insert Row** でプロパティを追加し、型を候補から選ぶか入力します。Tab で次の欄へ移動できます。Tags では Add Tag で追加し、ゴミ箱（Remove Tag）で削除します。OK で反映し、Cancel で取り消します。Key、Embedded、Required、Deprecated、説明を設定し、Move Up / Down で順番を調整します。OK で反映し、Cancel で取り消します。Kind の Delete は確認後に確定します。
4. カードをドラッグして配置します。Shift ＋ 背景ドラッグで範囲選択し、選択枠をドラッグすると一括移動できます。背景ドラッグでパン、ホイールでズーム、1:1 で等倍、Fit View で全体を表示します。Compact / Detailed は全体、カードの ＋ / − は個別に切り替えます。
5. **Save** で YAML をダウンロードします。元ファイルへの直接上書きや自動保存はありません。ブラウザにダウンロードを依頼した後の中断やディスク書き込み失敗は検知できません。

定義・カード移動・簡易／詳細表示の変更で Unsaved が点灯します。Save は `editor.cards` に各カードの座標と表示モードを記録します。ズーム・パン・等倍・Fit View・パネル開閉・選択は一時的で、保存結果に影響しません。Open ではカードを復元し、パネル展開・未選択で、カード全体の左上に余白を取って 100% で表示します。画面外のカードも含めて見るには Fit View を使います。

## 制約と互換性

- 1 ファイル単位で扱います。登録順、プロパティ順、未知項目、空値を保持し、変換可能な `tag` は `tags` に統一します。コメント位置や書式は変わることがあります。再保存が安定しない場合などは出力を止めます。
- 改名・削除時の参照警告は文字列による推定です。参照は自動更新しません。手動配置後の詳細表示ではカードが重なる場合があります。Undo / Redo、グループ、imports・settings の編集は未対応です。
- React と TypeScript で UI と操作を分離し、React Flow でキャンバスを操作します。yaml の Document で元の定義を部分更新し、Vite のビルド結果を Go の embed で組み込みます。[仕様](docs/SPEC.md) と [開発計画](docs/PLAN.md) も参照してください。

### v0.1.0 の検証範囲

- 初期表示の変更前に Chrome 161 の E2E を実施し、読み込み時の全体表示、パネル展開、未選択、配置・表示モードの復元、一時操作前後の保存結果の一致を確認しました。提供モデルと yaml.v3 v3.0.1 で原本、未編集保存、詳細表示、部分編集、新規作成、Kind 追加後の Unmarshal → Normalize → Validate が成功しました。

- 永続化仕様の変更前に Linux amd64 の単一バイナリと Docker で Chrome for Testing 161 の E2E を実施しました。32 Kind × 24 プロパティの閲覧・移動・編集・保存、別ブラウザコンテキストでの復元を含みます。Compose でも起動・停止を確認しました。公開ジョブではイメージを再ビルドします。Docker の arm64 版を含む他の対象 OS・CPU はビルドのみで、起動は未確認です。別端末での動作は未確認です。
- 変更前の検証では提供モデルと yaml.v3 v3.0.1 を一時 Go モジュールで使用し、実サンプル原本、未編集保存、当時の表示設定付き、Kind とプロパティの論理名変更、新規の空定義と Kind 追加後で Unmarshal → Normalize → Validate が成功しました。既存定義は正規化後、意図した変更以外が一致しました。新規 settings は [SPEC §3.3](docs/SPEC.md) の既定値です。実資料は通常のテストや配布物に含めません。
- ユーザー実環境では Phase 5.5 以前の保存 YAML で既存 Generator の Go コード生成に成功しています。開発環境には本体がなく、現行のカード設定を含む出力でのコード生成は未確認です。初期版の互換性確認はこの点が残っています。

## ソースからのビルドとテスト

Go 1.23 以上（検証は 1.27）、Node.js 24、npm、GNU Make、Python 3.10 以上を使用します。

```sh
make build
./bin/datastore-schema-editor
```

ルートで Make を実行します。Vite の出力先は frontend/dist です。Makefile と Dockerfile が成果物を backend/web/dist にコピーし、backend/web/embed.go が静的ファイルを組み込みます。Go のエントリーポイントは backend/cmd/datastore-schema-editor です。

クローン直後に backend で Go コマンドを直接使う場合は、先にルートで `make frontend` を実行してください。

初回と依存定義の変更時に npm ci を実行します。開発用の Vite は `make dev` で起動できます。実資料の確認には Go 配信を使ってください。

```sh
make test
frontend/node_modules/.bin/playwright-core install chromium --no-shell
make test-e2e
```

`make test` は型検査、ビルド、TypeScript・Go・レビュー処理のテストを行います。Linux の Chrome には libasound2 等の共有ライブラリが必要です。`make test-chrome` も同じ E2E を実行します。起動済みの上記コンテナには `EDITOR_URL=http://127.0.0.1:8080 VERSION=v0.1.0 node frontend/tests/chrome.mjs` を使います。`make clean` は bin、frontend/dist、backend/web/dist を削除します。

## バージョンと配布準備

`make version` は HEAD の vX.Y.Z タグを表示し、該当タグがない場合や作業ツリーに変更がある場合は dev です。Makefile の VERSION をフロントエンドに渡して一覧下部に表示します。タグなしで配布候補を試すには `make binaries VERSION=v0.1.0` を実行します。以前の成果物を残したくない場合は先に `make clean` を実行してください。5 種類のバイナリとライセンス文が bin/release にできます。`make build` と `make docker` でも同じ指定が使えます。

[GitHub Actions](.github/workflows/release.yaml) は手動実行または vX.Y.Z タグの push でテストし、バイナリとライセンス文、SHA256SUMS を Actions の成果物に保存します。ブランチ指定時は dev です。手動実行ではイメージを公開しません。

### GHCR への公開

1. 最終確認後に管理者が main の承認済みコミットへ未使用の安定版タグ（例 `v0.1.0`）を付けて push します。タグ作成権限は信頼できる管理者に限定してください。
2. テスト成功後、Actions が GITHUB_TOKEN を使い Linux amd64 / arm64 を `ghcr.io/taknb2nch/datastore-schema-editor` に公開します。タグ名がバージョンになり、最高の安定版だけが latest を更新します。GitHub Release の作成は不要です。
3. 初回は GitHub Packages でリポジトリの関連付けと公開範囲を確認し、一般配布時に Public に設定します。バージョンタグと latest の両方を `docker buildx imagetools inspect` で確認します。

## ライセンス

本体は [MIT](LICENSE) © 2026 taknb2nch。起動後はバイナリ・Docker ともに [本体](http://127.0.0.1:8080/LICENSE.txt)、[第三者ライセンス](http://127.0.0.1:8080/THIRD_PARTY_NOTICES.txt)、[React Flow](http://127.0.0.1:8080/licenses/react-flow.txt) を参照できます。ポートを変更した場合は URL も変更してください。

Go 側は標準ライブラリのみです。ビルド時に Go の LICENSE・PATENTS と npm の本番依存のライセンスを収録します。GitHub のロゴはリポジトリへのリンクに使用しています。[GitHub のブランドガイド](https://brand.github.com/foundations/logo) を参照してください。
