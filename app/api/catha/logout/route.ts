import { NextResponse } from "next/server"

const SESSION_COOKIES = [
  "catha.session-token",
  "__Secure-catha.session-token",
  "authjs.session-token",
  "__Secure-authjs.session-token",
  "authjs.callback-url",
  "__Secure-authjs.callback-url",
  "authjs.csrf-token",
  "__Secure-authjs.csrf-token",
  "__Host-authjs.csrf-token",
]

function logout(request: Request) {
  const current = new URL(request.url)
  const host = current.hostname.toLowerCase()
  const onApex = host === "infusionjaba.co.ke" || host === "www.infusionjaba.co.ke"
  const loginHost = host === "infusionjaba.co.ke" ? "www.infusionjaba.co.ke" : host
  const login = new URL("/catha/login", `${current.protocol}//${loginHost}`)
  const res = NextResponse.redirect(login)
  const secure = current.protocol === "https:"
  for (const name of SESSION_COOKIES) {
    const locked = name.startsWith("__Host-") || name.startsWith("__Secure-")
    const base = {
      path: "/",
      maxAge: 0,
      httpOnly: true,
      sameSite: "lax" as const,
      secure: locked || secure,
    }
    res.cookies.set(name, "", base)
    if (onApex && !name.startsWith("__Host-")) {
      res.cookies.set(name, "", { ...base, domain: ".infusionjaba.co.ke" })
    }
  }
  return res
}

export function GET(request: Request) {
  return logout(request)
}

export function POST(request: Request) {
  return logout(request)
}
