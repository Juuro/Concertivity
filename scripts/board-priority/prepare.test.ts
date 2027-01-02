import { describe, expect, it } from "vitest"
import { createFakeGh } from "./fake-gh"
import { formatOutput, prepare } from "./prepare"

const onBoard = { 7: { status: "Backlog" } }
const byOwner = { action: "opened", sender: "Juuro" }
const strangers = { user: { login: "stranger" }, author_association: "NONE" }

describe("prepare", () => {
  it("adds a missing issue to Backlog and lets it be judged", () => {
    const { gh, changes } = createFakeGh({})
    const result = prepare(gh, 7, byOwner)
    expect(result).toMatchObject({ judge: true })
    expect(changes).toEqual(["add", "new-card Status=Backlog"])
  })

  it("adds a missing ready issue to Todo", () => {
    const { gh, changes } = createFakeGh({
      issue: { labels: [{ name: "ready-for-agent" }] },
    })
    prepare(gh, 7, byOwner)
    expect(changes).toEqual(["add", "new-card Status=Todo"])
  })

  it("does not change the column of an issue on the board", () => {
    const { gh, changes } = createFakeGh({
      cards: { 7: { status: "In Progress", priority: "P1", topic: "Billing" } },
    })
    const result = prepare(gh, 7, byOwner)
    expect(changes).toEqual([])
    expect(result).toMatchObject({
      prompt: expect.stringContaining('"currentPriority":"P1"'),
    })
  })

  it("sets only the column if the card has none", () => {
    const { gh, changes } = createFakeGh({ cards: { 7: {} } })
    prepare(gh, 7, byOwner)
    expect(changes).toEqual(["card-7 Status=Backlog"])
  })

  it("does not confuse an issue with one from another repository", () => {
    const { gh, changes } = createFakeGh({
      cards: { 7: { status: "Done", repository: "Juuro/other" } },
    })
    prepare(gh, 7, byOwner)
    expect(changes).toEqual(["add", "new-card Status=Backlog"])
  })

  it.each([{ state: "closed" }, { pull_request: {} }])(
    "leaves %o alone",
    (issue) => {
      const { gh, changes } = createFakeGh({ issue })
      expect(prepare(gh, 7, byOwner)).toMatchObject({ judge: false })
      expect(changes).toEqual([])
    }
  )

  it("does not judge a locked issue", () => {
    const { gh } = createFakeGh({
      cards: onBoard,
      issue: { labels: [{ name: "priority-locked" }] },
    })
    expect(prepare(gh, 7, byOwner)).toMatchObject({ judge: false })
  })

  it("adds app feedback to the board without passing on its content", () => {
    const { gh, changes } = createFakeGh({
      issue: { body: "Feedback ID: abc\nPrivate text" },
    })
    const result = prepare(gh, 7, byOwner)
    expect(result).toMatchObject({ judge: false })
    expect(JSON.stringify(result)).not.toContain("Private text")
    expect(changes).toContain("add")
  })

  it("adds a stranger's issue to the board without judging it", () => {
    const { gh, changes } = createFakeGh({ issue: strangers })
    const event = { action: "opened", sender: "stranger" }
    expect(prepare(gh, 7, event)).toMatchObject({ judge: false })
    expect(changes).toContain("add")
  })

  it("ignores labels that a stranger's issue got in the stranger's name", () => {
    const { gh } = createFakeGh({
      cards: onBoard,
      issue: strangers,
      labelActors: ["stranger"],
    })
    expect(prepare(gh, 7, null)).toMatchObject({ judge: false })
  })

  it("judges a stranger's issue once the owner has labelled it", () => {
    const { gh } = createFakeGh({
      cards: onBoard,
      issue: strangers,
      labelActors: ["stranger", "Juuro"],
    })
    const event = { action: "labeled", sender: "Juuro" }
    expect(prepare(gh, 7, event)).toMatchObject({ judge: true })
  })

  it("handles an issue without text", () => {
    const { gh } = createFakeGh({ cards: onBoard, issue: { body: null } })
    expect(prepare(gh, 7, byOwner)).toMatchObject({ judge: true })
  })
})

describe("formatOutput", () => {
  it("uses a new delimiter each time", () => {
    const first = formatOutput("prompt", "a\nb")
    expect(first).toMatch(/^prompt<<(end-\S+)\na\nb\n\1\n$/)
    expect(formatOutput("prompt", "a\nb")).not.toBe(first)
  })
})
