/**
 * Archive-gated Session mutations: archive/unarchive, workspace assignment,
 * physical delete into a plugin-owned trash, restore, and purge.
 * @module dsh-session-workspace-manager/service
 */
import { cp, mkdir, readFile, rename, rm, stat, unlink, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { buildState, readTrash } from './inventory.js'
import { dataDirOf, isInside, resolveDshHome, samePath, sessionsRoot, trashRoot } from './paths.js'
import { canonicalSessionId, planDelete, trashEntryName } from './plan.js'

/** One user-facing failure with an HTTP status and stable code. */
export class ServiceError extends Error {
  constructor(code, message, status = 400, details = undefined) {
    super(message)
    this.name = 'ServiceError'
    this.code = code
    this.status = status
    this.details = details
  }
}

function workspaceContains(workspace, id) {
  return workspace.sessionIds.some(sessionId => canonicalSessionId(sessionId) === id)
}

async function moveDirectory(source, target) {
  await mkdir(dirname(target), { recursive: true })
  try {
    await rename(source, target)
    return
  } catch (error) {
    if (error?.code !== 'EXDEV') throw error
  }
  await cp(source, target, { recursive: true, force: false, errorOnExist: true })
  await rm(source, { recursive: true, force: false })
}

async function writeJsonAtomic(path, value) {
  const temporary = path + '.tmp-' + process.pid + '-' + Date.now()
  await writeFile(temporary, JSON.stringify(value, null, 2) + '\n', 'utf8')
  await rename(temporary, path)
}

async function scrubProjectionCache(dshHome, ids) {
  const directory = join(dshHome, 'storages', 'session_projcache', 'sessions')
  for (const id of ids) {
    for (const spelling of [id, id.startsWith('session-') ? id.slice(8) : id]) {
      try { await unlink(join(directory, spelling + '.json')) } catch { /* best effort */ }
    }
  }
}

/** Create the Session Workspace Manager service for one Host activation. */
export function createService(ctx, config = {}) {
  const dataDir = dataDirOf(config)
  const root = trashRoot(dataDir)
  let tail = Promise.resolve()

  const enqueue = operation => {
    const result = tail.then(operation)
    tail = result.then(() => undefined, () => undefined)
    return result
  }

  async function state() {
    return await buildState(ctx, config)
  }

  async function rowOf(id) {
    const canonical = canonicalSessionId(id)
    const stateValue = await state()
    const row = stateValue.sessions.find(candidate => candidate.id === canonical)
    if (row === undefined) throw new ServiceError('session/not-found', '会话不存在：' + canonical, 404)
    return { row, stateValue }
  }

  function requireArchived(row) {
    if (row.archived !== true) {
      throw new ServiceError('session/not-archived', '请先归档这个会话，再执行该操作。', 409, { sessionId: row.id })
    }
  }

  async function archive(id) {
    const { row } = await rowOf(id)
    try {
      await ctx.workspaceRegistry.archiveSession(row.rawId)
    } catch (error) {
      const activity = error?.activity
      if (Array.isArray(activity) && activity.length > 0) {
        throw new ServiceError('session/active', '会话仍在运行，无法归档。', 409, { sessionId: row.id, activity, cause: error?.message })
      }
      throw new ServiceError('session/archive-failed', '归档失败：' + (error?.message ?? String(error)), 500, { sessionId: row.id })
    }
    return await state()
  }

  async function unarchive(id) {
    const { row } = await rowOf(id)
    try {
      await ctx.workspaceRegistry.unarchiveSession(row.rawId)
    } catch (error) {
      throw new ServiceError('session/unarchive-failed', '取消归档失败：' + (error?.message ?? String(error)), 500)
    }
    return await state()
  }

  async function maybeUnarchive(row, unarchiveAfter) {
    if (unarchiveAfter !== true) return undefined
    try {
      await ctx.workspaceRegistry.unarchiveSession(row.rawId)
      return undefined
    } catch (error) {
      return '已移入工作区，但仍保持归档：' + (error?.message ?? String(error))
    }
  }

  async function move(id, workspaceId, options = {}) {
    const { row, stateValue } = await rowOf(id)
    requireArchived(row)
    if (!row.ungrouped) throw new ServiceError('session/not-ungrouped', '这个会话已经有工作区了。', 409)
    const target = stateValue.workspaces.find(workspace => workspace.id === workspaceId)
    if (target === undefined) throw new ServiceError('workspace/not-found', '工作区不存在。', 404)
    if (row.cwd === undefined) throw new ServiceError('session/cwd-mismatch', '会话没有工作目录，不能移入。', 409)
    if (!row.eligibleWorkspaceIds.includes(workspaceId)) {
      throw new ServiceError(
        'session/cross-directory-unsupported',
        '该会话的目录与目标工作区不同；跨目录移动 v0.2 才支持。',
        409,
        { sessionId: row.id, cwd: row.cwd, workspacePath: target.path },
      )
    }
    try {
      await ctx.workspaceRegistry.get(workspaceId).attachSession(row.rawId)
    } catch (error) {
      throw new ServiceError('session/attach-failed', '移入失败：' + (error?.message ?? String(error)), 409)
    }
    const warning = await maybeUnarchive(row, options.unarchiveAfter)
    return { state: await state(), warning }
  }

  async function createWorkspaceAndMove(id, options = {}) {
    const { row } = await rowOf(id)
    requireArchived(row)
    if (!row.ungrouped) throw new ServiceError('session/not-ungrouped', '这个会话已经有工作区了。', 409)
    if (row.cwd === undefined) throw new ServiceError('session/cwd-mismatch', '会话没有工作目录，不能新建工作区。', 409)
    let info
    try { info = await stat(row.cwd) } catch {
      throw new ServiceError('session/cwd-mismatch', '会话目录不存在：' + row.cwd, 409)
    }
    if (!info.isDirectory()) throw new ServiceError('session/cwd-mismatch', '会话目录不是一个文件夹：' + row.cwd, 409)
    let target = await ctx.workspaceRegistry.resolveByPath(row.cwd)
    if (target === undefined) {
      target = await ctx.workspaceRegistry.create(row.cwd)
    }
    try {
      await target.attachSession(row.rawId)
    } catch (error) {
      throw new ServiceError('session/attach-failed', '移入失败：' + (error?.message ?? String(error)), 409)
    }
    const warning = await maybeUnarchive(row, options.unarchiveAfter)
    return { state: await state(), warning }
  }

  async function detach(id) {
    const { row, stateValue } = await rowOf(id)
    requireArchived(row)
    if (row.ungrouped) return { state: stateValue, warning: '这个会话本来就不在任何工作区。' }
    for (const workspace of stateValue.workspaces) {
      if (!workspaceContains(workspace, row.id)) continue
      const entity = ctx.workspaceRegistry.get(workspace.id)
      if (entity === undefined) continue
      await entity.detachSession(row.rawId)
    }
    return { state: await state(), warning: undefined }
  }

  async function planDeleteSessions(ids, includeDescendants = true) {
    const stateValue = await state()
    return planDelete({ rows: stateValue.sessions, archivedIds: stateValue.archivedSessionIds, ids, includeDescendants })
  }

  async function deleteSessions(ids, options = {}) {
    return await enqueue(async () => {
      const plan = await planDeleteSessions(ids, options.includeDescendants !== false)
      if (plan.blocked.length > 0) {
        throw new ServiceError('plan/blocked', '有会话不满足删除条件，整批已取消。', 409, { blocked: plan.blocked })
      }
      if (typeof options.expectedTotal === 'number' && plan.targets.length > options.expectedTotal) {
        throw new ServiceError('plan/changed', '删除计划发生变化，请重新确认。', 409, { expectedTotal: options.expectedTotal, actual: plan.targets.length })
      }
      if (plan.targets.length === 0) throw new ServiceError('plan/empty', '没有可删除的会话。', 400)

      for (const target of plan.targets) {
        let handle
        try {
          handle = await ctx.sessionPersistence.open(target.rawId, 'write')
        } catch (error) {
          throw new ServiceError('session/live', '会话正被其他进程占用，无法删除：' + target.id, 409, { sessionId: target.id, cause: error?.message })
        } finally {
          if (handle !== undefined) await handle.close().catch(() => undefined)
        }
      }

      const moved = []
      const touchedAccounts = []
      try {
        for (const target of plan.targets) {
          if (!isInside(sessionsRoot(), target.storagePath)) {
            throw new ServiceError('storage/outside-root', '拒绝删除 sessions 根之外的路径：' + target.storagePath, 500)
          }
          await ctx.workspaceRegistry.unarchiveSession(target.rawId).catch(() => undefined)
          if (typeof ctx.workspaceRegistry.unpinSession === 'function') {
            await Promise.resolve(ctx.workspaceRegistry.unpinSession(target.rawId)).catch(() => undefined)
          }
          touchedAccounts.push({ target, workspaces: [...target.workspaceIds] })
          for (const workspaceId of target.workspaceIds) {
            const entity = ctx.workspaceRegistry.get(workspaceId)
            await entity?.detachSession(target.rawId)
          }
          const entry = trashEntryName(Date.now(), target.id)
          const entryDir = join(root, entry)
          const sessionDir = join(entryDir, 'session')
          await mkdir(entryDir, { recursive: true })
          await writeJsonAtomic(join(entryDir, 'meta.json'), {
            id: target.id,
            title: target.title,
            cwd: target.cwd,
            originalPath: target.storagePath,
            deletedAt: Date.now(),
            sizeBytes: target.sizeBytes,
            archived: true,
          })
          await moveDirectory(target.storagePath, sessionDir)
          moved.push({ target, entryDir, sessionDir })
        }
      } catch (error) {
        for (const item of moved.reverse()) {
          try {
            await moveDirectory(item.sessionDir, item.target.storagePath)
            await rm(item.entryDir, { recursive: true, force: true })
          } catch { /* keep the trash copy if rollback fails */ }
        }
        for (const item of touchedAccounts) {
          for (const workspaceId of item.workspaces) {
            const entity = ctx.workspaceRegistry.get(workspaceId)
            await entity?.attachSession(item.target.rawId).catch(() => undefined)
          }
          await ctx.workspaceRegistry.archiveSession(item.target.rawId).catch(() => undefined)
        }
        if (error instanceof ServiceError) throw error
        throw new ServiceError('delete/failed', '删除失败，已尝试回滚：' + (error?.message ?? String(error)), 500)
      }

      await scrubProjectionCache(resolveDshHome(), plan.targets.map(target => target.id))
      return {
        ok: true,
        deleted: plan.targets.map(target => target.id),
        trashEntries: moved.map(item => item.entryDir.split(/[\\/]/).at(-1)),
        state: await state(),
      }
    })
  }

  async function restore(entries = []) {
    return await enqueue(async () => {
      const available = await readTrash(config)
      const restored = []
      const warnings = []
      for (const entry of entries) {
        const item = available.find(candidate => candidate.entry === entry)
        if (item === undefined) throw new ServiceError('trash/not-found', '回收站条目不存在：' + entry, 404)
        const entryDir = join(root, item.entry)
        if (!isInside(root, entryDir)) throw new ServiceError('storage/outside-root', '拒绝访问回收站之外的路径。', 500)
        const target = item.originalPath
        if (!isInside(sessionsRoot(), target)) throw new ServiceError('storage/outside-root', '恢复目标不在 sessions 根内。', 500)
        try { await stat(target); throw new ServiceError('restore/exists', '原路径已存在，拒绝覆盖：' + target, 409) } catch (error) {
          if (error instanceof ServiceError) throw error
          if (error?.code !== 'ENOENT') throw error
        }
        await mkdir(dirname(target), { recursive: true })
        await moveDirectory(join(entryDir, 'session'), target)
        const stateValue = await state()
        const row = stateValue.sessions.find(candidate => candidate.id === item.id)
        let warning
        if (row !== undefined) {
          const matching = stateValue.workspaces.find(workspace => samePath(workspace.path, row.cwd))
          if (matching !== undefined) {
            try { await ctx.workspaceRegistry.get(matching.id).attachSession(row.rawId) } catch (error) {
              warning = '已恢复文件，但未能挂回工作区：' + (error?.message ?? String(error))
            }
          }
          if (item.archived) {
            try { await ctx.workspaceRegistry.archiveSession(row.rawId) } catch (error) {
              warning = (warning === undefined ? '' : warning + '；') + '未能重新归档：' + (error?.message ?? String(error))
            }
          }
        }
        await rm(entryDir, { recursive: true, force: true })
        restored.push(item.id)
        if (warning !== undefined) warnings.push({ id: item.id, warning })
      }
      return { ok: true, restored, warnings, state: await state() }
    })
  }

  async function purge(entries = []) {
    return await enqueue(async () => {
      const available = await readTrash(config)
      const purged = []
      for (const entry of entries) {
        const item = available.find(candidate => candidate.entry === entry)
        if (item === undefined) throw new ServiceError('trash/not-found', '回收站条目不存在：' + entry, 404)
        const entryDir = join(root, item.entry)
        if (!isInside(root, entryDir)) throw new ServiceError('storage/outside-root', '拒绝删除回收站之外的路径。', 500)
        await rm(entryDir, { recursive: true, force: false })
        purged.push(item.id)
      }
      return { ok: true, purged, state: await state() }
    })
  }

  return {
    state,
    archive: id => enqueue(() => archive(id)),
    unarchive: id => enqueue(() => unarchive(id)),
    move: (...args) => enqueue(() => move(...args)),
    createWorkspaceAndMove: (...args) => enqueue(() => createWorkspaceAndMove(...args)),
    detach: id => enqueue(() => detach(id)),
    planDelete: planDeleteSessions,
    delete: deleteSessions,
    restore,
    purge,
  }
}