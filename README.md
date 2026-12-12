# My First Cube Solve

My First Cube Solve は、MirIS メソッドを学ぶタップゲームと日本語教材です。Conrad Rider 氏の MirIS メソッドに沿って、基礎知識、右手と左手の基本回転、全7ステップを学べます。考案者に感謝します。本教材は独自制作の非公式日本語ガイドです。 [原典](https://cube.rider.biz/) [考案者の補足](https://www.speedsolving.com/threads/mirrored-inverse-sexy-method-miris.61629/)

## 起動と公開

Node.js 20.19 以上。端末で次のコマンドを実行します。

```sh
npm ci
npm run dev
```

表示されたURLの `/ja/` を開きます。`/` も日本語教材に移動します。

```sh
npm run build
npm run preview
```

最初に開くゲームでは、センター、辺、角の見分け方から最後の2コーナーまでをタップ操作で練習できます。メニューからフリー挑戦や既存教材へ移動できます。「観戦」では解き方を通して見られ、「手もとでやる」では35の局面例を参照できます。「手順カード」はPNG、印刷、PDFとして保存できます。

`/ja/?editor=1` でシナリオ・スタジオを開きます。実寸のスマホ枠で動作を試し、局面や文言を編集できます。開発サーバーを localhost で開くと `src/scenarios/campaign.json` に直接保存できます。JSONのインポートとダウンロードは公開版でも利用できます。

### キューブの実験室

`/lab/` でハーネス駆動の教材を開きます。右上のメニューから自由操作、パーツ探し、移動ガイド、白い辺1個、デイジー、白十字の自力課題、工程別のお手本を選べます。ゲームの進捗は変わりません。詳しくは [実験室の仕様と検証](docs/lab.md) を参照してください。

### Cloudflare Pages

**完成したビルドを直接アップロードする場合。** Cloudflareダッシュボードの **Workers & Pages → Create application → Get started → Drag and drop your files** で、`npm run build` が作った `dist` フォルダー、または `dist` の中身を圧縮したZIPをアップロードします。`index.html` がZIP直下にあることを確認し、**Deploy site** を選びます。公開後は `https://<プロジェクト名>.pages.dev/` が日本語教材へ移動します。すでにPagesでGit連携している場合は、次のGit連携手順を使います。 [Cloudflareの直接アップロード手順](https://developers.cloudflare.com/pages/get-started/direct-upload/#drag-and-drop)

**GitHubから自動公開する場合。** 教材の変更をGitHubの公開対象ブランチへ反映し、**Workers & Pages → Create application → Continue to Pages → Import an existing Git repository** からリポジトリを選びます。既存のPagesプロジェクトを使う場合は、そのプロジェクトのビルド設定を下記に更新します。 [CloudflareのGit連携手順](https://developers.cloudflare.com/pages/get-started/git-integration/)

| 設定 | 値 |
| --- | --- |
| Production branch | 公開するブランチ（通常 `main`） |
| Root directory | リポジトリ直下（既定） |
| Build command | `npm run build` |
| Build output directory | `dist` |
| Node.js | ビルド環境の `NODE_VERSION=22` |


## 検証

```sh
npm run check
npm test
npm run harness
npm run verify:miris -- --count 12000
npm run miris -- scramble --seed 42
npm run miris -- solve --seed 42 --json
```

`npm run harness` は既存の `harness:legacy` と新しい `harness:lab` を順に実行します。既存の41クエストは375×620と390×844で自動プレイします。ミッションの最短手数はシナリオの `controls` と保護条件を使った探索の結果です。画面上で追加できる全操作を含む最短性は保証しません。実験室の検証には320×568も含みます。Chromiumの実行ファイルは `CHROMIUM` 環境変数で指定できます。

従来教材のブラウザ検証は、公開用ビルドの配信と Chromium のデバッグポートを用います。実行方法、教材の情報設計、原典との照合、検証結果は [教材の設計・検証記録](docs/trainer.md) を参照してください。回転エンジンとCLIの契約は [解法エンジンの設計](docs/miris-engine.md) にあります。

## 構成

- `src/lab/` に独立した練習画面と学習条件、`test/harness/` にブラウザ操作と品質判定を配置
- `src/game/` にタップゲームとスタジオ、`src/scenarios/` に41クエストとシナリオモデルを配置
- `src/trainer/lessons.js` に教材の日本語、ケースと確認事項を定義
- `src/trainer/fixtures.js` でエンジンの解法履歴から例を再現
- `src/trainer/diagram.js` で学習画面とチートシートの図を描画
- `src/engine/` にキューブの状態、回転と MirIS のルールを実装

コミットメッセージ、プルリクエストのタイトルと本文は英語で記載します。
