# Datastore Schema Editor（技術検証）

Go 1.23 以上、Node.js 24、npm、Make を使用する。リポジトリ直下で以下を実行し、Chrome で http://127.0.0.1:8080 を開く。終了は Ctrl+C。

```sh
make build
./bin/schema-editor
```

初回と依存定義変更時は npm ci を実行する。配布に必要なのはバイナリのみ。開発時はビルド後に `npm run dev` で Vite を起動できる。実データの確認には Go の配信を使う。

- `make test` で型検査、ビルド、YAML、Go 配信、レビュー処理のテストを実行する。
- `node_modules/.bin/playwright-core install chromium --no-shell` で Chrome for Testing を用意し、8080 を空けて `make test-chrome` を実行する。Linux では libasound2 等の Chrome 用共有ライブラリが必要。
- `make clean` で bin と dist を削除する。

## Phase 1 の選定と検証

- Go 標準の embed と HTTP サーバーでビルド済みファイルをループバックに配信する。ブラウザの File、Blob、ダウンロード機能でローカル処理できるため、YAML 操作用 API は設けない。
- React と TypeScript で UI と型付き操作を分離し、Vite で静的配信用にまとめる。React Flow はドラッグ、範囲選択、パン、ズームを標準で扱える。Chrome for Testing 161 で固定カードの移動・パン・ズーム、ファイル選択・ダウンロード・再保存、構文エラー時のダウンロード抑止、ファイル操作中の通信がないことを確認した。
- 検証画面の固定カードは YAML と独立している。定義・配置・表示モードの変更は `src/state.ts` の reducer と単体テストで検証した。画面との接続は後続で行う。ドラッグ中は一時座標だけを描画し、終了時に対象全件の座標を一つの操作として渡す。定義変更は文書を複製してから適用する。履歴、表示設定の永続化、タグ変換、編集 UI は今回の対象外。
- yaml の Document はマッピング順、未知項目、コメントを残して特定の値だけ変更できる。整数は BigInt で読み、出力時には YAML 1.1 で別の型になる文字列も引用する。構文エラーや警告、再保存で出力が変わる場合はダウンロードを止める。コメント位置の完全保持は保証しない。値・型・順序の変化や小数の表記変更を検出した場合も出力を止める。
- 実サンプルをローカルで未編集のまま、または先頭 Kind の lName だけ変更して保存し、再解析後の値・Kind 順・プロパティ順と再保存の出力一致を確認した。未知項目、コメント、空値、大整数は独立データでも検証した。
- 一時 Go モジュールで提供モデルと yaml.v3 v3.0.1 を使用し、原本と両出力を Unmarshal → Normalize → Validate の順で検証した。正規化後のモデルは意図した変更以外一致した。Normalize 前の Validate は原本でもキーのタグ判定に失敗する。Generator 本体がなくコード生成は未確認。editor の互換性は Phase 2 で扱う。
