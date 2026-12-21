# 1 回分の作業の手順

自動ループ（定期実行と手動起動）は、この手順に上から従う。リポジトリ所有者は実行中にいないので、質問はできない。判断に迷ったら「止める」を選ぶ。

1 回の実行には上限（作業時間 60 分、ツール呼び出し 200 回）がある。hook（`scripts/hooks/budget.ts`）が数え、上限に達したら知らせる。知らされたら新しい作業は始めず、「5. 止める」の手順で片付けて終える。クラウドでは実行の始まりから通算する（対話では、人がメッセージを送るか、AskUserQuestion に答えると数え直す）。質問を自動で閉じる設定（`askUserQuestionTimeout`）と、質問に自動で答える hook や SDK（`canUseTool` など）は使わない。人が答えていなくても数え直し、上限をすり抜けるため。

> まだ作っている途中で、今あるのは「着手前の計画」まで。実装、レビュー、指摘の振り分け、通知の手順は後で足す。

## 1. 状況を読む

1. main に切り替えて最新にする（`git switch main && git pull`）。以降のブランチは main から切る
2. `CLAUDE.md`、`docs/spec.md`、`loop/worklist.json` を読む
3. `loop/progress.md` の末尾の節と、`git log --oneline -10` を読む
4. 開いている PR のうち、ブランチ名が `loop/` で始まるものを調べる。これらは前の回までに扱った項目で、マージされるまで main の `loop/worklist.json` には状態が反映されていない。それぞれの PR のブランチにある `loop/worklist.json` の状態と、`loop/progress.md` の末尾の節も読む

## 2. 項目を選ぶ

- `loop/worklist.json` で、上から最初の `todo` の項目を 1 つだけ選ぶ。ただし、開いている `loop/` の PR が扱っている項目は、main で `todo` でも飛ばす
- 選べる項目が無ければ何もせず、その回を終える。進捗ファイルにも書かず、PR も作らない

## 3. 仕様に照らす

選んだ項目が次のどれかに当たるなら、実装せずに「5. 止める」へ進む。

- 項目を作るのに、`docs/spec.md` に無い機能、要件、仕様、設計の決定が要る
- `docs/spec.md` の要件や、作業リストの項目の内容を変えたり消したりする必要がある
- 依存パッケージの追加、セキュリティや個人情報に関わる変更、検査や決まりのファイル（`.github/`、`.claude/`、`scripts/hooks/`、`.githooks/`、`.gitleaks.toml`、`.gitignore`、`package.json`、`scripts/pr-size.ts`、`scripts/check-pr-size.ts`、`scripts/worklist.ts`、`CLAUDE.md`、`docs/spec.md`、`loop/RUN.md`、`loop/plan-template.md`、`REVIEW.md`、lint、型チェック、テストの設定）の変更が要る
- 項目の「確かめ方」が無い、または実行できる形にできない
- 項目の「確かめ方」を全部満たすと、変更がテストと自動生成ファイルを除いて 200 行か 10 ファイルを超えそう。この場合は「提案」に、項目をどう分けるかを書く

当たるかどうか判断できないときも止める。

## 4. 計画を書く

1. main から `loop/<項目の ID>` という名前のブランチを切る（例: `loop/W-001`）
2. `loop/worklist.json` で、その項目の `status` を `in_progress` にしてコミットし、push する
3. `loop/plan-template.md` の書式で計画を書き、それを本文にして draft PR を作る
   - 確かめ方は、項目の `verify` を、実行できるテストやコマンドに具体化する。`verify` を減らしたり変えたりしない
4. `loop/worklist.json` で、その項目の `pr` に draft PR の番号を書いてコミットし、push する
5. 計画を書いたら、承認を待たずに同じ回のうちに実装へ進む（実装の手順は後で足す）

## 5. 止める

止める回も、所有者が気づけるように draft PR を残す。

1. 「4. 計画を書く」の 1〜4 を、書けるところまで行う
2. 計画の「止めた理由」の節に理由を、「提案」の節に所有者に決めてほしいことを書く
3. `loop/worklist.json` で、その項目の `status` を `blocked` にし、`blockedReason` に理由を 1 文で書く。`pr` は draft PR の番号のままにする
4. `loop/progress.md` の末尾に節を足し、その項目の途中の変更と合わせてコミットして push する。項目に関係ない変更や公開に向かないファイルは含めず、`git stash -u` で退けて、止めた理由に書く
5. `git switch main` で main に戻る。作業ツリーに直せない検査の失敗が残ったままだと、終える前の hook が終了を止め続けるため
6. その回を終える。所有者が対話で決めるまで、その項目には触れない
