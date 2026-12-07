/**
 * Pure planning rules: archive gate, descendant expansion, delete plan,
 * and path-safe trash entry names.
 * @module dsh-session-workspace-manager/plan
 */

/** Canonical session id spelling used for comparisons. */
export function canonicalSessionId(id) {
  if (typeof id !== 'string' || id === '') return ''
  return id.startsWith('session-') ? id : 'session-' + id
}

/** Canonical set of archived ids. */
export function archivedIdSet(ids = []) {
  return new Set(ids.map(canonicalSessionId).filter(Boolean))
}

/** Whether one id is in the archive set. */
export function isArchived(id, archivedSet) {
  return archivedSet.has(canonicalSessionId(id))
}

/** Injectively encode one string as a single filesystem-safe path segment. */
export function encodeSegment(raw) {
  if (typeof raw !== 'string' || raw.length === 0) throw new Error('cannot encode an empty path segment')
  if (raw === '.') return '~002E'
  if (raw === '..') return '~002E~002E'
  let out = ''
  for (let i = 0; i < raw.length; i += 1) {
    const code = raw.charCodeAt(i)
    const ch = String.fromCharCode(code)
    if (ch !== '~' && /^[A-Za-z0-9._-]$/.test(ch)) out += ch
    else out += '~' + code.toString(16).toUpperCase().padStart(4, '0')
  }
  return out
}

/** Stable, filesystem-safe trash entry directory name. */
export function trashEntryName(now, id) {
  const stamp = new Date(now).toISOString().replace(/[:.]/g, '-')
  return encodeSegment(stamp + '-' + canonicalSessionId(id))
}

/** Expand the selected ids with every descendant by header.parentSession. */
export function expandDescendants(rows, roots) {
  const byId = new Map(rows.map(row => [canonicalSessionId(row.id), row]))
  const children = new Map()
  for (const row of rows) {
    if (row.parentId === undefined || row.parentId === '') continue
    const parent = canonicalSessionId(row.parentId)
    const list = children.get(parent)
    if (list === undefined) children.set(parent, [canonicalSessionId(row.id)])
    else list.push(canonicalSessionId(row.id))
  }
  const seen = new Set()
  const queue = roots.map(canonicalSessionId)
  while (queue.length > 0) {
    const id = queue.shift()
    if (seen.has(id)) continue
    seen.add(id)
    for (const child of children.get(id) ?? []) queue.push(child)
  }
  return [...seen].flatMap(id => byId.has(id) ? [byId.get(id)] : [])
}

/**
 * Build the delete plan. Every target (including expanded descendants) must be
 * archived, not live, and have a JSONL storage path; otherwise the plan is
 * blocked as a whole.
 * @returns {{targets: object[], blocked: object[], totalBytes: number, childCount: number}}
 */
export function planDelete({ rows, archivedIds, ids, includeDescendants = true }) {
  const archived = archivedIdSet(archivedIds)
  const selected = [...new Set((ids ?? []).map(canonicalSessionId).filter(Boolean))]
  if (selected.length === 0) return { targets: [], blocked: [{ id: '', reason: 'no-selection' }], totalBytes: 0, childCount: 0 }
  const known = new Map(rows.map(row => [canonicalSessionId(row.id), row]))
  const missing = selected.filter(id => !known.has(id)).map(id => ({ id, reason: 'not-found' }))
  const expanded = includeDescendants ? expandDescendants(rows, selected) : selected.flatMap(id => known.has(id) ? [known.get(id)] : [])
  const blocked = [...missing]
  const targets = []
  for (const row of expanded) {
    if (!isArchived(row.id, archived)) blocked.push({ id: row.id, reason: 'not-archived' })
    else if (row.live === true) blocked.push({ id: row.id, reason: 'live' })
    else if (typeof row.storagePath !== 'string' || row.storagePath === '') blocked.push({ id: row.id, reason: 'no-storage' })
    else targets.push(row)
  }
  const uniqueBlocked = [...new Map(blocked.map(item => [item.id + '|' + item.reason, item])).values()]
  const totalBytes = targets.reduce((sum, row) => sum + (Number.isFinite(row.sizeBytes) ? row.sizeBytes : 0), 0)
  const childCount = Math.max(0, targets.length - selected.filter(id => known.has(id)).length)
  return { targets, blocked: uniqueBlocked, totalBytes, childCount }
}
