#!/bin/bash
# PreToolUse hook: blocks `gh pr merge` while the PR's head on GitHub differs from the local
# branch of the same name. A push that failed (an SSH key needing re-approval, hidden behind
# `| tail`) once let auto-merge squash a PR without its review fixes (#106, fixed in #107).
input=$(cat)
command=$(jq -r '.tool_input.command // empty' <<<"$input")

[[ "$command" == *"gh pr merge"* ]] || exit 0

# The first argument after `gh pr merge` that isn't a flag is the PR; none means the current branch.
target=$(sed -E 's/.*gh pr merge//' <<<"$command" | tr ' ' '\n' | grep -vE '^(-|$)' | head -1 | tr -d "\"';&|")

head=$(gh pr view ${target:+"$target"} --json headRefName,headRefOid -q '.headRefName + " " + .headRefOid' 2>/dev/null) || exit 0
read -r branch remote_sha <<<"$head"
local_sha=$(git rev-parse --verify -q "refs/heads/$branch") || exit 0

if [ "$local_sha" != "$remote_sha" ]; then
  {
    echo "Local branch $branch is at ${local_sha:0:7}, but the PR's head on GitHub is ${remote_sha:0:7}."
    echo "Push first, as its own command, and check it landed (git status -sb shows no 'ahead'); then merge."
  } >&2
  exit 2
fi
