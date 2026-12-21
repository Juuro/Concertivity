#!/usr/bin/env bash
# Claude Code UserPromptSubmit hook. When a prompt starts a Spec Kit run (specify/plan/tasks/implement) on a GitHub
# issue (/speckit-plan ... #11 or "issue 11"), move that issue to "In Progress".
# Never blocks the prompt: any failure is logged to stderr and ignored.
prompt=$(jq -r '.prompt // empty' 2>/dev/null) || exit 0
case "$prompt" in
  /speckit-specify*|/speckit.specify*|/speckit-plan*|/speckit.plan*|/speckit-tasks*|/speckit.tasks*|/speckit-implement*|/speckit.implement*) ;;
  *) exit 0 ;;
esac
issue=$(grep -oiE '(issue[[:space:]]*#?|#)[0-9]+' <<<"$prompt" | head -1 | grep -oE '[0-9]+')
[ -n "$issue" ] || exit 0
dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
if out=$("$dir/project-in-progress.sh" "$issue" 2>&1); then
  echo "$out"
else
  echo "project-in-progress failed for #$issue: $out" >&2
fi
exit 0
