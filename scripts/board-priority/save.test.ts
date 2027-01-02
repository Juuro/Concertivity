import { describe, expect, it } from "vitest"
import { createFakeGh } from "./fake-gh"
import { save } from "./save"

const answer = '{"priority":"P1","topic":"Billing"}'

describe("save", () => {
  it("writes both values", () => {
    const { gh, changes } = createFakeGh({ cards: { 7: { status: "Todo" } } })
    save(gh, 7, answer)
    expect(changes).toEqual(["card-7 Priority=P1", "card-7 Topic=Billing"])
  })

  it("writes only what changed", () => {
    const { gh, changes } = createFakeGh({
      cards: { 7: { priority: "P2", topic: "Billing" } },
    })
    save(gh, 7, answer)
    expect(changes).toEqual(["card-7 Priority=P1"])
  })

  it("writes nothing if the values already fit", () => {
    const { gh, changes } = createFakeGh({
      cards: { 7: { priority: "P1", topic: "Billing" } },
    })
    save(gh, 7, answer)
    expect(changes).toEqual([])
  })

  it.each([
    { labels: [{ name: "priority-locked" }] },
    { labels: [{ name: "feedback" }] },
    { state: "closed" },
  ])("writes nothing if the issue has %o by now", (issue) => {
    const { gh, changes } = createFakeGh({ issue, cards: { 7: {} } })
    expect(save(gh, 7, answer)).toContain("Nothing saved")
    expect(changes).toEqual([])
  })

  it.each(["", '{"priority":"P9","topic":"Billing"}'])(
    "fails without changes for the answer %s",
    (invalid) => {
      const { gh, changes } = createFakeGh({ cards: { 7: {} } })
      expect(() => save(gh, 7, invalid)).toThrow()
      expect(changes).toEqual([])
    }
  )

  it("changes nothing if the board does not know a value", () => {
    const { gh, changes } = createFakeGh({ cards: { 7: {} } })
    expect(() => save(gh, 7, '{"priority":"P1","topic":"iOS"}')).toThrow(
      'no value "iOS"'
    )
    expect(changes).toEqual([])
  })
})
