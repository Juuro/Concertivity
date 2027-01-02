import type { Gh } from "./github.ts"

interface FakeCard {
  id?: string
  status?: string
  priority?: string
  topic?: string
  repository?: string
}

interface FakeData {
  issue?: Record<string, unknown>
  openIssues?: Record<string, unknown>[]
  cards?: Record<number, FakeCard>
  labelActors?: string[]
}

const FIELDS = {
  Status: ["Backlog", "Todo"],
  Priority: ["P0", "P1", "P2", "P3"],
  Topic: ["Security", "Billing", "Other"],
}

/** An in-memory `gh` for tests. Records the calls that change something. */
export function createFakeGh(data: FakeData): { gh: Gh; changes: string[] } {
  const changes: string[] = []

  const gh: Gh = (args) => {
    const command = args.slice(0, 2).join(" ")
    if (command === "api --paginate") return (data.labelActors ?? []).join("\n")
    if (args[0] === "api") {
      return JSON.stringify({
        number: 7,
        title: "Wrong charge",
        body: "Charged twice",
        state: "open",
        html_url: "https://github.com/Juuro/Concertivity/issues/7",
        user: { login: "Juuro" },
        author_association: "OWNER",
        labels: [],
        ...data.issue,
      })
    }
    switch (command) {
      case "issue list":
        return JSON.stringify(data.openIssues ?? [])
      case "project view":
        return JSON.stringify({ id: "project" })
      case "project item-list":
        return JSON.stringify({
          items: Object.entries(data.cards ?? {}).map(([number, card]) => ({
            id: `card-${number}`,
            ...card,
            content: {
              type: "Issue",
              number: Number(number),
              repository: card.repository ?? "Juuro/Concertivity",
            },
          })),
        })
      case "project field-list":
        return JSON.stringify({
          fields: [
            { id: "title", name: "Title" },
            ...Object.entries(FIELDS).map(([name, options]) => ({
              id: name,
              name,
              options: options.map((option) => ({ id: option, name: option })),
            })),
          ],
        })
      case "project item-add":
        changes.push("add")
        return JSON.stringify({ id: "new-card" })
      case "project item-edit": {
        const value = (flag: string) => args[args.indexOf(flag) + 1]
        changes.push(
          `${value("--id")} ${value("--field-id")}=${value("--single-select-option-id")}`
        )
        return ""
      }
      case "workflow run":
        changes.push(`run ${args.at(-1)}`)
        return ""
      default:
        throw new Error(`Unexpected call: gh ${args.join(" ")}`)
    }
  }
  return { gh, changes }
}
