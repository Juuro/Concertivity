import { describe, expect, it } from "vitest"
import { createFakeGh } from "./fake-gh"
import { createGh } from "./github"
import { sweep } from "./sweep"

const complete = { status: "Todo", priority: "P1", topic: "Billing" }

function openIssue(number: number, change: Record<string, unknown> = {}) {
  return { number, title: "Title", body: "Text", labels: [], ...change }
}

describe("sweep", () => {
  it("starts a run only for issues that were missed", () => {
    const project = createFakeGh({
      cards: {
        1: complete,
        2: { ...complete, priority: undefined },
        3: { ...complete, topic: undefined },
        5: { status: "Backlog" },
        6: { status: "Backlog" },
      },
    })
    const repository = createFakeGh({
      openIssues: [
        openIssue(1),
        openIssue(2),
        openIssue(3),
        openIssue(4),
        openIssue(5, { labels: [{ name: "priority-locked" }] }),
        openIssue(6, { body: "Feedback ID: abc" }),
        openIssue(8, { body: "Feedback ID: abc" }),
      ],
    })

    // 4 and 8 are missing from the board; 8 is added there but not judged
    expect(sweep(project.gh, repository.gh)).toEqual([2, 3, 4, 8])
    expect(project.changes).toEqual([])
    expect(repository.changes).toEqual([
      "run issue=2",
      "run issue=3",
      "run issue=4",
      "run issue=8",
    ])
  })
})

describe("createGh", () => {
  it("fails without a token", () => {
    expect(() => createGh(undefined)).toThrow("token is not set")
    expect(() => createGh("")).toThrow("token is not set")
  })
})
