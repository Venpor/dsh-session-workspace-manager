/**
 * Filesystem anchors and containment checks for the Session Workspace Manager.
 * No absolute paths are stored in code or plugin config: every root resolves
 * from DSH_HOME at runtime.
 * @module dsh-session-workspace-manager/paths
 */
import { realpath } from 'node:fs/promises'
import { homedir } from 'node:os'
import { isAbsolute, join, relative, resolve, sep } from 'node:path'

/** Resolve the single DSH home, matching the harness precedence. */
export function resolveDshHome(env = process.env) {
  const raw = typeof env.DSH_HOME === 'string' && env.DSH_HOME.trim() !== ''
    ? env.DSH_HOME.trim()
    : join(homedir(), '.dsh')
  return resolve(raw)
}

/** Default plugin data directory under the resolved DSH home. */
export function defaultDataDir(env = process.env) {
  return join(resolveDshHome(env), 'session-workspace-manager')
}

/** Resolve the configured data directory, with an empty/blank value meaning default. */
export function dataDirOf(config = {}, env = process.env) {
  const configured = typeof config.dataDir === 'string' ? config.dataDir.trim() : ''
  return configured === '' ? defaultDataDir(env) : resolve(configured)
}

/** Root that holds every persisted Session directory. */
export function sessionsRoot(env = process.env) {
  return join(resolveDshHome(env), 'sessions')
}

/** Trash root owned by this plugin. */
export function trashRoot(dataDir) {
  return join(dataDir, 'trash')
}

/** Lexical containment: true when child is root itself or lies beneath it. */
export function isInside(root, child) {
  const rootAbs = resolve(root)
  const childAbs = resolve(child)
  const rel = relative(rootAbs, childAbs)
  return rel === '' || (rel !== '..' && !rel.startsWith('..' + sep) && !isAbsolute(rel))
}

/** Canonical absolute path, resolving symlinks and short names. */
export async function canonicalPath(path) {
  return await realpath(path)
}

/** Compare two canonical paths with the platform's case rules. */
export function samePath(left, right) {
  if (left === undefined || right === undefined) return false
  const a = resolve(left)
  const b = resolve(right)
  return process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b
}

/** Display-friendly project basename for a cwd. */
export function baseName(path) {
  if (typeof path !== 'string' || path === '') return ''
  const parts = path.split(/[\\/]+/).filter(Boolean)
  return parts.at(-1) ?? path
}
