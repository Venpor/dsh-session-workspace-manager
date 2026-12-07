import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { createService, ServiceError } from '../lib/service.js'

async function fixture({ archived = true } = {}) {
  const home = await mkdtemp(join(tmpdir(), 'swm-test-'))
  process.env.DSH_HOME = home
  const project = join(home, 'project')
  const sessionDir = join(home, 'sessions', '--project--', 'session-test')
  await mkdir(sessionDir, { recursive: true })
  await mkdir(project, { recursive: true })
  const file = join(sessionDir, 'session.v4.jsonl.zstd')
  await writeFile(file, 'header\nevent\n')
  const archivedIds = archived ? ['session-test'] : []
  const workspace = {
    id: 'ws-1',
    title: 'project',
    path: project,
    createdAt: new Date(0).toISOString(),
    updatedAt: new Date(0).toISOString(),
    sessionIds: ['session-test'],
    attachSession: async (id) => { if (!workspace.sessionIds.includes(id)) workspace.sessionIds.push(id) },
    detachSession: async (id) => { workspace.sessionIds = workspace.sessionIds.filter(value => value !== id) },
  }
  const ctx = {
    sessionPersistence: {
      list: async () => [{ header: { id: 'session-test', cwd: project, createdAt: 1 }, location: { kind: 'jsonl', path: file } }],
      open: async () => ({ close: async () => {} }),
    },
    workspaceRegistry: {
      list: () => [workspace],
      get: id => id === workspace.id ? workspace : undefined,
      get archivedSessionIds() { return archivedIds },
      archiveSession: async id => { if (!archivedIds.includes(id)) archivedIds.push(id) },
      unarchiveSession: async id => { const index = archivedIds.indexOf(id); if (index >= 0) archivedIds.splice(index, 1) },
      unpinSession: async () => {},
      resolveByPath: async path => path === project ? workspace : undefined,
      create: async () => workspace,
    },
    sessions: { get: () => undefined },
  }
  const service = createService(ctx, { dataDir: join(home, 'session-workspace-manager') })
  return { home, project, sessionDir, file, workspace, ctx, service, archivedIds }
}

test('delete moves a session to trash and restore brings it back', async () => {
  const f = await fixture()
  try {
    const before = await readFile(f.file, 'utf8')
    const plan = await f.service.planDelete(['session-test'], true)
    assert.equal(plan.blocked.length, 0)
    const result = await f.service.delete(['session-test'], { includeDescendants: true, expectedTotal: 1 })
    assert.equal(result.deleted.length, 1)
    assert.equal(existsSync(f.sessionDir), false)
    const trash = (await f.service.state()).trash
    assert.equal(trash.length, 1)
    const restored = await f.service.restore([trash[0].entry])
    assert.ok(restored.restored.includes('session-test'))
    assert.equal(await readFile(f.file, 'utf8'), before)
    assert.deepEqual(f.workspace.sessionIds, ['session-test'])
    assert.ok(f.archivedIds.includes('session-test'))
  } finally {
    await rm(f.home, { recursive: true, force: true })
  }
})

test('unarchived sessions are refused before any file move', async () => {
  const f = await fixture({ archived: false })
  try {
    await assert.rejects(
      () => f.service.delete(['session-test'], { includeDescendants: true, expectedTotal: 1 }),
      error => error instanceof ServiceError && error.code === 'plan/blocked',
    )
    assert.equal(existsSync(f.file), true)
  } finally {
    await rm(f.home, { recursive: true, force: true })
  }
})

test('purge removes a trash entry', async () => {
  const f = await fixture()
  try {
    await f.service.delete(['session-test'], { includeDescendants: true, expectedTotal: 1 })
    const trash = (await f.service.state()).trash
    await f.service.purge([trash[0].entry])
    assert.equal((await f.service.state()).trash.length, 0)
  } finally {
    await rm(f.home, { recursive: true, force: true })
  }
})
