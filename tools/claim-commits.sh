#!/usr/bin/env bash
# 审核合并后、推送前执行：把 origin/main 之后的新提交统一为项目所有者的 GitHub 身份。
# 这样 GPT / Claude 等分支的提交也会计入 GitHub contributions，代码内容不变。
# 用法：tools/claim-commits.sh [base]    （base 默认 origin/main）
set -euo pipefail
cd "$(dirname "$0")/.."

BASE="${1:-origin/main}"
NAME="TanGentLine"
EMAIL="30646247+TangentLe@users.noreply.github.com"

git config user.name "$NAME"
git config user.email "$EMAIL"

if [ -n "$(git status --porcelain)" ]; then
  echo "工作区有未提交改动，请先提交或还原再执行" >&2
  exit 1
fi
if ! git rev-parse --verify --quiet "$BASE" >/dev/null; then
  echo "找不到基线引用 $BASE（先 git fetch origin）" >&2
  exit 2
fi

TOTAL=$(git rev-list --count "$BASE..HEAD")
if [ "$TOTAL" = "0" ]; then
  echo "没有新增提交（$BASE..HEAD 为空），无需处理"
  exit 0
fi

PENDING=$(git log --format='%an <%ae>' "$BASE..HEAD" | grep -vc "^$NAME <$EMAIL>$" || true)
if [ "$PENDING" = "0" ]; then
  echo "新增的 $TOTAL 个提交已经是 $NAME <$EMAIL>，无需改写"
  exit 0
fi

TREE_BEFORE=$(git rev-parse 'HEAD^{tree}')
FILTER_BRANCH_SQUELCH_WARNING=1 git filter-branch -f --env-filter "
export GIT_AUTHOR_NAME='$NAME'
export GIT_AUTHOR_EMAIL='$EMAIL'
export GIT_COMMITTER_NAME='$NAME'
export GIT_COMMITTER_EMAIL='$EMAIL'
" -- "$BASE..HEAD" >/dev/null
# 清掉 filter-branch 的备份引用，避免旧提交残留在 refs/original
git for-each-ref --format='%(refname)' refs/original/ | xargs -r -n 1 git update-ref -d

TREE_AFTER=$(git rev-parse 'HEAD^{tree}')
if [ "$TREE_BEFORE" != "$TREE_AFTER" ]; then
  echo "警告：重写后代码树发生变化（$TREE_BEFORE → $TREE_AFTER），请检查！" >&2
  exit 3
fi

echo "已把 $BASE..HEAD 的 $TOTAL 个提交统一为 $NAME <$EMAIL>（代码树未变）："
git log --format='%an <%ae>' "$BASE..HEAD" | sort | uniq -c
