# secretary-kit

利用者一人一人に合わせて機能と振る舞いを選んで組み立てる、チャット型秘書の土台です。

開発は自動ループで進めています。準備中のため、秘書としての使い方はまだありません。

## 開発の進め方

コードは主に Claude による自動ループが書き、PR の作成、レビュー、修正までを行います。マージは人が判断します。

- PR は小さく保つ（テストと自動生成ファイルを除いて 200 行、10 ファイルまで。CI で検査）
- main は保護し、PR と CI の成功を必須にする
- 個人情報と秘密情報はコミットしない（`local/` と `.env` は Git の管理外。push 前と CI で gitleaks を実行）

Claude 向けの決まりは [CLAUDE.md](CLAUDE.md) にあります。

## 必要なもの

- Node.js 24 以上
- pnpm（`corepack enable` で `package.json` の版が使われます）
- [gitleaks](https://github.com/gitleaks/gitleaks)（push 前の秘密情報の検査に使います。Windows は `winget install Gitleaks.Gitleaks`）

```sh
pnpm install   # pre-push hook も有効になります
pnpm check
```

## Claude の利用について

この秘書は、利用者の PC にインストールした Claude Code を呼び出して返答する予定です。

- Claude Code には、利用者それぞれが自分のアカウントで認証してください
- この秘書は Claude のログイン情報やトークンを読み取らず、保存もしません
- この秘書をホストして他の人に提供することは想定していません
- このプロジェクトは Anthropic とは関係のない個人のプロジェクトです

## License

MIT
