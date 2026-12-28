import { Metadata } from "next"
import { redirect } from "next/navigation"
import { headers } from "next/headers"
import { getSession } from "@/lib/auth"
import { checkSessionBan, sessionActors } from "@/lib/session-ban"
import BannedClient from "./BannedClient"

export const metadata: Metadata = {
  title: "Account Suspended",
  description: "Your account has been suspended",
}

export default async function BannedPage() {
  const session = await getSession(await headers())

  // If not logged in, redirect to login
  if (!session?.user) {
    redirect("/login")
  }

  // Check ban status, in the same way as the layout that redirects here
  const banStatus = await checkSessionBan(sessionActors(session))

  // If not banned (or ban expired), redirect to home
  if (!banStatus.banned) {
    redirect("/")
  }

  return (
    <BannedClient
      reason={banStatus.reason || null}
      expiresAt={banStatus.expiresAt?.toISOString() || null}
    />
  )
}
