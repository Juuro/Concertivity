import { beforeEach, describe, expect, test, vi } from "vitest"
import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import AuthButton from "../AuthButton"
import EmailSignInForm from "../EmailSignInForm"
import EmailSignUpForm from "../EmailSignUpForm"
import ResetPasswordForm from "../ResetPasswordForm"

const { call, push, query } = vi.hoisted(() => ({
  call: vi.fn(),
  push: vi.fn(),
  query: { value: "token=t" },
}))

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push }),
  useSearchParams: () => new URLSearchParams(query.value),
}))
vi.mock("@/lib/auth-client", () => ({
  signIn: { email: call, social: call },
  signUp: { email: call },
  authClient: { resetPassword: call },
}))

beforeEach(() => {
  call.mockReset()
  push.mockReset()
  query.value = "token=t"
})

async function submit(values: Record<string, string>, button: RegExp) {
  const user = userEvent.setup()
  for (const [id, value] of Object.entries(values)) {
    await user.type(document.getElementById(id)!, value)
  }
  await user.click(screen.getByRole("button", { name: button }))
}

const signInValues = {
  "signin-email": "a@b.de",
  "signin-password": "password123",
}
const signUpValues = {
  "signup-name": "A",
  "signup-email": "a@b.de",
  "signup-password": "password123",
  "signup-confirm-password": "password123",
}
const resetValues = {
  "reset-password": "password123",
  "reset-confirm-password": "password123",
}

const forms = [
  {
    name: "sign in",
    form: <EmailSignInForm />,
    values: signInValues,
    button: /sign in/i,
    fallback: "Invalid email or password",
  },
  {
    name: "sign up",
    form: <EmailSignUpForm />,
    values: signUpValues,
    button: /create account/i,
    fallback: "Failed to create account",
  },
  {
    name: "reset password",
    form: <ResetPasswordForm />,
    values: resetValues,
    button: /reset password/i,
    fallback: "Failed to reset password",
  },
]

describe.each(forms)("$name", ({ form, values, button, fallback }) => {
  test("shows the server's message", async () => {
    call.mockResolvedValue({ error: { status: 400, message: "Nope" } })
    render(form)
    await submit(values, button)
    expect(await screen.findByText("Nope")).toBeInTheDocument()
  })

  test("falls back to its own message", async () => {
    call.mockResolvedValue({ error: { status: 400 } })
    render(form)
    await submit(values, button)
    expect(await screen.findByText(fallback)).toBeInTheDocument()
  })

  test("reports a failed request", async () => {
    call.mockRejectedValue(new Error("offline"))
    render(form)
    await submit(values, button)
    expect(
      await screen.findByText("An unexpected error occurred")
    ).toBeInTheDocument()
  })
})

describe("success and local checks", () => {
  test("sign in goes to the callback URL", async () => {
    call.mockResolvedValue({ error: null })
    render(<EmailSignInForm callbackUrl="/map" />)
    await submit(signInValues, /sign in/i)
    expect(push).toHaveBeenCalledWith("/map")
  })

  test("an unverified address gets a resend link", async () => {
    call.mockResolvedValue({ error: { message: "Email not verified" } })
    render(<EmailSignInForm />)
    await submit(signInValues, /sign in/i)
    expect(
      await screen.findByRole("link", { name: "Resend verification email" })
    ).toBeInTheDocument()
  })

  test("sign up asks to check the e-mail", async () => {
    call.mockResolvedValue({ error: null })
    render(<EmailSignUpForm />)
    await submit(signUpValues, /create account/i)
    expect(await screen.findByText("Check your email")).toBeInTheDocument()
  })

  test("reset password confirms the change", async () => {
    call.mockResolvedValue({ error: null })
    render(<ResetPasswordForm />)
    await submit(resetValues, /reset password/i)
    expect(
      await screen.findByText("Your password has been reset successfully.")
    ).toBeInTheDocument()
  })

  test.each([
    [
      <EmailSignUpForm key="s" />,
      { ...signUpValues, "signup-confirm-password": "different123" },
      /create account/i,
    ],
    [
      <ResetPasswordForm key="r" />,
      { ...resetValues, "reset-confirm-password": "different123" },
      /reset password/i,
    ],
  ])("different passwords send nothing", async (form, values, button) => {
    render(form)
    await submit(values, button)
    expect(screen.getByText("Passwords do not match")).toBeInTheDocument()
    expect(call).not.toHaveBeenCalled()
  })

  test("reset password without a token offers a new link", () => {
    query.value = ""
    render(<ResetPasswordForm />)
    expect(
      screen.getByRole("link", { name: "Request a new reset link" })
    ).toBeInTheDocument()
  })

  test.each([
    [{ error: { status: 400, message: "Nope" } }, "Nope"],
    [{ error: { status: 400 } }, "Could not sign in. Please try again."],
  ])("social sign-in reports %j", async (result, message) => {
    call.mockResolvedValue(result)
    render(<AuthButton provider="google" />)
    await userEvent.click(screen.getByRole("button", { name: /google/i }))
    expect(await screen.findByText(message)).toBeInTheDocument()
  })

  test("social sign-in stays silent on success", async () => {
    call.mockResolvedValue(undefined)
    render(<AuthButton provider="github" callbackUrl="/map" />)
    await userEvent.click(screen.getByRole("button", { name: /github/i }))
    expect(call).toHaveBeenCalledWith({
      provider: "github",
      callbackURL: "/map",
    })
    expect(screen.queryByText(/could not/i)).toBeNull()
  })
})
