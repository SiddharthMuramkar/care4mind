import { Buffer } from 'node:buffer'
import { createHash, createSign, generateKeyPairSync, randomUUID } from 'node:crypto'
import http from 'node:http'
import process from 'node:process'
import { URL } from 'node:url'

// Local WorkOS AuthKit wire-protocol stand-in for Playwright browser tests.
// Exercises real @workos-inc/authkit-nextjs PKCE, iron-session cookie sealing, jose RS256 JWKS
// verification, proxy session checks, POST sign-out, and deleteUser with no network access.

const standInPort = Number(process.argv[2] || 3101)
const appPort = Number(process.argv[3] || 3100)
const KEY_ID = 'e2e-workos-key-1'

const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
const publicJwk = {
  ...publicKey.export({ format: 'jwk' }),
  kid: KEY_ID,
  use: 'sig',
  alg: 'RS256',
}

/** @type {Map<string, { codeChallenge: string; email: string; firstName: string; lastName: string; authTimeOffsetSeconds: number }>} */
const authCodes = new Map()
/** @type {Map<string, { id: string; email: string; firstName: string; lastName: string }>} */
const usersByEmail = new Map()
/** @type {Map<string, { user: { id: string; email: string; firstName: string; lastName: string }; authTime: number; sessionId: string }>} */
const refreshTokens = new Map()
/** @type {Set<string>} */
const deletedUsers = new Set()
/** @type {string[]} */
const loggedOutSessions = []
/** @type {Array<{ loginHint: string | null; maxAge: string | null; screenHint: string | null; redirectUri: string | null }>} */
const authorizeRequests = []
/** @type {Map<string, { email?: string; firstName?: string; lastName?: string; authTimeOffsetSeconds?: number }>} */
const queuedByEmail = new Map()
/** @type {Array<{ email?: string; firstName?: string; lastName?: string; authTimeOffsetSeconds?: number }>} */
const queuedAnonymous = []

const b64url = (input) => Buffer.from(input).toString('base64url')

function signJwt(payload) {
  const header = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT', kid: KEY_ID }))
  const body = b64url(JSON.stringify(payload))
  const signer = createSign('RSA-SHA256')
  signer.update(`${header}.${body}`)
  signer.end()
  const sig = signer.sign(privateKey).toString('base64url')
  return `${header}.${body}.${sig}`
}

function getOrCreateUser(email, firstName, lastName) {
  const existing = usersByEmail.get(email)
  if (existing && !deletedUsers.has(existing.id)) return existing
  const user = {
    id: `user_${randomUUID().replace(/-/g, '').slice(0, 20)}`,
    email,
    firstName,
    lastName,
  }
  usersByEmail.set(email, user)
  return user
}

function serializeUser(user) {
  const now = new Date().toISOString()
  return {
    object: 'user',
    id: user.id,
    email: user.email,
    first_name: user.firstName,
    last_name: user.lastName,
    email_verified: true,
    profile_picture_url: null,
    last_sign_in_at: now,
    locale: 'en',
    created_at: now,
    updated_at: now,
    external_id: null,
    metadata: {},
  }
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    const chunks = []
    req.on('data', (chunk) => chunks.push(chunk))
    req.on('end', () => {
      try {
        const text = Buffer.concat(chunks).toString('utf8')
        resolve(text ? JSON.parse(text) : {})
      } catch (error) {
        reject(error)
      }
    })
    req.on('error', reject)
  })
}

function sendJson(res, status, data) {
  res.writeHead(status, { 'content-type': 'application/json' })
  res.end(JSON.stringify(data))
}

