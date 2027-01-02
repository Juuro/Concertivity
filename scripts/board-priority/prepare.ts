import { randomUUID } from "node:crypto"
import { appendFileSync } from "node:fs"
import {
  addToBoard,
  createGh,
  readBoard,
  readIssue,
  setValues,
  wasLabeledByOthers,
  type Gh,
} from "./github.ts"
import {
  ANSWER_SCHEMA,
  buildPrompt,
  getBlockReason,
  getInitialStatus,
  getTrustBlockReason,
  isTrustedAuthor,
  parseIssueNumber,
  type IssueEvent,
} from "./rules.ts"

export type Preparation =
  | { judge: false; reason: string }
  | { judge: true; prompt: string }

/** Puts the issue on the board and decides whether Claude may judge it. */
export function prepare(
  run: Gh,
  issueNumber: number,
  event: IssueEvent | null
): Preparation {
  const issue = readIssue(run, issueNumber)
  if (issue.isPullRequest || !issue.isOpen) {
    return { judge: false, reason: getBlockReason(issue) ?? "" }
  }

  const item = readBoard(run).get(issueNumber)
  if (!item?.status) {
    const itemId = item?.id ?? addToBoard(run, issue.url)
    setValues(run, itemId, { Status: getInitialStatus(issue.labels) })
  }

  const blockReason = getBlockReason(issue)
  if (blockReason) return { judge: false, reason: blockReason }

  const wasReleased = isTrustedAuthor(issue) || wasLabeledByOthers(run, issue)
  const trustBlockReason = getTrustBlockReason(issue, event, wasReleased)
  if (trustBlockReason) return { judge: false, reason: trustBlockReason }

  return { judge: true, prompt: buildPrompt(issue, item ?? {}) }
}

/** Multi-line step output; the random delimiter cannot be guessed by the issue text. */
export function formatOutput(name: string, value: string): string {
  const delimiter = `end-${randomUUID()}`
  return `${name}<<${delimiter}\n${value}\n${delimiter}\n`
}

/* v8 ignore start -- only connects the environment of the workflow */
if (import.meta.main) {
  const {
    ISSUE_NUMBER,
    EVENT_ACTION,
    EVENT_SENDER,
    GITHUB_OUTPUT,
    PROJECT_TOKEN,
  } = process.env
  const issueNumber = parseIssueNumber(ISSUE_NUMBER)
  const event =
    EVENT_ACTION && EVENT_SENDER
      ? { action: EVENT_ACTION, sender: EVENT_SENDER }
      : null
  if (!GITHUB_OUTPUT) throw new Error("GITHUB_OUTPUT is not set")

  const result = prepare(createGh(PROJECT_TOKEN), issueNumber, event)
  appendFileSync(GITHUB_OUTPUT, formatOutput("judge", String(result.judge)))
  if (result.judge) {
    appendFileSync(GITHUB_OUTPUT, formatOutput("prompt", result.prompt))
    appendFileSync(
      GITHUB_OUTPUT,
      formatOutput("schema", JSON.stringify(ANSWER_SCHEMA))
    )
    console.log(`Issue #${issueNumber} will be judged.`)
  } else {
    console.log(`Issue #${issueNumber} is not judged: ${result.reason}.`)
  }
}
/* v8 ignore stop */
