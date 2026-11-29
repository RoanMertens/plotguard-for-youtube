#!/bin/bash
# PostToolUse hook: flags JS/CSS/HTML comments Claude just added so they get
# removed unless they state a constraint the code can't show (see CLAUDE.md).
input=$(cat)
file=$(jq -r '.tool_input.file_path // empty' <<<"$input")

case "$file" in
  *.js | *.mjs) pattern='^[[:space:]]*(//|/\*|\*[[:space:]])' ;;
  *.css) pattern='^[[:space:]]*/\*' ;;
  *.html) pattern='<!--|^[[:space:]]*(//|/\*)' ;;
  *) exit 0 ;;
esac

added=$(jq -r '.tool_input.new_string // .tool_input.content // empty' <<<"$input")

comments=$(grep -nE "$pattern" <<<"$added" | grep -vE '^[0-9]+:#!')

if [ -n "$comments" ]; then
  {
    echo "Comment(s) added to $file:"
    echo "$comments"
    echo "Per CLAUDE.md, comments may only state a constraint the code itself can't show. Remove any of these that don't."
  } >&2
  exit 2
fi
