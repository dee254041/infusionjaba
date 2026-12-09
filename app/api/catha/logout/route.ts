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
  const res = NextResponse.redirect(new URL("/catha/login", request.url))
  const secure = new URL(request.url).protocol === "https:"
  for (const name of SESSION_COOKIES) {
    const locked = name.startsWith("__Host-") || name.startsWith("__Secure-")
    res.cookies.set(name, "", {
      path: "/",
      maxAge: 0,
      httpOnly: true,
      sameSite: "lax",
      secure: locked || secure,
    })
  }
  return res
}

export function GET(request: Request) {
  return logout(request)
}

export function POST(request: Request) {
  return logout(request)
}
