import { execFileSync } from "node:child_process"
import type { Issue } from "./rules.ts"

const OWNER = "Juuro"
const REPO = "Juuro/Concertivity"
const PROJECT_NUMBER = "2"
const ITEM_LIMIT = 5000

/** Runs `gh` with these arguments and returns its output. */
export type Gh = (args: string[]) => string

/** Arguments are passed without a shell, so issue content cannot run commands. */
export function createGh(token: string | undefined): Gh {
  if (!token) throw new Error("The GitHub token is not set")
  return (args) =>
    execFileSync("gh", args, {
      encoding: "utf8",
      env: { ...process.env, GH_TOKEN: token },
      maxBuffer: 64 * 1024 * 1024,
      timeout: 60_000,
      stdio: ["ignore", "pipe", "inherit"],
    })
}

export interface BoardItem {
  id: string
  status?: string
  priority?: string
  topic?: string
}

interface RestIssue {
  number: number
  title: string
  body: string | null
  state: string
  html_url: string
  user: { login: string } | null
  author_association: string
  labels: { name: string }[]
  pull_request?: unknown
}

export function readIssue(run: Gh, number: number): Issue {
  const issue = JSON.parse(
    run(["api", `repos/${REPO}/issues/${number}`])
  ) as RestIssue
  return {
    number: issue.number,
    title: issue.title,
    body: issue.body ?? "",
    labels: issue.labels.map((label) => label.name),
    url: issue.html_url,
    isOpen: issue.state === "open",
    isPullRequest: Boolean(issue.pull_request),
    author: issue.user?.login ?? "",
    authorAssociation: issue.author_association,
  }
}

/** Whether someone other than the author has ever changed a label of the issue. */
export function wasLabeledByOthers(
  run: Gh,
  issue: Pick<Issue, "number" | "author">
): boolean {
  const actors = run([
    "api",
    "--paginate",
    `repos/${REPO}/issues/${issue.number}/events?per_page=100`,
    "--jq",
    '.[] | select(.event == "labeled" or .event == "unlabeled") | .actor.login // ""',
  ])
  return actors
    .split("\n")
    .some((actor) => actor !== "" && actor !== issue.author)
}

export interface OpenIssue {
  number: number
  title: string
  body: string
  labels: string[]
}

export function listOpenIssues(run: Gh): OpenIssue[] {
  const issues = JSON.parse(
    run([
      "issue",
      "list",
      "--repo",
      REPO,
      "--state",
      "open",
      "--limit",
      String(ITEM_LIMIT),
      "--json",
      "number,title,body,labels",
    ])
  ) as (Omit<OpenIssue, "labels"> & { labels: { name: string }[] })[]
  return issues.map((issue) => ({
    ...issue,
    labels: issue.labels.map((label) => label.name),
  }))
}

/** Cards of this repository by issue number. Other repositories share the board. */
export function readBoard(run: Gh): Map<number, BoardItem> {
  const { items } = JSON.parse(
    run([
      "project",
      "item-list",
      PROJECT_NUMBER,
      "--owner",
      OWNER,
      "--limit",
      String(ITEM_LIMIT),
      "--format",
      "json",
    ])
  ) as {
    items: (BoardItem & {
      content: { type: string; number?: number; repository?: string }
    })[]
  }

  const board = new Map<number, BoardItem>()
  for (const { id, status, priority, topic, content } of items) {
    if (
      content.type === "Issue" &&
      content.repository === REPO &&
      content.number
    ) {
      board.set(content.number, { id, status, priority, topic })
    }
  }
  return board
}

/** Returns the existing card if the issue is already on the board. */
export function addToBoard(run: Gh, issueUrl: string): string {
  const item = JSON.parse(
    run([
      "project",
      "item-add",
      PROJECT_NUMBER,
      "--owner",
      OWNER,
      "--url",
      issueUrl,
      "--format",
      "json",
    ])
  ) as { id: string }
  return item.id
}

export function setValues(
  run: Gh,
  itemId: string,
  values: Record<string, string>
): void {
  const project = JSON.parse(
    run([
      "project",
      "view",
      PROJECT_NUMBER,
      "--owner",
      OWNER,
      "--format",
      "json",
    ])
  ) as { id: string }
  const { fields } = JSON.parse(
    run([
      "project",
      "field-list",
      PROJECT_NUMBER,
      "--owner",
      OWNER,
      "--limit",
      "100",
      "--format",
      "json",
    ])
  ) as {
    fields: {
      id: string
      name: string
      options?: { id: string; name: string }[]
    }[]
  }

  // Look up everything first, so that a missing option changes nothing
  const edits = Object.entries(values).map(([name, value]) => {
    const field = fields.find((candidate) => candidate.name === name)
    const option = field?.options?.find((candidate) => candidate.name === value)
    if (!field || !option) {
      throw new Error(
        `The board has no value "${value}" in the field "${name}"`
      )
    }
    return { fieldId: field.id, optionId: option.id }
  })

  for (const { fieldId, optionId } of edits) {
    run([
      "project",
      "item-edit",
      "--id",
      itemId,
      "--project-id",
      project.id,
      "--field-id",
      fieldId,
      "--single-select-option-id",
      optionId,
    ])
  }
}

export function startJudgement(run: Gh, issueNumber: number): void {
  run([
    "workflow",
    "run",
    "board-priority.yml",
    "--repo",
    REPO,
    "--field",
    `issue=${issueNumber}`,
  ])
}
