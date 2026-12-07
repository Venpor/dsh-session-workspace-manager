import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createService } from '../lib/service.js'

async function fixture({ archived = true, accounted = false, create = false } = {}) {
  const home = await mkdtemp(join(tmpdir(), 'swm-move-'))
  process.env.DSH_HOME = home
  const project = join(home, 'project')
  const sessionDir = join(home, 'sessions', '--project--', 'session-test')
  await mkdir(project, { recursive: true })
  await mkdir(sessionDir, { recursive: true })
  const file = join(sessionDir, 'session.v4.jsonl.zstd')
  await writeFile(file, 'x')
  const archivedIds = archived ? ['session-test'] : []
  const workspace = {
    id: 'ws-1', title: 'project', path: project,
    createdAt: new Date(0).toISOString(), updatedAt: new Date(0).toISOString(),
    sessionIds: accounted ? ['session-test'] : [],
    attachSession: async id => { if (!workspace.sessionIds.includes(id)) workspace.sessionIds.push(id) },
    detachSession: async id => { workspace.sessionIds = workspace.sessionIds.filter(value => value !== id) },
  }
  const created = { ...workspace, id: 'ws-2', sessionIds: [], attachSession: async id => { created.sessionIds.push(id) } }
  const ctx = {
    sessionPersistence: {
      list: async () => [{ header: { id: 'session-test', cwd: project, createdAt: 1 }, location: { kind: 'jsonl', path: file } }],
      open: async () => ({ close: async () => {} }),
    },
    workspaceRegistry: {
      list: () => create ? [] : [workspace],
      get: id => id === 'ws-1' ? workspace : id === 'ws-2' ? created : undefined,
      get archivedSessionIds() { return archivedIds },
      archiveSession: async id => { if (!archivedIds.includes(id)) archivedIds.push(id) },
      unarchiveSession: async id => { const index = archivedIds.indexOf(id); if (index >= 0) archivedIds.splice(index, 1) },
      unpinSession: async () => {},
      resolveByPath: async () => create ? undefined : workspace,
      create: async () => created,
    },
    sessions: { get: () => undefined },
  }
  return { home, project, workspace, created, ctx, service: createService(ctx, { dataDir: join(home, 'session-workspace-manager') }) }
}

test('archived ungrouped session moves into a matching workspace', async () => {
  const f = await fixture()
  try {
    const state = await f.service.state()
    assert.equal(state.ungrouped.length, 1)
    assert.deepEqual(state.ungrouped[0].eligibleWorkspaceIds, ['ws-1'])
    await f.service.move('session-test', 'ws-1', { unarchiveAfter: false })
    assert.deepEqual(f.workspace.sessionIds, ['session-test'])
    const after = await f.service.state()
    assert.equal(after.ungrouped.length, 0)
  } finally { await rm(f.home, { recursive: true, force: true }) }
})

test('unarchived session refuses move', async () => {
  const f = await fixture({ archived: false })
  try {
    await assert.rejects(() => f.service.move('session-test', 'ws-1'), error => error.code === 'session/not-archived')
    assert.deepEqual(f.workspace.sessionIds, [])
  } finally { await rm(f.home, { recursive: true, force: true }) }
})

test('detach returns a session to ungrouped', async () => {
  const f = await fixture({ accounted: true })
  try {
    await f.service.detach('session-test')
    assert.deepEqual(f.workspace.sessionIds, [])
  } finally { await rm(f.home, { recursive: true, force: true }) }
})

test('create workspace and move uses the session cwd', async () => {
  const f = await fixture({ create: true })
  try {
    const state = await f.service.state()
    assert.equal(state.ungrouped[0].canCreateWorkspace, true)
    await f.service.createWorkspaceAndMove('session-test', { unarchiveAfter: false })
    assert.deepEqual(f.created.sessionIds, ['session-test'])
  } finally { await rm(f.home, { recursive: true, force: true }) }
})
