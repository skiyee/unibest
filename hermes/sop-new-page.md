# 新页面 / 新组件 SOP

## 页面

1. 在根 `pages/<module>/<name>.uvue` 创建页面，采用 `<script setup lang="ts">`、`<template>`、`<style>` 顺序。
2. 保留静态 `definePage({ style: { navigationBarTitleText: '标题' } })` 元数据；动态元数据会被 prepare 拒绝。
3. 执行 `pnpm vapor:prepare`，再跑类型检查与目标端编译。类型检查本身不生成路由声明。

页面私有组件放 `components/` 或 `sections/` 子目录，扫描时不作为页面。路由工具读取 `UniPage.route/options`，不依赖 `$page.fullPath`。

## 组件与布局

组件放根 [components](../components/)，使用 `.uvue`。在使用处显式导入并渲染，布局和 tabbar 同理。当前没有挂载自动 layout/组件插件，不能照搬 legacy easycom 或直接使用 `z-paging` 的示例。

Wot UI X 组件从 `@wot-ui/x/components/wd-*/wd-*.vue` 独立导入，easycom 白名单在 [wot.config.ts](../wot.config.ts)；不要改回 `^wd-(.*)` 通配。页面用 [fg-page.uvue](../components/fg-page/fg-page.uvue) 包住以便 Toast/Dialog/Notify 和 RootPortal 工作。

## 分包

分包目录放主 `pages` 外，例如 `pages-sub/`。在 [pages.config.ts](../pages.config.ts) 的 `subPackages` 配置根路径；prepare 会扫描 `.uvue`，保留显式页面顺序与元数据。缺失页面、重复 root 或重复路由会失败。不要只改 Vite 插件，也不要手改生成的 [pages.json](../pages.json)。

## tabbar

修改 [tabbar/config.ts](../tabbar/config.ts)，并确认页面已存在。新增本地图片须有正常和选中两种状态，prepare 校验图片路径。Vapor 原生不生成 UnoCSS icon utility，必须使用已验证的原生图片/iconfont。

角色只能控制入口与导航，不替代后端权限。页面显式渲染 [tabbar](../tabbar/index.uvue)，不要假定自动包装。

## hooks 与样式

组合式函数放根 [hooks](../hooks/)；auto-import 配置会生成声明，也可以显式导入。静态/字面动态 UnoCSS 类会被原生提取，计算式类名加入 safelist；Web icon safelist 不代表原生图标可用。

源样式的 `@apply` 仅支持可直接展开的基础 utility；带媒体查询、伪类或其他 variant 的输出会被拒绝，不能压平成无条件样式。

## 验证

```sh
pnpm vapor:prepare
pnpm type-check
pnpm test:run
pnpm exec eslint <changed-files>
pnpm vapor:check:web
pnpm vapor:check:android
git diff --check
```

再执行目标设备上的交互和视觉验收。小程序、iOS、HarmonyOS 不在当前已验范围；本分支没有 `dev:mp` 命令。正式发布与打包须用户明确授权。
