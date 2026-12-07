# dsh-session-workspace-manager

给 **DeepSeek Harness** 用的、以归档为前置条件的会话管理插件。

面板会列出所有已持久化会话，按工作区分组，并提供三种安全操作：

- **删除**已归档会话：移入插件自己的回收站，可恢复，不会静默硬删。
- **把未分组会话移入工作区**：仅当会话保存的工作目录已经等于目标工作区目录时可用。
- **按会话原目录新建工作区并移入**：用于工作区被删除后留下的未分组会话。

## 安全模型

只有**已归档**会话允许移入、移出或删除。未归档行只显示“归档”，危险操作保持禁用。删除还会拒绝当前 Host 进程里仍打开的会话。

跨目录移动（会话 cwd 与目标工作区目录不一致）v0.1 **不支持**，因为需要改写会话日志首帧；计划放到 v0.2。

## 要求

- DSH desktop/web，JSONL 会话后端（`@deepseek-ai/dsh-session-persistence-jsonl`）。
- Node.js 24+。

## 配置

插件使用默认配置即可。回收站位置：

```text
$DSH_HOME/session-workspace-manager/trash
```

不需要配置路径，包里也不含任何绝对路径。

## 开发

```bash
npm test          # node tests/plan.mjs && node tests/trash.mjs && node tests/move.mjs
npm run check     # 语法检查
npm pack          # 生成 tarball，装进独立测试 profile
```

源码不放在任何 DSH profile 里。开发时用打包 tarball 装进单独的测试 profile；不要让日常 profile 直接引用这个工作区。

## License

MIT
