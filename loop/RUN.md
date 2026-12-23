# 1 回分の作業の手順

自動ループ（定期実行と手動起動）は、この手順に上から従う。リポジトリ所有者は実行中にいないので、質問はできない。判断に迷ったら「止める」を選ぶ。

1 回の実行には上限（作業時間 60 分、ツール呼び出し 200 回）がある。hook（`scripts/hooks/budget.ts`）が数え、上限に達したら知らせる。知らされたら新しい作業は始めず、「止める」の手順で片付けて終える。クラウドでは実行の始まりから通算する（対話では、人がメッセージを送るか、AskUserQuestion に答えると数え直す）。質問を自動で閉じる設定（`askUserQuestionTimeout`）と、質問に自動で答える hook や SDK（`canUseTool` など）は使わない。人が答えていなくても数え直し、上限をすり抜けるため。

クラウドでは GitHub の GraphQL が使えないので、`gh pr` と `gh issue` は断られる。PR の作成、本文の変更、コメントは REST の `gh api` で行う（例: 本文の変更は `gh api -X PATCH repos/<owner>/<repo>/pulls/<PR 番号> -F body=@<ファイル>`、draft PR の作成は `gh api repos/<owner>/<repo>/pulls -f title=... -f head=... -f base=main -F body=@<ファイル> -F draft=true`）。

## 1. 状況を読む

1. main に切り替えて最新にする（`git switch main && git pull`）。以降のブランチは main から切る
2. `CLAUDE.md`、`docs/spec.md`、`loop/worklist.json` を読む
3. `loop/progress.md` の末尾の節と、`git log --oneline -10` を読む
4. 開いている PR のうち、ブランチ名が `loop/` で始まるものを調べる。これらは前の回までに扱った項目で、マージされるまで main の `loop/worklist.json` には状態が反映されていない。それぞれの PR のブランチにある `loop/worklist.json` の状態と、`loop/progress.md` の末尾の節も読む

## 2. 項目を選ぶ

- `loop/worklist.json` で、上から最初の `todo` の項目を 1 つだけ選ぶ。ただし、開いている `loop/` の PR が扱っている項目は、main で `todo` でも飛ばす
- 選べる項目が無ければ何もせず、その回を終える。進捗ファイルにも書かず、PR も作らない

## 3. 仕様に照らす

選んだ項目が次のどれかに当たるなら、実装せずに「止める」へ進む。

- 項目を作るのに、`docs/spec.md` に無い機能、要件、仕様、設計の決定が要る
- `docs/spec.md` の要件や、作業リストの項目の内容を変えたり消したりする必要がある
- 依存パッケージの追加、セキュリティや個人情報に関わる変更、検査や決まりのファイル（`.github/`、`.claude/`、`scripts/hooks/`、`.githooks/`、`.gitleaks.toml`、`.gitignore`、`package.json`、`scripts/pr-size.ts`、`scripts/check-pr-size.ts`、`scripts/worklist.ts`、`CLAUDE.md`、`docs/spec.md`、`loop/RUN.md`、`loop/UNBLOCK.md`、`loop/plan-template.md`、`REVIEW.md`、lint、型チェック、テストの設定）の変更が要る
- 項目の「確かめ方」が無い、または実行できる形にできない
- 項目の「確かめ方」を全部満たすと、変更がテストと自動生成ファイルを除いて 200 行か 10 ファイルを超えそう。この場合は「提案」に、項目をどう分けるかを書く

当たるかどうか判断できないときも止める。

## 4. 計画を書く

1. main から `loop/<項目の ID>` という名前のブランチを切る（例: `loop/W-001`）
2. `loop/worklist.json` で、その項目の `status` を `in_progress` にしてコミットし、push する
3. `loop/plan-template.md` の書式で計画を書き、それを本文にして draft PR を作る
   - 確かめ方は、項目の `verify` を、実行できるテストやコマンドに具体化する。`verify` を減らしたり変えたりしない
4. `loop/worklist.json` で、その項目の `pr` に draft PR の番号を書いてコミットし、push する
5. 計画を書いたら、承認を待たずに同じ回のうちに「5. 実装する」へ進む

## 5. 実装する

