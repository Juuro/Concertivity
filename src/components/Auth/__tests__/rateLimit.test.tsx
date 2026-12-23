import { beforeEach, describe, expect, test, vi } from "vitest"
import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import AuthButton from "../AuthButton"
import EmailSignInForm from "../EmailSignInForm"
import EmailSignUpForm from "../EmailSignUpForm"
import ForgotPasswordForm from "../ForgotPasswordForm"
import ResendVerificationForm from "../ResendVerificationForm"
import ResetPasswordForm from "../ResetPasswordForm"

const { call } = vi.hoisted(() => ({ call: vi.fn() }))

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  useSearchParams: () => new URLSearchParams("token=t"),
}))
vi.mock("@/lib/auth-client", () => ({
  signIn: { email: call, social: call },
  signUp: { email: call },
  sendVerificationEmail: call,
  authClient: { requestPasswordReset: call, resetPassword: call },
}))

const refused = {
  error: { status: 429, error: "rate_limited", retryAfterSeconds: 60 },
}
const MESSAGE = "Too many requests. Please wait about 1 minute and try again."

beforeEach(() => {
  call.mockReset()
  call.mockResolvedValue(refused)
})

async function fill(values: Record<string, string>, button: RegExp) {
  const user = userEvent.setup()
  for (const [id, value] of Object.entries(values)) {
    await user.type(document.getElementById(id)!, value)
  }
  await user.click(screen.getByRole("button", { name: button }))
}

describe("auth screens show a refusal in plain language", () => {
  test.each([
    [
      "sign in",
      <EmailSignInForm key="f" />,
      { "signin-email": "a@b.de", "signin-password": "password123" },
      /sign in/i,
    ],
    [
      "sign up",
      <EmailSignUpForm key="f" />,
      {
        "signup-name": "A",
        "signup-email": "a@b.de",
        "signup-password": "password123",
        "signup-confirm-password": "password123",
      },
      /create account/i,
    ],
    [
      "forgot password",
      <ForgotPasswordForm key="f" />,
      { "forgot-email": "a@b.de" },
      /send reset link/i,
    ],
    [
      "resend verification",
      <ResendVerificationForm key="f" />,
      { "resend-email": "a@b.de" },
      /resend verification/i,
    ],
    [
      "reset password",
      <ResetPasswordForm key="f" />,
      {
        "reset-password": "password123",
        "reset-confirm-password": "password123",
      },
      /reset password/i,
    ],
    ["GitHub button", <AuthButton key="f" provider="github" />, {}, /github/i],
  ])("%s", async (_, element, values, button) => {
    render(element)
    await fill(values as Record<string, string>, button)
    expect(await screen.findByText(MESSAGE)).toBeInTheDocument()
    expect(screen.queryByText("Check your email")).not.toBeInTheDocument()
  })

  test("forgot password still hides other errors", async () => {
    call.mockResolvedValue({ error: { status: 400, message: "no user" } })
    render(<ForgotPasswordForm />)
    await fill({ "forgot-email": "a@b.de" }, /send reset link/i)
    expect(await screen.findByText("Check your email")).toBeInTheDocument()
  })

  test.each([
    ["forgot password", <ForgotPasswordForm key="f" />],
    ["resend verification", <ResendVerificationForm key="r" />],
  ])("%s shows a 429 without a body", async (_, form) => {
    call.mockResolvedValue({ data: null, error: { status: 429 } })
    render(form)
    await userEvent.type(screen.getByLabelText(/email/i), "a@example.com")
    await userEvent.click(screen.getByRole("button"))
    expect(await screen.findByText(/Please wait/)).toBeInTheDocument()
    expect(screen.queryByText(/Check your email/i)).toBeNull()
  })
})
