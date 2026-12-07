window.__ModuleLoader__.load({
  id: 'dsh-session-workspace-manager',
  factory: (require) => {
    const React = require('react')
    const h = React.createElement
    const { useCallback, useEffect, useMemo, useState } = React
    const NS = 'dsh-session-workspace-manager'
    const API = '/api/session-workspace-manager'

    const DICT = {
      zh: {
        nav: '会话管理', title: '会话管理',
        subtitle: '先归档，再移出/移入工作区或删除。删除会进入插件回收站，可恢复。',
        refresh: '刷新', loading: '读取中…', search: '搜索标题或目录…',
        all: '全部', archived: '已归档', unarchived: '未归档', live: '运行中',
        ungroupedTitle: '未分组', workspacesTitle: '工作区', trashTitle: '回收站',
        noUngrouped: '没有未分组会话。', noTrash: '回收站是空的。', noSessions: '没有匹配的会话。',
        archive: '归档', unarchive: '取消归档', detach: '移出分组', delete: '删除',
        moveInto: '移入', createWorkspace: '新建工作区并移入',
        restore: '恢复', purge: '彻底删除', cancel: '取消', confirm: '确认删除',
        confirmTitle: '确认删除会话', confirmBody: '将把 {n} 个会话（含 {c} 个子会话，{size}）移入回收站。删除后可从回收站恢复。',
        confirmUnarchive: '移入后取消归档（显示到侧边栏）',
        blocked: '这些会话不能操作：{list}',
        archNotReady: '请先归档，归档后才能移出、移入或删除。',
        deleted: '已移入回收站：{n} 个会话。', restored: '已恢复：{n} 个会话。', purged: '已彻底删除。',
        moved: '已移入工作区。', created: '已新建工作区并移入。', detached: '已移出分组。',
        archivedDone: '已归档。', unarchivedDone: '已取消归档。',
        warning: '提示：{text}', error: '出错：{text}',
        cwdMissing: '目录不存在', noCwd: '没有工作目录', noMatch: '目录不属于任何工作区',
        count: '{n} 个会话', selected: '已选 {n} 个', selectAll: '全选本工作区',
        deleteSelected: '删除选中', selectArchivedOnly: '只有已归档会话能删除。',
        restoreAfter: '恢复后保持归档', deletedAt: '删除时间', original: '原路径',
        source: '来自', empty: '—',
      },
      en: {
        nav: 'Sessions', title: 'Session manager',
        subtitle: 'Archive first, then move between workspaces or delete. Deletes go to a plugin trash and can be restored.',
        refresh: 'Refresh', loading: 'Loading…', search: 'Search title or directory…',
        all: 'All', archived: 'Archived', unarchived: 'Unarchived', live: 'Live',
        ungroupedTitle: 'Ungrouped', workspacesTitle: 'Workspaces', trashTitle: 'Trash',
        noUngrouped: 'No ungrouped sessions.', noTrash: 'Trash is empty.', noSessions: 'No matching sessions.',
        archive: 'Archive', unarchive: 'Unarchive', detach: 'Detach', delete: 'Delete',
        moveInto: 'Move into', createWorkspace: 'Create workspace and move',
        restore: 'Restore', purge: 'Delete permanently', cancel: 'Cancel', confirm: 'Delete',
        confirmTitle: 'Delete sessions', confirmBody: 'Move {n} session(s) (including {c} descendant(s), {size}) to the plugin trash. They can be restored later.',
        confirmUnarchive: 'Unarchive after moving (show in sidebar)',
        blocked: 'These sessions cannot be changed: {list}',
        archNotReady: 'Archive this session first.',
        deleted: 'Moved to trash: {n} session(s).', restored: 'Restored {n} session(s).', purged: 'Permanently deleted.',
        moved: 'Moved into the workspace.', created: 'Created a workspace and moved it in.', detached: 'Detached from workspace.',
        archivedDone: 'Archived.', unarchivedDone: 'Unarchived.',
        warning: 'Notice: {text}', error: 'Error: {text}',
        cwdMissing: 'Directory missing', noCwd: 'No working directory', noMatch: 'Directory belongs to no workspace',
        count: '{n} session(s)', selected: '{n} selected', selectAll: 'Select this workspace',
        deleteSelected: 'Delete selected', selectArchivedOnly: 'Only archived sessions can be deleted.',
        restoreAfter: 'Keep archived after restore', deletedAt: 'Deleted', original: 'Original path',
        source: 'From', empty: '—',
      },
    }

    function interpolate(template, vars) {
      return String(template).replace(/\{(\w+)\}/g, (_, key) => String(vars[key] ?? ''))
    }

    function formatSize(bytes) {
      if (!Number.isFinite(bytes) || bytes <= 0) return '0 B'
      if (bytes < 1024) return bytes + ' B'
      if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB'
      return (bytes / 1024 / 1024).toFixed(1) + ' MB'
    }

    async function call(path, body) {
      const response = await fetch(API + path, {
        method: body === undefined ? 'GET' : 'POST',
        headers: body === undefined
          ? { 'x-session-workspace-manager': '1' }
          : { 'x-session-workspace-manager': '1', 'content-type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
      })
      let payload
      try { payload = await response.json() } catch { payload = { ok: false, error: 'HTTP ' + response.status } }
      if (!response.ok || payload.ok === false) {
        const error = new Error(payload.error || ('HTTP ' + response.status))
        error.code = payload.code
        error.details = payload.details
        throw error
      }
      return payload
    }

    function Icon(props) {
      const size = props && typeof props.size === 'number' ? props.size : 16
      return h('svg', { viewBox: '0 0 24 24', width: size, height: size, fill: 'none', stroke: 'currentColor', strokeWidth: '1.8', strokeLinecap: 'round', strokeLinejoin: 'round', style: { flexShrink: 0, display: 'inline-block', verticalAlign: 'middle' } },
        h('path', { d: 'M3.5 7.5A2.5 2.5 0 0 1 6 5h3l1.5 2H18a2.5 2.5 0 0 1 2.5 2.5v7A2.5 2.5 0 0 1 18 19H6a2.5 2.5 0 0 1-2.5-2.5Z' }),
        h('path', { d: 'M8.5 12.5h7M10 15h4' }))
    }

    const CSS = String.raw`
      .swm-root {
        --swm-bg: var(--dsw-alias-bg-base, #f7f8fa);
        --swm-surface: var(--dsw-alias-bg-layer-1, #ffffff);
        --swm-surface2: var(--dsw-alias-bg-layer-2, #f2f4f7);
        --swm-border: var(--dsw-alias-border-l1, #e4e7ec);
        --swm-border-strong: var(--dsw-alias-border-l2, #d0d5dd);
        --swm-text: var(--dsw-alias-label-primary, #1f2328);
        --swm-muted: var(--dsw-alias-label-secondary, #667085);
        --swm-caption: var(--dsw-alias-label-caption, #98a2b3);
        --swm-hover: var(--dsw-alias-interactive-bg-hover, rgba(38, 49, 72, 0.06));
        --swm-primary: var(--dsw-alias-button-primary-fill, #2f6feb);
        --swm-primary-hover: var(--dsw-alias-button-primary-hover, #2f6feb);
        --swm-on-primary: var(--dsw-alias-label-primary-inverted, #ffffff);
        --swm-danger: var(--dsw-alias-state-error-primary, #b42318);
        --swm-success: var(--dsw-alias-state-success-primary, #067647);
        display: flex; flex-direction: column; height: 100%; min-height: 0; overflow: auto;
        padding: 20px 22px 40px; gap: 14px; background: var(--swm-bg); color: var(--swm-text);
        font-size: 13px; font-family: var(--dsw-font-family, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif);
      }
      .swm-root > * { flex-shrink: 0; }
      .swm-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; flex-wrap: wrap; }
      .swm-title { margin: 0; font-size: 19px; font-weight: 650; letter-spacing: .01em; }
      .swm-sub { margin: 4px 0 0; color: var(--swm-muted); font-size: 12px; max-width: 760px; line-height: 1.55; }
      .swm-head-actions { display: flex; align-items: center; gap: 8px; }
      .swm-input { height: 30px; padding: 0 10px; border-radius: 7px; border: 1px solid var(--swm-border-strong); background: var(--swm-surface2); color: var(--swm-text); font-size: 12px; min-width: 240px; outline: none; }
      .swm-input:focus { border-color: var(--swm-primary); }
      .swm-btn { height: 30px; padding: 0 11px; border-radius: 7px; border: 1px solid var(--swm-border-strong); background: var(--swm-surface); color: var(--swm-text); font-size: 12px; cursor: pointer; white-space: nowrap; }
      .swm-btn:hover:not(:disabled) { background: var(--swm-hover); }
      .swm-btn:disabled { opacity: .45; cursor: not-allowed; }
      .swm-btn.primary { background: var(--swm-primary); border-color: var(--swm-primary); color: var(--swm-on-primary); }
      .swm-btn.primary:hover:not(:disabled) { background: var(--swm-primary-hover); border-color: var(--swm-primary-hover); }
      .swm-btn.danger { color: var(--swm-danger); border-color: color-mix(in srgb, var(--swm-danger) 40%, var(--swm-border-strong)); background: transparent; }
      .swm-btn.danger:hover:not(:disabled) { background: var(--dsw-alias-interactive-bg-hover-danger, rgba(242, 90, 90, .12)); }
      .swm-btn.small { height: 26px; padding: 0 8px; font-size: 11px; }
      .swm-notice { border-radius: 8px; padding: 9px 12px; font-size: 12px; border: 1px solid color-mix(in srgb, var(--swm-success) 35%, var(--swm-border)); background: color-mix(in srgb, var(--swm-success) 9%, var(--swm-surface)); color: var(--swm-success); }
      .swm-notice.err { border-color: color-mix(in srgb, var(--swm-danger) 40%, var(--swm-border)); background: color-mix(in srgb, var(--swm-danger) 9%, var(--swm-surface)); color: var(--swm-danger); }
      .swm-card { flex: 0 0 auto; border: 1px solid var(--swm-border); border-radius: 11px; background: var(--swm-surface); overflow: hidden; }
      .swm-card-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 11px 13px; border-bottom: 1px solid var(--swm-border); cursor: pointer; user-select: none; }
      .swm-card-head.static { cursor: default; }
      .swm-card-head:hover { background: var(--swm-hover); }
      .swm-card-head.static:hover { background: transparent; }
      .swm-card-title { display: flex; align-items: center; gap: 8px; font-weight: 600; font-size: 13px; min-width: 0; }
      .swm-pill { display: inline-flex; align-items: center; height: 19px; padding: 0 7px; border-radius: 999px; border: 1px solid var(--swm-border); font-size: 10px; color: var(--swm-muted); background: var(--swm-surface2); }
      .swm-pill.arch { color: var(--swm-text); border-color: var(--swm-border-strong); background: var(--swm-surface2); }
      .swm-pill.live { color: var(--swm-success); border-color: color-mix(in srgb, var(--swm-success) 40%, var(--swm-border)); background: color-mix(in srgb, var(--swm-success) 9%, var(--swm-surface)); }
      .swm-pill.warn { color: var(--swm-danger); border-color: color-mix(in srgb, var(--swm-danger) 40%, var(--swm-border)); background: color-mix(in srgb, var(--swm-danger) 8%, var(--swm-surface)); }
      .swm-rows { display: flex; flex-direction: column; }
      .swm-row { display: grid; grid-template-columns: 24px minmax(180px, 1.3fr) minmax(160px, 1fr) 130px auto; align-items: center; gap: 10px; padding: 9px 13px; border-top: 1px solid var(--swm-border); }
      .swm-row:first-child { border-top: 0; }
      .swm-row:hover { background: var(--swm-hover); }
      .swm-row-main { min-width: 0; }
      .swm-name { font-size: 12.5px; font-weight: 550; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .swm-cwd { margin-top: 2px; font-size: 10.5px; color: var(--swm-muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .swm-meta { display: flex; align-items: center; gap: 5px; flex-wrap: wrap; }
      .swm-actions { display: flex; align-items: center; gap: 5px; justify-content: flex-end; flex-wrap: wrap; }
      .swm-check { width: 14px; height: 14px; accent-color: var(--swm-primary); }
      .swm-empty { padding: 14px 13px; color: var(--swm-muted); font-size: 12px; }
      .swm-trash { display: flex; flex-direction: column; }
      .swm-trash-row { display: grid; grid-template-columns: minmax(180px, 1.4fr) minmax(140px, 1fr) 120px auto; gap: 10px; align-items: center; padding: 9px 13px; border-top: 1px solid var(--swm-border); }
      .swm-trash-row:first-child { border-top: 0; }
      .swm-overlay { position: fixed; inset: 0; background: rgba(0, 0, 0, .38); display: flex; align-items: center; justify-content: center; z-index: 50; padding: 20px; }
      .swm-modal { width: min(520px, 100%); border-radius: 12px; background: var(--swm-surface); border: 1px solid var(--swm-border-strong); box-shadow: 0 18px 50px rgba(0, 0, 0, .25); padding: 16px; color: var(--swm-text); }
      .swm-modal h3 { margin: 0 0 6px; font-size: 15px; }
      .swm-modal p { margin: 0 0 10px; line-height: 1.6; color: var(--swm-muted); font-size: 12px; }
      .swm-modal .swm-actions { justify-content: flex-end; margin-top: 14px; }
      .swm-label { display: flex; align-items: center; gap: 7px; font-size: 12px; margin: 10px 0; color: var(--swm-muted); }
      .swm-loading { padding: 40px; text-align: center; color: var(--swm-muted); }
      .swm-bulk { font-size: 11px; color: var(--swm-caption); }
      @media (max-width: 760px) { .swm-row { grid-template-columns: 22px 1fr auto; } .swm-row > .swm-meta { display: none; } .swm-trash-row { grid-template-columns: 1fr auto; } }
    `

    function SessionRow({ row, t, wsTitle, selected, onSelect, onArchive, onUnarchive, onMove, onCreate, onDetach, onDelete, busy }) {
      const archived = row.archived === true
      const canDelete = archived && !row.live
      const moveTarget = Array.isArray(row.eligibleWorkspaceIds) ? row.eligibleWorkspaceIds[0] : undefined
      const canMove = archived && row.ungrouped && moveTarget !== undefined
      const canCreate = archived && row.ungrouped && row.canCreateWorkspace === true
      let reason = ''
      if (!archived) reason = t('archNotReady')
      else if (row.ungrouped && row.groupKind === 'missing-cwd') reason = row.blockedReason === 'no-cwd' ? t('noCwd') : t('cwdMissing')
      else if (row.ungrouped && row.groupKind === 'directory-only') reason = t('noMatch')
      return h('div', { className: 'swm-row' },
        h('input', { className: 'swm-check', type: 'checkbox', checked: selected, disabled: !archived, onChange: () => onSelect(row.id) }),
        h('div', { className: 'swm-row-main' },
          h('div', { className: 'swm-name', title: row.title || row.id }, row.title || row.displayName || row.id),
          h('div', { className: 'swm-cwd', title: row.cwd || '' }, row.cwd || t('empty'))),
        h('div', { className: 'swm-meta' },
          h('span', { className: 'swm-pill ' + (archived ? 'arch' : 'warn') }, archived ? t('archived') : t('unarchived')),
          row.live ? h('span', { className: 'swm-pill live' }, t('live')) : null,
          row.ungrouped && row.groupKind === 'directory-only' ? h('span', { className: 'swm-pill warn' }, t('noMatch')) : null,
          wsTitle ? h('span', { className: 'swm-pill' }, wsTitle) : null),
        h('div', { className: 'swm-meta' }, h('span', { className: 'swm-pill' }, formatSize(row.sizeBytes))),
        h('div', { className: 'swm-actions' },
          !archived
            ? h('button', { className: 'swm-btn small primary', disabled: busy || row.live, onClick: () => onArchive(row.id) }, t('archive'))
            : h('button', { className: 'swm-btn small', disabled: busy, onClick: () => onUnarchive(row.id) }, t('unarchive')),
          archived && row.ungrouped && canMove
            ? h('button', { className: 'swm-btn small primary', disabled: busy, title: t('moveInto') + ' ' + (wsTitle || ''), onClick: () => onMove(row.id, moveTarget) }, t('moveInto') + ' ' + (wsTitle || ''))
            : null,
          archived && row.ungrouped && canCreate
            ? h('button', { className: 'swm-btn small primary', disabled: busy, onClick: () => onCreate(row.id) }, t('createWorkspace'))
            : null,
          archived && row.ungrouped && !canMove && !canCreate
            ? h('button', { className: 'swm-btn small', disabled: true, title: reason }, t('moveInto') + ' …')
            : null,
          archived && !row.ungrouped
            ? h('button', { className: 'swm-btn small', disabled: busy, onClick: () => onDetach(row.id) }, t('detach'))
            : null,
          h('button', { className: 'swm-btn small danger', disabled: busy || !canDelete, title: !archived ? t('archNotReady') : (!canDelete ? t('live') : ''), onClick: () => onDelete(row.id) }, t('delete'))))
    }

    function TrashRow({ item, t, busy, onRestore, onPurge }) {
      return h('div', { className: 'swm-trash-row' },
        h('div', { className: 'swm-row-main' },
          h('div', { className: 'swm-name' }, item.title || item.id),
          h('div', { className: 'swm-cwd', title: item.originalPath }, item.originalPath)),
        h('div', { className: 'swm-meta' },
          h('span', { className: 'swm-pill arch' }, t('archived')),
          h('span', { className: 'swm-pill' }, formatSize(item.sizeBytes))),
        h('div', { className: 'swm-cwd' }, item.deletedAt ? new Date(item.deletedAt).toLocaleString() : t('empty')),
        h('div', { className: 'swm-actions' },
          h('button', { className: 'swm-btn small primary', disabled: busy, onClick: () => onRestore(item.entry) }, t('restore')),
          h('button', { className: 'swm-btn small danger', disabled: busy, onClick: () => onPurge(item.entry) }, t('purge'))))
    }

    function Panel(props) {
      const t = typeof props?.t === 'function' ? props.t : key => DICT.zh[key] ?? key
      const refresh = props?.refresh
      const [data, setData] = useState(null)
      const [loading, setLoading] = useState(true)
      const [busy, setBusy] = useState(false)
      const [notice, setNotice] = useState(null)
      const [query, setQuery] = useState('')
      const [selected, setSelected] = useState([])
      const [confirm, setConfirm] = useState(null)
      const [unarchiveAfter, setUnarchiveAfter] = useState(true)
      const [openGroups, setOpenGroups] = useState({})
      const [openTrash, setOpenTrash] = useState(false)

      const load = useCallback(async () => {
        setLoading(true)
        try {
          const state = await call('/state')
          setData(state)
          setNotice(null)
        } catch (error) {
          setNotice({ kind: 'err', text: interpolate(t('error'), { text: error.message }) })
        } finally {
          setLoading(false)
        }
      }, [t])

      useEffect(() => { void load() }, [load])

      const refreshSidebar = useCallback(async () => {
        try { await refresh?.() } catch { /* sidebar refresh is best effort */ }
      }, [refresh])

      const applyState = async (result, message) => {
        if (result?.state) setData(result.state)
        else await load()
        if (result?.warning) setNotice({ kind: 'warn', text: interpolate(t('warning'), { text: result.warning }) })
        else if (message) setNotice({ kind: 'ok', text: message })
        setSelected([])
        await refreshSidebar()
      }

      const run = async (task, success) => {
        setBusy(true)
        setNotice(null)
        try { await task() ; if (success) setNotice({ kind: 'ok', text: success }) } catch (error) {
          const detail = error.details ? ': ' + JSON.stringify(error.details) : ''
          setNotice({ kind: 'err', text: interpolate(t('error'), { text: error.message + detail }) })
        } finally { setBusy(false) }
      }

      const archive = id => run(async () => {
        const result = await call('/archive', { sessionId: id })
        await applyState(result, t('archivedDone'))
      })
      const unarchive = id => run(async () => {
        const result = await call('/unarchive', { sessionId: id })
        await applyState(result, t('unarchivedDone'))
      })
      const move = (id, workspaceId) => run(async () => {
        const result = await call('/move', { sessionId: id, workspaceId, unarchiveAfter })
        await applyState(result, t('moved'))
      })
      const createWorkspace = id => run(async () => {
        const result = await call('/create-workspace', { sessionId: id, unarchiveAfter })
        await applyState(result, t('created'))
      })
      const detach = id => run(async () => {
        const result = await call('/detach', { sessionId: id })
        await applyState(result, t('detached'))
      })
      const openDelete = async ids => {
        if (!ids.length) return
        setBusy(true)
        try {
          const plan = await call('/plan-delete', { sessionIds: ids, includeDescendants: true })
          if (plan.blocked?.length) {
            const list = plan.blocked.map(item => item.id + ' (' + item.reason + ')').join(', ')
            setNotice({ kind: 'err', text: interpolate(t('blocked'), { list }) })
            return
          }
          setConfirm({ plan, ids, includeDescendants: true })
        } catch (error) {
          setNotice({ kind: 'err', text: interpolate(t('error'), { text: error.message }) })
        } finally { setBusy(false) }
      }
      const confirmDelete = () => run(async () => {
        if (!confirm) return
        const result = await call('/delete', { sessionIds: confirm.ids, includeDescendants: true, expectedTotal: confirm.plan.targets.length })
        setConfirm(null)
        await applyState(result, interpolate(t('deleted'), { n: result.deleted?.length ?? 0 }))
      })
      const restore = entry => run(async () => {
        const result = await call('/restore', { entries: [entry] })
        await applyState(result, interpolate(t('restored'), { n: 1 }))
      })
      const purge = entry => run(async () => {
        if (typeof window !== 'undefined' && typeof window.confirm === 'function' && !window.confirm(t('purge') + '?')) return
        const result = await call('/purge', { entries: [entry] })
        await applyState(result, t('purged'))
      })

      const wsById = useMemo(() => new Map((data?.workspaces ?? []).map(workspace => [workspace.id, workspace])), [data])
      const filtered = useMemo(() => {
        const list = data?.sessions ?? []
        const q = query.trim().toLowerCase()
        if (q === '') return list
        return list.filter(row => (row.title || '').toLowerCase().includes(q) || (row.cwd || '').toLowerCase().includes(q) || row.id.includes(q))
      }, [data, query])
      const ungrouped = filtered.filter(row => row.ungrouped)
      const groups = useMemo(() => (data?.workspaces ?? []).map(workspace => ({
        workspace,
        rows: filtered.filter(row => row.workspaceIds?.includes(workspace.id)),
      })), [data, filtered])
      const archivedSelected = selected.length > 0

      if (loading && data === null) return h('div', { className: 'swm-root' }, h('div', { className: 'swm-loading' }, t('loading')))

      const ungroupedRows = ungrouped.map(row => h(SessionRow, {
        key: row.id,
        row,
        t,
        busy,
        wsTitle: row.eligibleWorkspaceIds?.[0] ? wsById.get(row.eligibleWorkspaceIds[0])?.title : undefined,
        selected: selected.includes(row.id),
        onSelect: id => setSelected(current => current.includes(id) ? current.filter(value => value !== id) : [...current, id]),
        onArchive: archive,
        onUnarchive: unarchive,
        onMove: move,
        onCreate: createWorkspace,
        onDetach: detach,
        onDelete: id => void openDelete([id]),
      }))

      const workspaceCards = groups.map(({ workspace, rows }) => {
        const isOpen = openGroups[workspace.id] === true
        const rowsEl = rows.map(row => h(SessionRow, {
          key: row.id,
          row,
          t,
          busy,
          wsTitle: workspace.title,
          selected: selected.includes(row.id),
          onSelect: id => setSelected(current => current.includes(id) ? current.filter(value => value !== id) : [...current, id]),
          onArchive: archive,
          onUnarchive: unarchive,
          onMove: move,
          onCreate: createWorkspace,
          onDetach: detach,
          onDelete: id => void openDelete([id]),
        }))
        return h('div', { key: workspace.id },
          h('div', {
            className: 'swm-card-head',
            onClick: () => setOpenGroups(current => ({ ...current, [workspace.id]: !isOpen })),
          },
            h('div', { className: 'swm-card-title' },
              h('span', null, workspace.title),
              h('span', { className: 'swm-pill' }, interpolate(t('count'), { n: rows.length })),
              h('span', { className: 'swm-pill' }, workspace.path)),
            h('div', { className: 'swm-meta' },
              h('button', {
                className: 'swm-btn small',
                disabled: busy,
                onClick: event => {
                  event.stopPropagation()
                  const ids = rows.filter(row => row.archived && !row.live).map(row => row.id)
                  if (!ids.length) { setNotice({ kind: 'err', text: t('selectArchivedOnly') }); return }
                  setSelected(current => [...new Set([...current, ...ids])])
                },
              }, t('selectAll')),
              h('span', { className: 'swm-pill' }, isOpen ? '▾' : '▸'))),
          isOpen ? h('div', { className: 'swm-rows' }, rowsEl) : null)
      })

      const trashCard = h('div', { key: 'trash', className: 'swm-card' },
        h('div', { className: 'swm-card-head', onClick: () => setOpenTrash(current => !current) },
          h('div', { className: 'swm-card-title' }, t('trashTitle'), h('span', { className: 'swm-pill' }, String((data?.trash ?? []).length))),
          h('span', { className: 'swm-pill' }, openTrash ? '▾' : '▸')),
        openTrash
          ? ((data?.trash ?? []).length === 0
            ? h('div', { className: 'swm-empty' }, t('noTrash'))
            : h('div', { className: 'swm-trash' }, (data?.trash ?? []).map(item => h(TrashRow, {
              key: item.entry,
              item,
              t,
              busy,
              onRestore: entry => void restore(entry),
              onPurge: entry => void purge(entry),
            }))))
          : null)

      const modal = confirm ? h('div', { key: 'modal',
        className: 'swm-overlay',
        onClick: event => { if (event.target === event.currentTarget) setConfirm(null) },
      },
        h('div', { className: 'swm-modal' },
          h('h3', null, t('confirmTitle')),
          h('p', null, interpolate(t('confirmBody'), {
            n: confirm.plan.targets.length,
            c: confirm.plan.childCount,
            size: formatSize(confirm.plan.totalBytes),
          })),
          h('div', { className: 'swm-rows' }, confirm.plan.targets.slice(0, 8).map(item => h('div', { key: item.id, className: 'swm-cwd' }, item.title || item.id))),
          h('div', { className: 'swm-actions' },
            h('button', { className: 'swm-btn', disabled: busy, onClick: () => setConfirm(null) }, t('cancel')),
            h('button', { className: 'swm-btn danger', disabled: busy, onClick: () => void confirmDelete() }, t('confirm'))))) : null

      const bulkNote = archivedSelected && !confirm ? h('div', { key: 'bulk', className: 'swm-bulk' },
        h('span', null, interpolate(t('selected'), { n: selected.length }) + ' · '),
        h('label', { className: 'swm-label' },
          h('input', { type: 'checkbox', checked: unarchiveAfter, onChange: event => setUnarchiveAfter(event.target.checked) }),
          t('confirmUnarchive'))) : null

      return h('div', { className: 'swm-root' }, [
        h('style', { key: 'css' }, CSS),
        h('div', { key: 'head', className: 'swm-head' },
          h('div', null,
            h('h2', { className: 'swm-title' }, t('title')),
            h('p', { className: 'swm-sub' }, t('subtitle'))),
          h('div', { className: 'swm-head-actions' },
            h('input', { className: 'swm-input', placeholder: t('search'), value: query, onChange: event => setQuery(event.target.value) }),
            h('button', { className: 'swm-btn', disabled: busy, onClick: () => void load() }, t('refresh')))),
        notice ? h('div', { key: 'notice', className: 'swm-notice ' + (notice.kind === 'err' ? 'err' : '') }, notice.text) : null,
        h('div', { key: 'ungrouped', className: 'swm-card' },
          h('div', { className: 'swm-card-head static' },
            h('div', { className: 'swm-card-title' }, t('ungroupedTitle'), h('span', { className: 'swm-pill' }, String(ungrouped.length))),
            h('div', { className: 'swm-meta' },
              archivedSelected ? h('span', { className: 'swm-pill' }, interpolate(t('selected'), { n: selected.length })) : null,
              h('button', { className: 'swm-btn small danger', disabled: busy || !archivedSelected, onClick: () => void openDelete(selected) }, t('deleteSelected')))),
          ungrouped.length === 0 ? h('div', { className: 'swm-empty' }, t('noUngrouped')) : h('div', { className: 'swm-rows' }, ungroupedRows)),
        h('div', { key: 'workspaces', className: 'swm-card' },
          h('div', { className: 'swm-card-head static' },
            h('div', { className: 'swm-card-title' }, t('workspacesTitle'), h('span', { className: 'swm-pill' }, String((data?.workspaces ?? []).length)))),
          h('div', { className: 'swm-rows' }, workspaceCards)),
        trashCard,
        modal,
        bulkNote,
      ])
    }

    return {
      inject: ['slots'],
      apply(ctx) {
        const locale = (() => { try { return typeof ctx.get === 'function' ? ctx.get('locale') : undefined } catch { return undefined } })()
        const canLocalize = locale !== undefined && typeof locale.register === 'function' && typeof locale.bind === 'function'
        let t = key => DICT.zh[key] ?? key
        if (canLocalize) {
          try {
            ctx.effect(() => locale.register(NS, DICT), 'dsh-session-workspace-manager: dictionaries')
            const bound = locale.bind(NS)
            if (typeof bound === 'function') t = bound
          } catch { t = key => DICT.zh[key] ?? key }
        }
        const refresh = async () => {
          const sessions = ctx.get?.('sessions') ?? ctx.sessions
          await sessions?.refresh?.()
        }
        const options = { name: 'sidebar.panellist', id: 'session-workspace-manager', order: 33, label: () => t('nav') }
        ctx.slots.inject('sidebar.panellist', () => ctx.slots.register(options, Icon))
        ctx.slots.inject('main', () => ctx.slots.register({ name: 'main', key: 'session-workspace-manager', inject: () => ({ t, refresh }) }, Panel))
      },
    }
  },
})