1. 計画の「作るもの」だけを、テストと一緒に実装する。途中で「3. 仕様に照らす」のどれかに当たると分かったら「止める」へ進む
2. 計画の「確かめ方」を 1 つずつ実際に行い、できたものに PR の本文でチェックを付ける
3. `pnpm check` を通す
4. コミットし、`node scripts/check-pr-size.ts origin/main` で大きさを測る。上限を超えたら「止める」へ進み、「提案」に項目の分け方を書く
5. push し、手元とリモートが揃ったことを `git status -sb` で確かめる

## 6. レビューを受ける

レビューは、実装とは別の文脈で動くレビュー役（`.claude/agents/pr-reviewer.md`）が必ず行う（F-13）。自分で見直して済ませない。

今はこの手順と Claude Code の判断に任せている。レビュー役を飛ばして先へ進んだことが分かったら（結果のコメント `<!-- loop-review:v1 -->` が無いまま PR を仕上げた、など）、所有者は、レビューの段を [takt](https://github.com/nrslib/takt)（ルールで段を進める OSS のワークフローツール）で強制する作りに切り替える。参考は [claude-code-hook-test](https://github.com/aloekun/claude-code-hook-test/) の `.takt/workflows/pre-push-review.yaml`。

CodeRabbit は PR ごとに 1 回だけ、実装を push した直後に起動し、レビュー役と並行して動かす。頼み直さない。CodeRabbit は draft の PR を自動ではレビューしないので、push しても 2 回目は走らない。

1. `node scripts/coderabbit-wait.ts start <PR 番号>` で CodeRabbit を起動し、出力の 1 行目の時刻を控える
2. Agent ツールで `pr-reviewer` を起動する。渡すのは PR 番号だけ。実装の説明、自分の結論、見てほしい点は書かない（判断が引きずられるため）
3. 報告が返るまで待つ。その間、作業ツリーを変えない。失敗したり、報告の無いまま終わったりしたら、1 回だけ起動し直す。それでも報告が無ければ「止める」へ進む。実行の上限はレビュー役と共有なので、レビューの途中で上限に達したら起動し直さず、届いた報告を 8 の書式で残して「止める」へ進む
4. `node scripts/coderabbit-wait.ts wait <PR 番号> <1 の時刻>` を、出力の 1 行目が `pending` でなくなるまで繰り返す。1 回は 10 分以内に終わるので、Bash ツールの `timeout` を `600000` にして実行する（既定の 2 分では途中で打ち切られる）。起動から 20 分で `timeout` になる
   - `reviewed`: CodeRabbit の指摘を `gh api repos/<owner>/<repo>/pulls/<PR 番号>/reviews` と `.../pulls/<PR 番号>/comments` で読む。どちらも `--paginate` を付けて全ページ読む。クラウドでは `gh pr` が使えないので `gh api` を使う
   - `no_findings`: 指摘 0 件
   - `rate_limited`、`timeout`、スクリプトが失敗した: PR の本文に「CodeRabbit 未レビュー」と書いて進む
5. 指摘を振り分ける（F-07、F-08、F-09）
   1. レビュー役と CodeRabbit の指摘を 1 つの一覧にし、同じ内容は 1 つにまとめる
   2. `REVIEW.md` の「提案と指摘を分ける」に当たるものを「提案」に分ける。出どころが提案と書いたか指摘と書いたかではなく、内容で分ける。残りの指摘に `REVIEW.md` の「難易度」で難易度を付ける。出どころが付けた重大度や難易度は参考にとどめ、付け直したら理由を残す
   3. 推測や未確認と書かれた指摘は、再現を試し、その結果を理由に書く
   4. 高が 1 件でもあれば、低・中も直さずに、すべての振り分けを 8 の書式で書き、「提案」を PR の本文の「提案」に足してから「止める」へ進む。止めた理由に高の指摘を書く
   5. 高が無ければ、低は直す。中は `REVIEW.md` の基準で直すか見送るかを決める
   6. 「提案」は実装せず、PR の本文の「提案」に足す
6. コードを直したら、`pnpm check` を通し、コミットして push し、`pr-reviewer` をもう 1 回だけ起動する。CodeRabbit の指摘を直した分もここで確かめる。渡すのは PR 番号、「再レビュー」、直したコミットの範囲（例: `abc1234..def5678`）だけ。待ち方は 3 と同じ
7. 再レビューの指摘も、5 の 1〜3 で振り分ける。直すべき中か高が 1 件でもあれば、低も直さずに「止める」へ進む。無ければ低を直し、`pnpm check` を通し、コミットして push する。`REVIEW.md` の基準で見送る中と「提案」は、8 のコメントと PR の本文の「提案」に記録するだけで進む。3 回目のレビューはしない
8. レビューと対応が終わったら、結果を下の書式で PR のコメント 1 件に書く。「止める」へ進むときも、先に書く。指摘ごとの返信はしない

```markdown
<!-- loop-review:v1 -->

## レビュー結果

- レビュー: 1 回 / 2 回（再レビューの範囲: abc1234..def5678）/ 報告なし
- CodeRabbit: reviewed / no_findings / 未レビュー（rate_limited / timeout / 失敗）

| 回  | 難易度 | 場所        | 指摘             | 対応                                  | 理由 |
| --- | ------ | ----------- | ---------------- | ------------------------------------- | ---- |
| 1   | 中     | src/a.ts:10 | 何が正しくないか | 直した（コミット）/ 見送った / 止めた | なぜ |
| CR  | 低     | src/b.ts:3  | 何が正しくないか | 直した（コミット）/ 見送った / 止めた | なぜ |

### 提案

- なし
```

- 1 行目の目印と表の列は変えない。後で集計に使う。「回」は、レビュー役なら何回目か、CodeRabbit なら `CR` と書く。5 の 1 で両方の指摘をまとめた行は `1, CR` のように両方書く。CodeRabbit の重大度（Major など）は、`REVIEW.md` の難易度に付け直して書く
- 指摘が無ければ、表の代わりに「指摘なし」と書く
- コメントは公開される。PR の本文も同じ。セキュリティや個人情報の指摘と提案は、悪用できる手順や値を書かず、概要だけにする

## 7. 仕上げる

1. PR の本文の「確かめ方」のチェックと「提案」が、レビューの後の状態と合っているかを確かめ、違えば直す
2. `loop/worklist.json` で、その項目の `status` を `in_review` にする。`pr` はそのまま
3. `loop/progress.md` の末尾に節を足す。結果には PR 番号と、レビューで直した件数を書く
4. `pnpm check` を通してコミットし、push の前に `node scripts/check-pr-size.ts origin/main` で大きさを測る。上限を超えたら「止める」へ進む。超えなければ push し、`git status -sb` で手元とリモートが揃ったことを確かめる
5. `gh pr ready <PR 番号>` で draft を外す。クラウドでは GraphQL が使えないと断られるので、`gh api -X POST repos/<owner>/<repo>/pulls/<PR 番号>/ccr/ready_for_review` を使う。どちらも失敗したら draft のまま進み、6 の通知に「draft のまま」と書く
6. PushNotification でリポジトリ所有者のスマホに知らせる（F-12）。1 行、200 字以内、Markdown は使わない。例:「PR #12 W-001 買い物リスト: レビュー済み、マージ待ち（指摘 2 件を直した）」。「not sent」と返っても送り直さない
7. `git switch main` で main に戻り、その回を終える

## 止める

止める回も、所有者が気づけるように draft PR を残す。

1. 「4. 計画を書く」の 1〜4 のうち、まだのものを書けるところまで行う。ブランチや draft PR が既にあれば、作り直さずにそれを使う
2. 計画の「止めた理由」の節に理由を、「提案」の節に所有者に決めてほしいことを書く
3. `loop/worklist.json` で、その項目の `status` を `blocked` にし、`blockedReason` に理由を 1 文で書く。`pr` は draft PR の番号のままにする
4. `loop/progress.md` の末尾に節を足す。「7. 仕上げる」の 3 でこの回の節を既に足していれば、新しい節は足さず、その節の結果を止めたことに書き換える（書き換えてよいのは、この回が足した節だけ）。その項目の途中の変更と合わせてコミットして push する。項目に関係ない変更や公開に向かないファイルは含めず、`git stash -u` で退けて、止めた理由に書く
5. `git switch main` で main に戻る。作業ツリーに直せない検査の失敗が残ったままだと、終える前の hook が終了を止め続けるため
6. PushNotification で所有者に知らせる。書き方は「7. 仕上げる」の 6 と同じ。例:「止めた: PR #12 W-001 買い物リスト: 高の指摘 1 件（所有者の判断が要る）」
7. その回を終える。所有者が対話で決めるまで、その項目には触れない。対話では `loop/UNBLOCK.md` で進める
