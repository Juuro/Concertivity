/**
 * Cleanup script: Delete concerts that past account deletions left behind
 *
 * A leftover concert has no attendees and no deprecated owner. Concerts without
 * attendees that still name a deprecated owner are reported, but never deleted.
 *
 * Without --delete, the script only reports and changes nothing.
 *
 * Usage (requires DIRECT postgres URL, not Prisma Accelerate):
 *   DATABASE_URL="postgres://..." yarn cleanup:leftover-concerts
 *   DATABASE_URL="postgres://..." yarn cleanup:leftover-concerts --delete
 *
 * Run it with --delete only when account deletion itself removes such concerts
 * in the deployed version.
 */

import { PrismaClient } from "../src/generated/prisma/client"
import { PrismaPg } from "@prisma/adapter-pg"
import {
  countLeftoverConcerts,
  deleteLeftoverConcerts,
} from "../src/lib/concerts/leftovers"

const USAGE =
  'Usage: DATABASE_URL="postgres://..." yarn cleanup:leftover-concerts [--delete]'

function fail(message: string): never {
  console.error(`Error: ${message}`)
  console.error(USAGE)
  process.exit(1)
}

function readHost(connectionString: string): string {
  try {
    return new URL(connectionString).host
  } catch {
    return fail("DATABASE_URL is not a valid address")
  }
}

async function main() {
  const args = process.argv.slice(2)
  const unknown = args.filter((arg) => arg !== "--delete")
  if (unknown.length > 0) fail(`Unknown argument: ${unknown.join(" ")}`)
  const shouldDelete = args.includes("--delete")

  const connectionString = process.env["DATABASE_URL"]
  if (!connectionString) fail("DATABASE_URL environment variable not set")
  if (!/^postgres(ql)?:\/\//.test(connectionString)) {
    fail(
      "DATABASE_URL must be a direct PostgreSQL address (postgres://...). Prisma Accelerate addresses are not supported."
    )
  }

  console.log(`Database: ${readHost(connectionString)}`)
  console.log(
    shouldDelete ? "Mode: delete\n" : "Mode: report only, nothing is changed\n"
  )

  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString }),
  })

  try {
    const { leftover, keptWithOwner } = await countLeftoverConcerts(prisma)

    if (shouldDelete) {
      const deleted = await deleteLeftoverConcerts(prisma)
      console.log(`Deleted leftover concerts: ${deleted}`)
    } else {
      console.log(`Leftover concerts that --delete would delete: ${leftover}`)
    }
    console.log(
      `Kept, because they still name a deprecated owner: ${keptWithOwner}`
    )
  } catch (error) {
    // Only code and message: the whole error object can contain row data. For
    // a failed connection, Prisma's message does not name the reason.
    const { code, message } = error as { code?: string; message?: string }
    console.error(`Failed (${code ?? "no code"}): ${message ?? "unknown"}`)
    process.exitCode = 1
  } finally {
    await prisma.$disconnect()
  }
}

main()
