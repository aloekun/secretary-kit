# CLAUDE.md

このリポジトリで作業する Claude（人との対話、自動ループのどちらでも）が守ること。

## リポジトリの目的

利用者一人一人に合わせて機能と振る舞いを選んで組み立てる、チャット型秘書の土台を作る。個々の秘書は、この土台に設定と機能を選んで載せて作る。

## コマンド

| コマンド                                    | 内容                                                                                             |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `pnpm install`                              | 依存を入れる                                                                                     |
| `pnpm check`                                | lint、整形の確認、型チェック、テストをまとめて実行する                                           |
| `pnpm format`                               | Prettier で整形する                                                                              |
| `node scripts/check-pr-size.ts origin/main` | PR の大きさを測る                                                                                |
| `pnpm secret-scan`                          | まだ push していないコミットを gitleaks で検査する。push 前に pre-push hook でも自動で実行される |

作業を終える前に `pnpm check` を通す。

## 守ること

- 1 回の作業では 1 つのことだけを扱う
- PR は、テストと自動生成ファイルを除いて変更 200 行、10 ファイル以内に収める。超えそうなら作業を分け、残りは次の PR に回す。CI の `PR size` で検査している
- main には直接 push しない。ブランチを切り、PR を作る。マージはリポジトリ所有者が行う
- 個人情報（本人の設定、会話の記録、予定、メールアドレスなど）や秘密情報をコミットしない。これらは `local/` か `.env` に置く。どちらも `.gitignore` で除外している。見本が要るときは個人情報を含まない例を書く（`.env.example` など）
- `git push --no-verify` などで pre-push hook を飛ばさない。gitleaks が検出したら push せず、検出した内容をコミットから取り除く
- 依存パッケージを追加する、設計や仕様の解釈を決める、セキュリティや個人情報に関わる変更をするときは、自分で決めずにリポジトリ所有者に確認する
- Claude のログイン情報やトークンを読み取ったり保存したりするコードを書かない
- 検査や決まりのファイル（`.github/`、`.githooks/`、`.claude/`、`.gitleaks.toml`、`.gitignore`、PR の大きさの検査、`CLAUDE.md`、`package.json`、lint や型チェックの設定など）を変える PR は、CI の `Protected files` で所有者の承認待ちになる。検査を通すために検査を緩めない

## 書き方

- TypeScript で書く。tsconfig は strict で、`noUncheckedIndexedAccess` と `exactOptionalPropertyTypes` も有効
- `src/` の相対 import は `.js` 拡張子で書く。Node で直接実行する `scripts/` は `.ts` 拡張子で書く
- テストは対象と同じ場所に `*.test.ts` として置く（Vitest）
- コミットメッセージ、PR、文書は日本語で書く
