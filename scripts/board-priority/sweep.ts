import {
  createGh,
  listOpenIssues,
  readBoard,
  startJudgement,
  type BoardItem,
  type Gh,
  type OpenIssue,
} from "./github.ts"
import { isAppFeedback, LOCK_LABEL } from "./rules.ts"

/** Whether an issue is missing from the board or still needs values. */
export function needsRun(
  issue: OpenIssue,
  item: BoardItem | undefined
): boolean {
  if (!item?.status) return true
  if (issue.labels.includes(LOCK_LABEL) || isAppFeedback(issue)) return false
  return !item.priority || !item.topic
}

/** Starts a judgement for each open issue that was missed. Returns their numbers. */
export function sweep(readProject: Gh, run: Gh): number[] {
  const board = readBoard(readProject)
  const missed = listOpenIssues(run)
    .filter((issue) => needsRun(issue, board.get(issue.number)))
    .map((issue) => issue.number)
  for (const issueNumber of missed) startJudgement(run, issueNumber)
  return missed
}

/* v8 ignore start -- only connects the environment of the workflow */
if (import.meta.main) {
  const { PROJECT_TOKEN, WORKFLOW_TOKEN } = process.env
  const started = sweep(createGh(PROJECT_TOKEN), createGh(WORKFLOW_TOKEN))
  console.log(
    `Started: ${started.map((number) => `#${number}`).join(", ") || "none"}`
  )
}
/* v8 ignore stop */
