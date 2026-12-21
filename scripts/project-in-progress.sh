#!/usr/bin/env bash
# Move a GitHub issue to "In Progress" on the Concertivity project board.
# Usage: scripts/project-in-progress.sh <issue-number>
# Adds the issue to the board first if it is not on it yet. Needs `gh` with the `project` scope.
set -euo pipefail

OWNER="Juuro"
REPO="Juuro/Concertivity"
PROJECT_NUMBER=2
STATUS_FIELD="Status"
STATUS_VALUE="In Progress"

issue="${1:?usage: $0 <issue-number>}"

project_id=$(gh project view "$PROJECT_NUMBER" --owner "$OWNER" --format json --jq .id)
issue_url="https://github.com/${REPO}/issues/${issue}"

# item-add is idempotent: returns the existing item when the issue is already on the board.
item_id=$(gh project item-add "$PROJECT_NUMBER" --owner "$OWNER" --url "$issue_url" --format json --jq .id)

fields=$(gh project field-list "$PROJECT_NUMBER" --owner "$OWNER" --format json)
field_id=$(jq -r --arg f "$STATUS_FIELD" '.fields[]|select(.name==$f)|.id' <<<"$fields")
option_id=$(jq -r --arg f "$STATUS_FIELD" --arg v "$STATUS_VALUE" \
  '.fields[]|select(.name==$f)|.options[]|select(.name==$v)|.id' <<<"$fields")

gh project item-edit --id "$item_id" --project-id "$project_id" \
  --field-id "$field_id" --single-select-option-id "$option_id" >/dev/null
echo "Issue #${issue} -> ${STATUS_VALUE}"
