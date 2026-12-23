import { Suspense } from "react"
import { AuthButton, EmailSignInForm } from "@/components/Auth"
import Link from "next/link"
import "./login.scss"

export const metadata = {
  title: "Sign In",
  description: "Sign in to track your concert attendance",
}

async function LoginContent({
  searchParams,
}: {
  searchParams: Promise<{ callbackUrl?: string }>
}) {
  const { callbackUrl } = await searchParams
  return (
    <div className="login-page">
      <div className="login-card">
        <h1 className="login-card__title">Welcome Back</h1>
        <p className="login-card__subtitle">
          Sign in to track your concert attendance
        </p>

        <div className="login-card__providers">
          <AuthButton provider="github" callbackUrl={callbackUrl} />
        </div>

        <div className="login-card__divider">or</div>

        <EmailSignInForm callbackUrl={callbackUrl} />

        <p className="login-card__footer">
          <Link href="/">Back to home</Link>
        </p>
      </div>
    </div>
  )
}

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ callbackUrl?: string }>
}) {
  return (
    <Suspense
      fallback={
        <div className="login-page">
          <div className="login-card">
            <p>Loading...</p>
          </div>
        </div>
      }
    >
      <LoginContent searchParams={searchParams} />
    </Suspense>
  )
}
