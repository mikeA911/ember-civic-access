import { NextResponse, type NextRequest } from 'next/server'

// The officer desk (/desk) shows what callers reported, so it sits behind a
// password (DESK_PASSWORD, user "desk"). A demo-stage guard: a pilot signs
// officers in properly.

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

export function proxy(request: NextRequest) {
  const password = process.env.DESK_PASSWORD
  if (!password || password.length < 12) return new NextResponse('The desk is not set up.', { status: 503 })
  const header = request.headers.get('authorization') ?? ''
  const [scheme, encoded] = header.split(' ')
  if (scheme === 'Basic' && encoded) {
    const decoded = atob(encoded)
    const i = decoded.indexOf(':')
    if (i > 0 && decoded.slice(0, i) === 'desk' && constantTimeEqual(decoded.slice(i + 1), password)) return NextResponse.next()
  }
  return new NextResponse('Sign in to the desk.', { status: 401, headers: { 'WWW-Authenticate': 'Basic realm="Civic desk", charset="UTF-8"' } })
}

export const config = { matcher: ['/desk', '/desk/:path*'] }
