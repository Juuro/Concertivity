import {
  addToBoard,
  createGh,
  readBoard,
  readIssue,
  setValues,
  type Gh,
} from "./github.ts"
import { getBlockReason, parseAnswer, parseIssueNumber } from "./rules.ts"

/** Checks Claude's answer and saves it, unless the issue was locked or closed meanwhile. */
export function save(run: Gh, issueNumber: number, answerText: string): string {
  const answer = parseAnswer(answerText)
  const item = readBoard(run).get(issueNumber)

  // Read the issue last, right before saving, so that a new lock is respected
  const issue = readIssue(run, issueNumber)
  const blockReason = getBlockReason(issue)
  if (blockReason) return `Nothing saved: ${blockReason}.`

  const changes: Record<string, string> = {}
  if (item?.priority !== answer.priority) changes.Priority = answer.priority
  if (item?.topic !== answer.topic) changes.Topic = answer.topic
  if (Object.keys(changes).length === 0) return "The values already fit."

  setValues(run, item?.id ?? addToBoard(run, issue.url), changes)
  return `Saved: ${answer.priority}, ${answer.topic}.`
}

/* v8 ignore start -- only connects the environment of the workflow */
if (import.meta.main) {
  const { ISSUE_NUMBER, ANSWER, PROJECT_TOKEN } = process.env
  console.log(
    save(createGh(PROJECT_TOKEN), parseIssueNumber(ISSUE_NUMBER), ANSWER ?? "")
  )
}
/* v8 ignore stop */