function issueAuthResponse(user, authTime) {
  const now = Math.floor(Date.now() / 1000)
  const sessionId = `session_${randomUUID().replace(/-/g, '').slice(0, 20)}`
  const refreshToken = `rt_${randomUUID().replace(/-/g, '')}`
  refreshTokens.set(refreshToken, { user, authTime, sessionId })
  const accessToken = signJwt({
    sub: user.id,
    sid: sessionId,
    auth_time: authTime,
    iat: now,
    // Long enough for the full multi-minute Playwright suite to share LOGGED_IN without rotating.
    exp: now + 3600,
    iss: `http://127.0.0.1:${standInPort}`,
  })
  return {
    user: serializeUser(user),
    access_token: accessToken,
    refresh_token: refreshToken,
    authentication_method: 'MagicAuth',
  }
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', `http://127.0.0.1:${standInPort}`)

  if (req.method === 'GET' && url.pathname === '/health') {
    return sendJson(res, 200, { ok: true })
  }

  if (req.method === 'GET' && url.pathname.startsWith('/sso/jwks/')) {
    return sendJson(res, 200, { keys: [publicJwk] })
  }

  if (req.method === 'GET' && url.pathname === '/user_management/authorize') {
    const redirectUri = url.searchParams.get('redirect_uri')
    const state = url.searchParams.get('state') || ''
    const codeChallenge = url.searchParams.get('code_challenge') || ''
    const loginHint = url.searchParams.get('login_hint')
    const maxAge = url.searchParams.get('max_age')
    const screenHint = url.searchParams.get('screen_hint')

    authorizeRequests.push({ loginHint, maxAge, screenHint, redirectUri })

    const override =
      (loginHint ? queuedByEmail.get(loginHint) : undefined) ?? queuedAnonymous.shift() ?? {}
    if (loginHint) queuedByEmail.delete(loginHint)

    const email = loginHint || override.email || `reader-${randomUUID().slice(0, 8)}@example.test`
    const firstName = override.firstName || 'Asha'
    const lastName = override.lastName || 'Rao'
    // Re-authentication requests carry `max_age`, which always produces a fresh login timestamp.
    const authTimeOffsetSeconds = maxAge !== null ? 0 : (override.authTimeOffsetSeconds ?? 0)

    const code = `code_${randomUUID().replace(/-/g, '')}`
    authCodes.set(code, { codeChallenge, email, firstName, lastName, authTimeOffsetSeconds })

    const target = new URL(redirectUri || `http://localhost:${appPort}/auth/callback/`)
    target.searchParams.set('code', code)
    target.searchParams.set('state', state)
    res.writeHead(302, { location: target.toString() })
    res.end()
    return
  }

  if (req.method === 'POST' && url.pathname === '/user_management/authenticate') {
    const body = await readJson(req)

    if (body.grant_type === 'authorization_code') {
      const record = authCodes.get(body.code)
      authCodes.delete(body.code)
      if (!record) {
        return sendJson(res, 400, { error: 'invalid_grant', error_description: 'Unknown code.' })
      }
      if (record.codeChallenge) {
        const expected = createHash('sha256')
          .update(String(body.code_verifier || ''))
          .digest('base64url')
        if (expected !== record.codeChallenge) {
          return sendJson(res, 400, {
            error: 'invalid_grant',
            error_description: 'PKCE code_verifier mismatch.',
          })
        }
      }
      const user = getOrCreateUser(record.email, record.firstName, record.lastName)
      const authTime = Math.floor(Date.now() / 1000) + record.authTimeOffsetSeconds
      return sendJson(res, 200, issueAuthResponse(user, authTime))
    }

    if (body.grant_type === 'refresh_token') {
      const record = refreshTokens.get(body.refresh_token)
      refreshTokens.delete(body.refresh_token)
      if (!record || deletedUsers.has(record.user.id)) {
        return sendJson(res, 400, {
          error: 'invalid_grant',
          error_description: 'Refresh token invalid.',
        })
      }
      return sendJson(res, 200, issueAuthResponse(record.user, record.authTime))
    }

    return sendJson(res, 400, { error: 'unsupported_grant_type' })
  }

  if (req.method === 'GET' && url.pathname === '/user_management/sessions/logout') {
    const sessionId = url.searchParams.get('session_id')
    if (sessionId) loggedOutSessions.push(sessionId)
    const returnTo = url.searchParams.get('return_to') || `http://localhost:${appPort}/`
    res.writeHead(302, { location: returnTo })
    res.end()
    return
  }

  const deleteMatch =
    req.method === 'DELETE' && /^\/user_management\/users\/([^/]+)$/.exec(url.pathname)
  if (deleteMatch) {
    const userId = decodeURIComponent(deleteMatch[1] || '')
    deletedUsers.add(userId)
    res.writeHead(204)
    res.end()
    return
  }

  if (req.method === 'POST' && url.pathname === '/__test__/next-auth') {
    const body = await readJson(req)
    if (body.email) queuedByEmail.set(body.email, body)
    else queuedAnonymous.push(body)
    return sendJson(res, 200, { ok: true })
  }

  if (req.method === 'GET' && url.pathname === '/__test__/state') {
    return sendJson(res, 200, {
      deletedUsers: [...deletedUsers],
      loggedOutSessions,
      authorizeRequests,
    })
  }

  sendJson(res, 404, { error: 'not_found', path: url.pathname })
})

server.listen(standInPort, '127.0.0.1')
