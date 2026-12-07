import test from 'node:test'
import assert from 'node:assert/strict'
import { planDelete, trashEntryName, expandDescendants, canonicalSessionId } from '../lib/plan.js'
import { isInside } from '../lib/paths.js'

const rows = [
  { id: 'session-a', parentId: undefined, archived: true, live: false, storagePath: 'C:/x/a', sizeBytes: 10 },
  { id: 'session-b', parentId: 'session-a', archived: true, live: false, storagePath: 'C:/x/b', sizeBytes: 20 },
  { id: 'session-c', parentId: 'session-b', archived: true, live: false, storagePath: 'C:/x/c', sizeBytes: 30 },
  { id: 'session-d', parentId: undefined, archived: false, live: false, storagePath: 'C:/x/d', sizeBytes: 40 },
]

test('descendants expand recursively', () => {
  assert.deepEqual(expandDescendants(rows, ['session-a']).map(row => row.id), ['session-a', 'session-b', 'session-c'])
})

test('delete plan counts cascaded children and bytes', () => {
  const plan = planDelete({ rows, archivedIds: ['session-a', 'session-b', 'session-c'], ids: ['session-a'], includeDescendants: true })
  assert.equal(plan.blocked.length, 0)
  assert.equal(plan.targets.length, 3)
  assert.equal(plan.totalBytes, 60)
  assert.equal(plan.childCount, 2)
})

test('unarchived child blocks the whole plan', () => {
  const plan = planDelete({ rows, archivedIds: ['session-a'], ids: ['session-a'], includeDescendants: true })
  assert.ok(plan.blocked.some(item => item.reason === 'not-archived'))
  assert.equal(plan.targets.length, 1)
})

test('live or storage-less rows block', () => {
  const plan = planDelete({ rows: [{ ...rows[0], live: true }, { ...rows[1], storagePath: undefined }], archivedIds: ['session-a', 'session-b'], ids: ['session-a', 'session-b'], includeDescendants: false })
  assert.ok(plan.blocked.some(item => item.reason === 'live'))
  assert.ok(plan.blocked.some(item => item.reason === 'no-storage'))
})

test('trash entry name is path-safe and canonical', () => {
  const name = trashEntryName(Date.parse('2026-12-07T00:00:00Z'), '11660d17-2333-4d65-9a34-45cd63f4b47e')
  assert.match(name, /^[A-Za-z0-9._~-]+$/)
  assert.ok(name.includes('session-11660d17'))
  assert.equal(canonicalSessionId('11660d17'), 'session-11660d17')
})

test('path containment refuses siblings and traversal', () => {
  assert.equal(isInside('C:/a', 'C:/a/b'), true)
  assert.equal(isInside('C:/a', 'C:/ab'), false)
  assert.equal(isInside('C:/a', 'C:/a/../b'), false)
})