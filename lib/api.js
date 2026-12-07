/**
 * Loopback-only HTTP surface for the Session Workspace Manager panel.
 * @module dsh-session-workspace-manager/api
 */
import { ServiceError } from './service.js'

const PREFIX = '/api/session-workspace-manager'
const HEADER = 'x-session-workspace-manager'

function sendJson(response, status, value) {
  response.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-cache',
  })
  response.end(JSON.stringify(value))
}

function readBody(request, limit = 1_048_576) {
  return new Promise((resolve, reject) => {
    let body = ''
    request.on('data', chunk => {
      body += chunk
      if (body.length > limit) {
        request.destroy()
        reject(new ServiceError('request/too-large', '请求体过大。', 413))
      }
    })
    request.on('error', reject)
    request.on('end', () => {
      if (body === '') return resolve({})
      try { resolve(JSON.parse(body)) } catch { reject(new ServiceError('request/bad-json', '请求体不是合法 JSON。', 400)) }
    })
  })
}

function fromLoopback(request) {
  const address = request.socket?.remoteAddress ?? ''
  return address === '127.0.0.1' || address === '::1' || address === '::ffff:127.0.0.1'
}

function guard(request) {
  if (request.headers[HEADER] !== '1') return 'missing plugin header'
  if (request.method === 'POST') {
    const type = String(request.headers['content-type'] ?? '').toLowerCase()
    if (!type.startsWith('application/json')) return 'content-type must be application/json'
  }
  const origin = request.headers.origin
  if (typeof origin === 'string') {
    let parsed
    try { parsed = new URL(origin) } catch { return 'cross-origin request rejected' }
    const sameHost = parsed.host !== '' && parsed.host === request.headers.host
    const appScheme = parsed.protocol === 'dsh-app:' || parsed.protocol === 'app:'
    if (!sameHost && !appScheme) return 'cross-origin request rejected'
  }
  return undefined
}

function errorPayload(error) {
  if (error instanceof ServiceError) {
    return {
      status: error.status,
      body: { ok: false, code: error.code, error: error.message, details: error.details },
    }
  }
  return { status: 500, body: { ok: false, code: 'internal', error: error?.message ?? String(error) } }
}

/** Register every panel route on the Host web server. */
export function registerRoutes({ ctx, service }) {
  const disposers = []
  const register = (path, handler) => {
    disposers.push(ctx.webServer.register({
    kind: 'exact',
    path: PREFIX + path,
    handler: async (request, response) => {
      try {
        if (!fromLoopback(request)) return sendJson(response, 403, { ok: false, code: 'forbidden', error: 'loopback requests only' })
        const denied = guard(request)
        if (denied !== undefined) return sendJson(response, 403, { ok: false, code: 'forbidden', error: denied })
        await handler(request, response)
      } catch (error) {
        const { status, body } = errorPayload(error)
        return sendJson(response, status, body)
      }
    },
  }))
  }

  register('/state', async (request, response) => {
    if (request.method !== 'GET' && request.method !== 'HEAD') return sendJson(response, 405, { ok: false, code: 'method', error: 'GET only' })
    return sendJson(response, 200, await service.state())
  })

  const post = (path, operation) => register(path, async (request, response) => {
    if (request.method !== 'POST') return sendJson(response, 405, { ok: false, code: 'method', error: 'POST only' })
    const body = await readBody(request)
    return sendJson(response, 200, await operation(body))
  })

  post('/archive', body => service.archive(body.sessionId))
  post('/unarchive', body => service.unarchive(body.sessionId))
  post('/move', body => service.move(body.sessionId, body.workspaceId, { unarchiveAfter: body.unarchiveAfter === true }))
  post('/create-workspace', body => service.createWorkspaceAndMove(body.sessionId, { unarchiveAfter: body.unarchiveAfter === true }))
  post('/detach', body => service.detach(body.sessionId))
  post('/plan-delete', async body => {
    const plan = await service.planDelete(body.sessionIds, body.includeDescendants !== false)
    return {
      ok: true,
      targets: plan.targets.map(row => ({ id: row.id, title: row.title, cwd: row.cwd, sizeBytes: row.sizeBytes })),
      blocked: plan.blocked,
      totalBytes: plan.totalBytes,
      childCount: plan.childCount,
    }
  })
  post('/delete', body => service.delete(body.sessionIds, {
    includeDescendants: body.includeDescendants !== false,
    expectedTotal: typeof body.expectedTotal === 'number' ? body.expectedTotal : undefined,
  }))
  post('/restore', body => service.restore(body.entries))
  post('/purge', body => service.purge(body.entries))
  return disposers
}