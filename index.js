/**
 * Host entry for dsh-session-workspace-manager.
 * Archive-gated Session deletion and workspace assignment.
 * @module dsh-session-workspace-manager
 */
import { registerRoutes } from './lib/api.js'
import { createService } from './lib/service.js'

export const name = 'session-workspace-manager'

export const inject = ['webServer', 'sessionPersistence', 'workspaceRegistry', 'sessions']

/**
 * Register the panel routes. No background listeners, no timers, no model calls.
 * @param {object} ctx - Host context.
 * @param {object} config - Plugin config; empty means defaults.
 */
export function apply(ctx, config = {}) {
  const service = createService(ctx, config)
  const disposers = registerRoutes({ ctx, service })
  ctx.effect(() => () => {
    for (const dispose of disposers) {
      try { dispose() } catch { /* route fiber already gone */ }
    }
  }, 'session-workspace-manager: routes')
}
