# 週次レポートの手順

週 1 回のクラウドの定期実行（毎週月曜 9:00、日本時間）は、この手順に上から従う（F-15）。リポジトリ所有者は実行中にいないので、質問はできない。判断に迷ったら、レポートを作らずに PushNotification で理由を知らせて終える。実行の上限と、クラウドで `gh pr` が使えないことは `loop/RUN.md` の冒頭と同じ。

レポートは公開される。載せるのは集計と PR の一覧だけにする。PR ごとの記録（`local/metrics.json`）はコミットしない。

1. main に切り替えて最新にする（`git switch main && git pull`）
2. 日本時間の今日の日付を `TZ=Asia/Tokyo date +%F` で取る（以下 `<日付>`）。`reports/<日付>.md` が既にあれば、その週は作り終えているので、何もせずに終える
3. `report/<日付>` のブランチを切る
4. `mkdir -p reports && pnpm metrics --report reports/<日付>.md` でレポートを作る。失敗したら、エラーの要点を PushNotification で知らせて終える
5. レポートの末尾に「## 気づいたこと」の節を足し、この週の表と前の週のレポート（`reports/` の 1 つ前のファイル）を比べて、目立った変化を 1〜3 行で書く。数字に無いことは推測と書く。何も無ければ「なし」と書く
6. `pnpm exec prettier --write reports/<日付>.md` で整え、`pnpm check` を通してコミットし、push する
7. `gh api repos/<owner>/<repo>/pulls -f title="週次レポート <日付>" -f head=report/<日付> -f base=main -F body=@<本文のファイル>` で PR を作る（draft にしない）。本文には、この週の表の「1 日 1 サイクルの達成率」「マージ率」「止めた回数」「判定がずれた件数」と、「気づいたこと」を書く。レポートの PR はデータなので、レビュー役と CodeRabbit のレビューは受けない。CodeRabbit は draft でない PR を自動でレビューし、1 時間に 1 回の枠を使うので、本文の最後の行に `@coderabbitai ignore` と書いて自動のレビューを止める（[when-reviews-run](https://docs.coderabbit.ai/pr-reviews/when-reviews-run) の「Skip one pull request」）。ブランチ名が `loop/` で始まらないので、未承認の PR の上限（F-11）にも数えない
8. PushNotification で所有者に知らせる。1 行、200 字以内、Markdown は使わない。例:「週次レポート 2026-12-28: PR #40。達成率 5 / 7、マージ率 100%、止めた 1 回」。「not sent」と返っても送り直さない
9. `git switch main` で main に戻る。`loop/RUN.md` の「PR の購読を外す」と同じく、PR の出来事の購読を外すツールがあれば、この PR について呼んで終える。終えた後に起こされたときは、何もせず、通知も送らずに終える
