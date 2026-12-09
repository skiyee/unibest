# 验证与发布边界

## 本地验证

```sh
pnpm vapor:prepare
pnpm vapor:open
pnpm vapor:check:web
pnpm vapor:check:android
pnpm test:run
pnpm type-check
pnpm exec eslint <changed-files>
git diff --check
```

全量 `pnpm lint` 包含 legacy CLI feature、图表与旧脚本；有失败时必须报告具体范围，不能用定向通过替代全量通过。当前实际结果见 [VAPOR-MODE.md](../VAPOR-MODE.md)。

## 正式操作

| 命令 | 行为 |
| --- | --- |
| `pnpm build` / `pnpm build:h5` / `pnpm vapor:build:web` | HBuilderX Web 正式发布 |
| `pnpm build:app` / `pnpm build:app-android` | HBuilderX Android pack，可能提交远程打包任务 |
| `pnpm vapor:precheck:android` | 访问打包服务的预检，使用 production 配置 |

这些操作需要用户明确授权及目标 AppID 权限，适配检查时不执行。CLI 检查 action 特定成功信息并拒绝明确失败或不完整状态；进程退出码 0、Vite ready、提交任务不等于发布/打包完成。

发布前单独核对生产环境、后端地址、AppID、Android API 23 最低版本/目标 API 36、插件兼容性和签名。最终 APK 行为不由编译检查覆盖。

## 尚未验收的旧流程

本分支没有 `dev:mp`、`build:mp`、`build:mp:prod`，旧 [upload-weixin.js](../scripts/upload-weixin.js) 与 CLI features 不构成 Vapor 小程序发布路径。iOS、HarmonyOS、小程序、真机、正式发行和性能均须单独验收。

依赖升级不要直接运行 legacy `uvm` 替代 HBuilderX 编译链。CLI 与 Vite 要求编译器来自同一套标准 HBuilderX.app 安装，且版本不低于 5.34。最低版本与实际验证版本分别记录；升级后重新跑目标端编译检查。

## Git

只保留本地改动。未经用户明确要求，不 commit、push、merge、rebase、pull、创建 PR 或执行破坏性恢复。提交由用户审核后自行完成。
