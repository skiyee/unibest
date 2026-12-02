<p align="center">
  <a href="https://github.com/feige996/unibest">
    <img width="160" src="./static/logo.svg">
  </a>
</p>

<h1 align="center">
  <a href="https://github.com/feige996/unibest" target="_blank">unibest — uni-app x Vapor 直接适配分支</a>
</h1>

> **当前分支说明**：`feat/vapor-mode` 在原工程根目录直接适配 uni-app x Vapor。请将仓库根目录作为 HBuilderX 工程打开；不存在、也不再生成独立的 `.vapor-project` 子工程。根目录的 `.uvue` 页面、`App.uvue`、`main.ts`、配置和测试是唯一维护源。
>
> 本页仍保留部分 unibest legacy 文档。凡标记为 legacy 的命令或平台结论，不能当作本分支 Vapor 适配或当前验证结果。

`unibest` 是基于 Vue 3、TypeScript、Vite 和 UnoCSS 的 uni-app 模板。这个分支的首要运行链是 HBuilderX 5.34 自带的 uni-app x Vapor 编译器；没有新增依赖。Web/Android 编译通过也不等于真机、视觉、认证或正式发行验收通过。

## 当前分支的环境

- HBuilderX **5.34**，使用其 bundled `uniapp-cli-vite` 编译器
- Node.js 20+
- pnpm 9+（package manager 声明为 `pnpm@10.10.0`）
- 非默认 HBuilderX 安装可设置 `HBUILDERX_PLUGIN_PACKAGE` 和/或 `HBUILDERX_CLI`；两者必须来自同一安装
- Vite 配置直接从 HBuilderX 解析 uni-app 编译器；没有启用 `@uni-ku/root` 自动布局包装，也没有组件自动注册，组件和 tabbar 应显式导入/渲染

## 目录与事实源

```text
unibest/
├── *.config.ts       # pages / manifest / UnoCSS 等事实源
├── *.uvue            # 根工程页面和组件（迁移后的维护源）
├── App.uvue          # 根应用入口
├── main.ts           # 根启动入口
├── pages.json        # vapor:prepare 生成，不手改
├── manifest.json     # vapor:prepare 生成，不手改
├── .vapor            # Vapor 工程标记
├── style/
│   └── vapor-native.css # vapor:prepare 生成，不手改
├── scripts/
│   └── prepare-vapor-project.mjs # 只生成根配置和原生 CSS，不复制源码
└── hermes/           # 工程规范
```

不要手改生成的 `pages.json`、`manifest.json` 或 `style/vapor-native.css`；修改 `pages.config.ts`、`manifest.config.ts`、页面 `definePage`、UnoCSS 或源样式后重新准备。

## 使用 Vapor 工程

```sh
pnpm install --frozen-lockfile --ignore-scripts
pnpm vapor:prepare
pnpm vapor:open

# 仅编译检查，不发布、不打包
pnpm vapor:check:web
pnpm vapor:check:android
```

脚本行为：

| 命令 | 说明 |
| --- | --- |
| `pnpm vapor:prepare` | 读取根工程，生成根 `pages.json`、`manifest.json`、`.vapor` 和 `style/vapor-native.css`；不复制源码、不创建子工程。 |
| `pnpm vapor:open` | 用 HBuilderX 打开仓库根目录。 |
| `pnpm dev` / `pnpm dev:h5` | 通过 HBuilderX 启动根工程 Web；使用 HBuilderX 输出的地址。 |
| `pnpm dev:app` | 仅打开根工程，设备运行由 HBuilderX 完成。 |
| `pnpm vapor:check:web` / `pnpm vapor:check:android` | 对根工程执行 HBuilderX 编译检查。 |
| `pnpm build` / `pnpm build:h5` / `pnpm vapor:build:web` | Web 正式发布命令，可能受 AppID 权限影响；验证时不要执行。 |
| `pnpm build:app` | Android 正式 `pack`，可能提交打包任务；验证时不要执行。 |
| `pnpm vapor:precheck:android` | Android 打包预检，访问打包服务，不是纯离线检查。 |

正式 Web 发布和 Android 打包需要登录 HBuilderX 账号拥有或共享目标 AppID。默认值来自 `manifest.config.ts` / `env/`，可用 `VAPOR_UNI_APPID` 覆盖。包装器会检查结构化结果、错误文本和明确的编译成功信息；Vite 启动/停止日志或进程退出码 0 本身不能证明成功。

## 兼容性边界

- `manifest.config.ts` 原生声明 `uni-app-x` Vapor、bytecode、TypeScript script 和 style isolation v2；Web 路由使用 `web.router`，不要重新加入会遮蔽它的 `h5.router`。
- HTTP wrapper 和工具上传会显式准备 Vapor 请求参数；`hooks/useUpload.ts` 也已显式准备 URL、header 和 timeout；上传行为仍需目标端验收。
- 原生 CSS 会处理静态/字面动态类名、safelist、`:root` 和 `rem`；计算式类名、任意浏览器 CSS 需要独立检查，`text-indent` 可能产生原生警告。
- `@uni-ku/root`、自动 layout 包装、组件自动注册未启用；legacy UI（例如 `z-paging`）不能默认视为兼容。
- mini-program、iOS、HarmonyOS、真实设备、视觉一致性、认证流程和正式发行均未由“编译成功”覆盖。

## 当前验证记录

以下为 2026-12-01 **直接根工程迁移后**实际运行的结果。旧 `.vapor-project` 方案的测试和编译结果仅是历史记录，不得冒充本分支验证。

| 检查 | 当前结果 |
| --- | --- |
| `pnpm vapor:prepare` 与根配置断言 | 通过：原仓库根工程，3 个页面，原静态资源完整保留 |
| HBuilderX 5.34 `pnpm vapor:check:web` | 通过：根工程 Vapor 编译成功 |
| HBuilderX 5.34 `pnpm vapor:check:android` | 通过：Vapor 字节码、3 个页面；保留一条 `text-indent` 警告 |
| `pnpm test:run` / `pnpm test:toolchain` | 62 个应用测试与 20 个工具链测试通过 |
| `pnpm type-check` | 通过，包含 `.uvue` 源码 |
| 定向 ESLint / 全量 lint / `git diff --check` | 应用源码及本次配置/脚本的 ESLint、空白检查通过；全量 lint 仍有旧 CLI/图表功能及发布脚本问题 |
| 正式 Web 发布 / Android 打包 | 本次文档任务不执行 |
| 真机、iOS、HarmonyOS、小程序验收 | 未验证 |

## Legacy 说明

以下内容属于原 unibest legacy 工作流，不能覆盖本分支的 Vapor 结论：传统 `uni` CLI 的 `dev:*` / `build:*`、`dist/build/*` 产物、无需 HBuilderX 的旧说明，以及原有多端兼容性表。它们是否仍可用，需以对应 legacy 分支/配置和独立验证为准。

## License

[MIT](https://opensource.org/license/mit/)
