# AGENTS.md - unibest 直接 Vapor 分支指南

## 项目概览

当前 `feat/vapor-mode` 在原工程根目录直接适配 uni-app x Vapor。仓库根目录就是 HBuilderX 工程；不要生成、恢复或维护 `.vapor-project` 子工程，也不要把源码复制到另一个工程。

- 最低编译链：HBuilderX **5.34 或更高版本**，使用同一安装内置的 `uniapp-cli-vite`；实际验证版本见 [VAPOR-MODE.md](VAPOR-MODE.md)
- 依赖：新增 Wot UI X `@wot-ui/x@2.5.1`（面向 uni-app x Vapor 的组件库）；其余依赖未为 Vapor 适配新增。`patches/@wot-ui__x@2.5.1.patch` 仅为其源码补 `// @ts-nocheck` 以隔离 vue-tsc 的上游类型噪声，不改变运行时
- 根入口：`App.uvue`、`main.ts`
- 页面/组件维护源：根工程 `.uvue` 文件
- 配置事实源：`pages.config.ts`、`manifest.config.ts`、UnoCSS 配置、页面 `definePage` 和显式 tabbar 配置
- 生成物：根 `pages.json`、`manifest.json`、`.vapor`、`style/vapor-native.css`

## 重要边界

1. `scripts/prepare-vapor-project.mjs` 只生成根配置和原生 CSS，绝不复制源码或创建子工程。
2. `@uni-ku/root` 自动布局包装、组件自动注册没有挂入当前 Vite 配置；组件、布局和 tabbar 必须显式导入/渲染。
3. `manifest.config.ts` 的 Web 路由使用 `web.router`，不要将路由留在会被 `web` 对象覆盖的 legacy `h5.router`。
4. Web/Android 编译成功不等于真机、视觉、认证、正式发布或打包成功。
5. mini-program、iOS、HarmonyOS 尚未验收；原生 CSS 可能出现 `text-indent`、`gap` 警告。
6. Wot 组件使用独立 `.vue` 显式导入；easycom 只用 `wot.config.ts` 的 102 个公开组件精确映射，不要改回 `^wd-(.*)` 通配（会误匹配内部 `wd-key`）。
7. 当前验证计数尚未完成时，文档只能写 Pending，不能套用旧 `.vapor-project` 方案的历史结果。

## 工程规范（Hermes）

详细规范唯一事实源在 [hermes/](./hermes/README.md)：

| 场景 | 文档 |
| --- | --- |
| 架构、事实源、根生成物、平台接缝 | [hermes/architecture.md](./hermes/architecture.md) |
| SFC、TypeScript、样式、测试和提交 | [hermes/conventions.md](./hermes/conventions.md) |
| 平台差异和条件编译 | [hermes/platforms.md](./hermes/platforms.md) |
| 请求层与错误分类 | [hermes/api.md](./hermes/api.md) |
| 页面、tabbar、hooks SOP | [hermes/sop-new-page.md](./hermes/sop-new-page.md) |

三条铁律：

1. 生成物不手改：根 `pages.json`、`manifest.json`、`style/vapor-native.css` 由配置/准备脚本生成。
2. 平台差异优先使用条件编译；不要用运行时猜测替代编译期边界。
3. UI 优先 UnoCSS 原子类；动态类名必须加入 safelist。

## 分支与协作

这是直接 Vapor 适配分支。保留用户现有暂存、未暂存和未跟踪改动；除非用户明确要求，不执行 `git commit`、`git push`、`git merge`、`git rebase`、`git pull`、`git reset --hard`、`git checkout .` 或 `git restore .`。

所有本任务修改只在本地工作区进行，不自动提交、不推送、不发布、不执行正式打包。

## 事实源与根工程结构

```text
unibest/
├── App.uvue                  # 根应用入口
├── main.ts                   # 根启动入口
├── *.uvue                    # 页面/组件维护源
├── pages.config.ts           # 路由事实源
├── manifest.config.ts        # 应用清单事实源
├── pages.json                # prepare 生成，不手改
├── manifest.json             # prepare 生成，不手改
├── .vapor                    # Vapor 标记
├── style/vapor-native.css    # prepare 生成，不手改
├── scripts/prepare-vapor-project.mjs
└── hermes/
```

## 常用命令

```bash
# 生成根配置和原生 CSS，不生成子工程
pnpm vapor:prepare

# 打开根工程 / 开发
pnpm vapor:open
pnpm dev
pnpm dev:h5
pnpm dev:app

# 仅编译检查
pnpm vapor:check:web
pnpm vapor:check:android

# 测试和检查
pnpm test:run
pnpm test:toolchain
pnpm type-check
pnpm lint
pnpm exec eslint <changed-files>
git diff --check
```

`pnpm build` / `pnpm build:h5` 是 Web 正式发布；`pnpm build:app` 是 Android 正式打包。验证和文档任务不要调用它们，除非用户明确授权并提供可用 AppID 权限。

## 代码约定

- `.uvue` 页面保持 `<script setup lang="ts">`、`<template>`、`<style>` 顺序，并保留页面 `definePage` 元数据。
- TypeScript 禁止新增 `any`；类型导入使用 `import type`。
- 请求统一走 `http` 封装；Vapor 不依赖不兼容的全局 request interceptor。
- `UniPage.route/options` 是 Vapor 路由数据来源；URL、响应、storage 和 SDK 回调在真实边界处校验。
- UnoCSS 优先；动态 icon/class 必须加入 safelist；原生 CSS 变化从源样式和配置产生。
- 组件、布局和 tabbar 显式导入，不假设自动注册。

## 交付前报告

报告必须区分：根工程直接迁移的当前结果、未运行的正式发布/打包、未验证的平台和真机范围，以及 legacy 历史结果。全量 lint 若被第三方示例阻塞，需给出具体范围，不得写成全绿。
