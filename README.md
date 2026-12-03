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

`unibest` 是基于 Vue 3、TypeScript、Vite 和 UnoCSS 的 uni-app 模板。这个分支的首要运行链是 HBuilderX 5.34 自带的 uni-app x Vapor 编译器；组件库新增官方 Wot UI X `@wot-ui/x@2.5.1`。Web/Android 编译通过也不等于真机、视觉、认证或正式发行验收通过。

## 当前分支的环境

- HBuilderX **5.34**，使用其 bundled `uniapp-cli-vite` 编译器
- Node.js 20+
- pnpm 9+（package manager 声明为 `pnpm@10.10.0`）
- 非默认 HBuilderX 安装可设置 `HBUILDERX_PLUGIN_PACKAGE` 和/或 `HBUILDERX_CLI`；两者必须来自同一标准 macOS HBuilderX.app 安装，CLI 与 Vite 均校验编译器为 5.34.x
- Vite 配置直接从 HBuilderX 解析 uni-app 编译器；没有启用 `@uni-ku/root` 自动布局包装，也没有组件自动注册，组件和 tabbar 应显式导入/渲染
- Wot UI X（`@wot-ui/x@2.5.1`）组件使用独立 `.vue` 显式导入；easycom 只使用 [wot.config.ts](wot.config.ts) 的 102 个公开组件精确映射，公开组件画廊见 [pages/wot/index.uvue](pages/wot/index.uvue)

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
| `pnpm vapor:precheck:android` | Android 打包预检，使用 production 配置并访问打包服务，不是纯离线检查。 |

正式 Web 发布和 Android 打包需要登录 HBuilderX 账号拥有或共享目标 AppID。默认值来自 `manifest.config.ts` / `env/`，可用 `VAPOR_UNI_APPID` 覆盖。包装器会检查结构化结果、错误文本和明确的编译成功信息；Vite 启动/停止日志或进程退出码 0 本身不能证明成功。

## 兼容性边界

- `manifest.config.ts` 原生声明 `uni-app-x` Vapor、bytecode、TypeScript script 和 style isolation v2；Web 路由使用 `web.router`，不要重新加入会遮蔽它的 `h5.router`。
- HTTP/Alova 与两个上传入口显式准备 Vapor 请求参数并校验响应；Android 普通文件使用 `tempFiles[0].path`。401 接入登录页，会话代际阻止过期响应覆盖新会话；真实认证/上传仍需目标端验收。
- 原生 CSS 会处理静态/字面动态类名、safelist、`:root` 和 `rem`；原生不生成 icon utility，prepare 明确提示并要求图片等 fallback。未知或 variant `@apply` 会拒绝；首页原生缩进警告已修复。uni-app x 原生 CSS 不支持 flex `gap`、`min-height: 100%` 和 `display: block`，原生页面间距应使用子元素 margin。
- `@uni-ku/root`、自动 layout 包装、组件自动注册未启用；legacy UI（例如 `z-paging`）不能默认视为兼容。
- Wot UI X 画廊在 Web 冒烟中可加载并切换五组；2.5.1 在 Vapor Web 仍有上游缺口（内部 `v-uni-*` 未解析、顺序查询降级、`wd-index-bar` 挂载卡死已改为仅 App 挂载），详见 [VAPOR-MODE.md](VAPOR-MODE.md)。
- mini-program、iOS、HarmonyOS、真实设备、视觉一致性、认证流程和正式发行均未由“编译成功”覆盖。

## 当前验证记录

以下为 2026-12-03 根工程在 Wot UI X 接入后的实际结果，完整范围见 [VAPOR-MODE.md](VAPOR-MODE.md)。旧独立子工程方案仅属于历史记录。

| 检查 | 当前结果 |
| --- | --- |
| 根工程 prepare | 通过：5 个页面（含登录页和 Wot 组件画廊），不复制源码或生成子工程 |
| HBuilderX 5.34 Web / Android | 均通过：Vapor、5 页；Android 编译 102 个公开 Wot 组件，仅剩画廊 2 条 `gap` 原生 CSS 警告 |
| 应用 / 工具链测试 | 142 个应用测试、45 个工具链测试（含 Wot 组件清单回归）通过 |
| 类型 / 定向 ESLint / 空白检查 | 通过（Wot 上游类型噪声由 patches 中的 `@ts-nocheck` 隔离） |
| 全仓库 lint | 仍有 legacy 810 个错误、63 个警告，范围见验证记录，不能称全量通过 |
| 发布 / 打包 / 远程预检 | 未执行 |
| 真机、视觉、真实认证/上传、iOS、HarmonyOS、小程序 | 未验收 |

## Legacy 说明

以下内容属于原 unibest legacy 工作流，不能覆盖本分支的 Vapor 结论：传统 `uni` CLI 的 `dev:*` / `build:*`、`dist/build/*` 产物、无需 HBuilderX 的旧说明，以及原有多端兼容性表。它们是否仍可用，需以对应 legacy 分支/配置和独立验证为准。

## License

[MIT](https://opensource.org/license/mit/)
