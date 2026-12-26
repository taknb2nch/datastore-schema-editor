# Datastore Schema Editor

Google Cloud Datastore 向けの独自 YAML フォーマットで記述したスキーマを、ブラウザで閲覧・編集するローカルツールです。
Datastore には直接接続しません。YAML の読み込み、編集、検証、保存はブラウザ内で完結し、ファイルの内容をサーバーに送信しません。

![Kind の配置とプロパティを表示したキャンバス](docs/canvas.png)

## 主な機能

- Kind をカードで一覧表示し、ドラッグで自由に配置。複数選択や簡易・詳細表示の切り替えにも対応します。
- Kind の物理名・論理名や、プロパティの型・キー・タグ・定義順を編集できます。
- 定義とカードの配置・表示モードを 1 つの YAML に保存し、次回開いたときに復元できます。

## 起動方法

次のいずれかの方法で起動し、Chrome で <http://127.0.0.1:8080> を開きます。

### Docker Compose

[compose.yaml](compose.yaml) を保存し、そのディレクトリで実行します。

```sh
docker compose pull
docker compose up -d
```

停止するには `docker compose down` を実行します。ポートは同じディレクトリの `.env` に `EDITOR_PORT=9090` のように指定できます。

### docker run

```sh
docker run --rm -p 127.0.0.1:8080:8080 ghcr.io/taknb2nch/datastore-schema-editor:latest
```

Ctrl+C で停止します。

### 単一バイナリ

GitHub にログインし、[Actions](https://github.com/taknb2nch/datastore-schema-editor/actions/workflows/release.yaml) の成功した実行から Artifacts をダウンロードして展開します。OS と CPU に合うディレクトリで実行してください。

Linux（linux）・macOS（darwin）には amd64 / arm64 用のバイナリがあります。

```sh
chmod +x datastore-schema-editor
./datastore-schema-editor
```

Windows（amd64）では PowerShell で `.\datastore-schema-editor.exe` を実行します。いずれも Ctrl+C で停止します。

ポートを変更するには、起動前に環境変数 `HTTP_ADDR` を `127.0.0.1:9090` などに設定します。

## 基本操作

1. **New** で新規作成するか、**Open** で既存の YAML を開きます。
2. **Add Kind** で Kind を追加します。既存の Kind はカードをダブルクリックして編集します。
3. **Insert Row** でプロパティを追加し、名前や型を入力して **OK** で反映します。
4. カードをドラッグして配置します。**Detailed** でプロパティを表示し、**Fit View** で全体を見渡せます。
5. **Save** で YAML をダウンロードします。自動保存や元ファイルへの上書きは行いません。

## 利用上の注意

- 認証機能はありません。ポートはローカル端末内だけに公開してください。
- 保存時に変換可能な `tag` は `tags` に統一されます。書式やコメントの位置が変わることがあります。
- Kind の改名・削除時に参照先は自動更新されません。プロパティの型や生成設定を確認してください。

## ソースからのビルドと開発

Go 1.23 以上、Node.js 24、npm、GNU Make、Python 3.10 以上を用意し、リポジトリ直下で実行します。

```sh
make build
./bin/datastore-schema-editor
```

フロントエンドの開発サーバーは `make dev`、型検査とテストは `make test` で実行できます。

## 関連プロジェクト

- [Datastore Console](https://github.com/taknb2nch/datastore-console) — Datastore のエンティティを閲覧・編集するローカルツール

## License

[MIT License](LICENSE)
