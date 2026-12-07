/**
 * Read-only projection of persisted Sessions, Workspace accounting, archive
 * membership, ungrouped classification, and the plugin's trash.
 * @module dsh-session-workspace-manager/inventory
 */
import { existsSync } from 'node:fs'
import { readFile, readdir, stat } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { baseName, canonicalPath, dataDirOf, resolveDshHome, trashRoot } from './paths.js'
import { archivedIdSet, canonicalSessionId, isArchived } from './plan.js'

const TITLE_CACHE = new Map()

function bareId(id) {
  return id.startsWith('session-') ? id.slice('session-'.length) : id
}

async function readTitleFromProjcache(dshHome, id) {
  const dir = join(dshHome, 'storages', 'session_projcache', 'sessions')
  for (const spelling of [id, bareId(id)]) {
    const path = join(dir, spelling + '.json')
    try {
      const info = await stat(path)
      const cached = TITLE_CACHE.get(id)
      if (cached !== undefined && cached.mtimeMs === info.mtimeMs) return cached.title
      const parsed = JSON.parse(await readFile(path, 'utf8'))
      const record = parsed.record ?? parsed
      const value = record?.rows?.title?.val
      const title = typeof value === 'string' && value.trim() !== '' ? value.trim() : undefined
      TITLE_CACHE.set(id, { mtimeMs: info.mtimeMs, title })
      return title
    } catch {
      // Try the other spelling.
    }
  }
  return undefined
}

async function sizeOf(path) {
  try {
    const info = await stat(path)
    return { sizeBytes: info.size, updatedAt: info.mtimeMs }
  } catch {
    return { sizeBytes: undefined, updatedAt: undefined }
  }
}

/** Build one Workspace projection with canonical membership ids. */
function workspaceView(workspace) {
  return {
    id: workspace.id,
    title: workspace.title,
    path: workspace.path,
    createdAt: workspace.createdAt,
    updatedAt: workspace.updatedAt,
    sessionIds: [...workspace.sessionIds].map(canonicalSessionId),
  }
}

/** Read trash entries, ignoring incomplete or missing ones. */
export async function readTrash(config = {}) {
  const root = trashRoot(dataDirOf(config))
  let names = []
  try {
    names = (await readdir(root, { withFileTypes: true })).filter(entry => entry.isDirectory()).map(entry => entry.name)
  } catch {
    return []
  }
  const entries = []
  for (const name of names) {
    const dir = join(root, name)
    const sessionDir = join(dir, 'session')
    if (!existsSync(sessionDir)) continue
    try {
      const meta = JSON.parse(await readFile(join(dir, 'meta.json'), 'utf8'))
      if (typeof meta.id !== 'string' || typeof meta.originalPath !== 'string') continue
      entries.push({
        entry: name,
        id: canonicalSessionId(meta.id),
        title: typeof meta.title === 'string' ? meta.title : undefined,
        cwd: typeof meta.cwd === 'string' ? meta.cwd : undefined,
        originalPath: meta.originalPath,
        deletedAt: typeof meta.deletedAt === 'number' ? meta.deletedAt : undefined,
        sizeBytes: typeof meta.sizeBytes === 'number' ? meta.sizeBytes : undefined,
        archived: meta.archived !== false,
      })
    } catch {
      // A half-written entry is not advertised.
    }
  }
  entries.sort((left, right) => (right.deletedAt ?? 0) - (left.deletedAt ?? 0))
  return entries
}

/**
 * Build the complete panel state.
 * @param {object} ctx - Host context with sessionPersistence, workspaceRegistry, sessions.
 * @param {object} config - Plugin config.
 */
export async function buildState(ctx, config = {}) {
  const dshHome = resolveDshHome()
  const snapshots = await ctx.sessionPersistence.list()
  const workspaces = ctx.workspaceRegistry.list().map(workspaceView)
  const archivedIds = [...ctx.workspaceRegistry.archivedSessionIds].map(canonicalSessionId)
  const archived = archivedIdSet(archivedIds)
  const owner = new Map()
  for (const workspace of workspaces) {
    for (const id of workspace.sessionIds) owner.set(id, [...(owner.get(id) ?? []), workspace.id])
  }
  const workspaceCanonical = new Map()
  for (const workspace of workspaces) {
    const canonical = await canonicalPath(workspace.path).catch(() => workspace.path)
    workspaceCanonical.set(workspace.id, process.platform === 'win32' ? canonical.toLowerCase() : canonical)
  }

  const sessions = []
  for (const snapshot of snapshots) {
    const header = snapshot.header
    const id = canonicalSessionId(header.id)
    const location = snapshot.location
    const storageKind = location?.kind
    const storagePath = storageKind === 'jsonl' && typeof location.path === 'string'
      ? dirname(location.path)
      : undefined
    const stats = storagePath === undefined ? {} : await sizeOf(location.path)
    const title = await readTitleFromProjcache(dshHome, id)
    const live = ctx.sessions.get(header.id) !== undefined
    const cwd = typeof header.cwd === 'string' && header.cwd !== '' ? header.cwd : undefined
    const workspaceIds = owner.get(id) ?? []
    let cwdCanonical
    if (cwd !== undefined) cwdCanonical = await canonicalPath(cwd).catch(() => undefined)
    const cwdKey = cwdCanonical === undefined ? undefined : (process.platform === 'win32' ? cwdCanonical.toLowerCase() : cwdCanonical)
    const matching = cwdKey === undefined ? [] : workspaces.filter(workspace => workspaceCanonical.get(workspace.id) === cwdKey)
    const ungrouped = workspaceIds.length === 0
    let groupKind
    let blockedReason
    if (ungrouped) {
      if (cwd === undefined) { groupKind = 'missing-cwd'; blockedReason = 'no-cwd' }
      else if (cwdCanonical === undefined) { groupKind = 'missing-cwd'; blockedReason = 'cwd-missing' }
      else if (matching.length > 0) groupKind = 'matching'
      else { groupKind = 'directory-only'; blockedReason = 'no-match' }
    }
    sessions.push({
      id,
      rawId: header.id,
      title,
      cwd,
      createdAt: header.createdAt,
      updatedAt: stats.updatedAt ?? header.createdAt,
      sizeBytes: stats.sizeBytes,
      workspaceIds,
      ungrouped,
      groupKind,
      blockedReason,
      eligibleWorkspaceIds: matching.map(workspace => workspace.id),
      canCreateWorkspace: ungrouped && cwdCanonical !== undefined && matching.length === 0,
      archived: isArchived(id, archived),
      live,
      parentId: header.parentSession === undefined ? undefined : canonicalSessionId(header.parentSession),
      origin: header.origin,
      storageKind,
      storagePath,
      displayName: title ?? (cwd === undefined ? id.slice(0, 18) : baseName(cwd) + ' · ' + id.slice(0, 12)),
    })
  }
  sessions.sort((left, right) => (right.updatedAt ?? 0) - (left.updatedAt ?? 0))
  return {
    ok: true,
    dshHome,
    dataDir: dataDirOf(config),
    sessionsRoot: join(dshHome, 'sessions'),
    supportsJsonl: true,
    workspaces,
    archivedSessionIds: archivedIds,
    sessions,
    ungrouped: sessions.filter(session => session.ungrouped),
    trash: await readTrash(config),
    counts: {
      sessions: sessions.length,
      archived: sessions.filter(session => session.archived).length,
      unarchived: sessions.filter(session => !session.archived).length,
      ungrouped: sessions.filter(session => session.ungrouped).length,
      live: sessions.filter(session => session.live).length,
    },
  }
}