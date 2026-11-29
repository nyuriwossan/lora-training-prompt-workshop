# LoRA学習プロンプト工房

LoRAに覚えさせたい特徴と、固定させたくない属性を分け、学習画像セット全体の配分を設計する静的Webアプリです。

## 制作の流れ

初心者モードでは、学習目的・制作環境・枚数・覚えさせたい特徴を選ぶと、髪型・衣装・背景・構図の候補と配分を設計できます。詳細設計モードも同じプロジェクトを使います。画像の選定後はLoRA検証室で同一条件の比較セットを作り、制作記録から公開用の説明文を出力できます。

[改修内容・テスト結果・画面キャプチャ](docs/major-release.md) ／ [6工房の辞書マニフェスト](docs/data-manifest.json)

## 主な機能

- 最大剰余方式による均等・指定比率配分
- 最低／最大件数、禁止ペア、最大連続回数、乱数シード
- 環境別の数値重み・括弧強調・ネガティブ出力
- プロンプト本文だけをコピーする独立カード
- 生成済み／採用／保留／不採用と不採用理由の管理
- 採用画像だけでの再集計と、不足属性を優先した追加生成
- 偏り診断、LocalStorage自動保存、JSONバックアップ／復元

添付した画像は端末内のIndexedDBに保存します。採用診断は手動で確認した画像属性を使います。JSONには画像以外の制作データと画像参照を含みます。

## ローカル確認

Node.js 22.13以上を用意し、依存関係をインストールしてから開発サーバーを起動します。

```bash
pnpm install
pnpm dev
```

自動テストと本番ビルドは次で確認できます。

```bash
pnpm test
pnpm typecheck
pnpm build
pnpm exec next build
```

ブラウザ回帰試験は、静的出力をHTTP配信した状態でPythonのPlaywrightとChromiumを使用します。

```bash
WORKSHOP_TEST_URL=http://127.0.0.1:4173/lora-training-prompt-workshop/ python tests/browser_smoke.py
```

辞書の再取り込みは、マニフェストのSHAに合わせた6リポジトリを同じ親ディレクトリに用意し、Node.js 24で `node scripts/import-catalog.mjs /path/to/checkouts` を実行します。

## GitHub Pages

このリポジトリをGitHubへpushし、Repository Settings → Pages → Source で **GitHub Actions** を選びます。`main`ブランチへのpush時に同梱のワークフローがビルド・公開します。

## ライセンス

MIT License
