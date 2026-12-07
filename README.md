# dsh-session-workspace-manager

Archive-gated session management for **DeepSeek Harness**.

The panel lists every persisted session, groups them by workspace, and gives you three safe operations:

- **Delete** an archived session into a plugin-owned trash (restorable, never a silent hard delete).
- **Move an ungrouped session into a workspace** when its saved working directory already matches that workspace.
- **Create a workspace at the session's own directory and move it in**, for sessions left ungrouped after a workspace was deleted.

## Safety model

Only **archived** sessions can be moved, detached, or deleted. Unarchived rows show an **Archive** action and the dangerous actions stay disabled. Deleting also refuses sessions that are still open in the current Host process.

Cross-directory moves (moving a session into a workspace whose folder differs from the session's `cwd`) are **not supported in v0.1** because they require rewriting the session log header. That is planned for v0.2.

## Requirements

- DSH desktop/web with the JSONL session backend (`@deepseek-ai/dsh-session-persistence-jsonl`).
- Node.js 24+.

## Configuration

The plugin works with the default configuration. It stores its trash under:

```text
$DSH_HOME/session-workspace-manager/trash
```

No path needs to be configured; no absolute path is embedded in the package.

## Development

```bash
npm test          # node tests/plan.mjs && node tests/trash.mjs && node tests/move.mjs
npm run check     # syntax checks
npm pack          # local tarball for an isolated test profile
```

The source lives outside any DSH profile. Install a packed tarball into a separate test profile while developing; do not point the daily profile at this checkout.

## License

MIT
