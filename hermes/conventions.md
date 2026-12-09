# 代码规范

## 1. 根工程 Vapor SFC

- 页面和组件维护源使用 `.uvue`；`App.uvue` 是根应用入口，`main.ts` 是根启动入口。
- `<script setup lang="ts">` 放在前面，随后是 `<template>` 和 `<style>`；页面 `definePage(...)` 元数据保留在页面源文件中。
- Vapor 编译直接处理根工程，不生成或手改 `.vapor-project`。
- 组件、布局和 tabbar 显式导入/渲染；当前 Vite 未启用 `@uni-ku/root` 自动布局包装或组件自动注册。

## 2. TypeScript

- 禁止新增 `any`；对象使用 `interface`，联合类型使用 `type`，类型导入使用 `import type`。
- API 响应类型定义在 API 边界，响应和外部回调校验后才能进入业务层。
- 保留条件编译注释包裹的 import 顺序，不要为格式化强行移动平台分支。
- 根 `pages.json`、`manifest.json`、`.vapor` 和 `style/vapor-native.css` 是生成物，不能手改。

## 3. 路由与请求

- 页面元数据来自 `definePage`、`pages.config.ts` 和显式 tabbar 配置。
- 使用 `UniPage.route/options` 读取 Vapor 路由，不使用 legacy `$page.fullPath` 假设。
- 业务请求统一走 `http` 封装；Vapor wrapper 必须显式准备 URL、query、timeout 和 Authorization。
- 不依赖全局 `uni.addInterceptor('request')` 覆盖原生 Vapor；直接 `uni.uploadFile` 的 hook 需要独立适配。
- URL options、storage、响应、postMessage/SDK 回调等真边界必须校验。

## 4. 样式

- 优先 UnoCSS 原子类，主题色使用项目已有快捷方式；动态 class/icon 必须加入 `uno.config.ts` safelist。
- 根源样式和 UnoCSS 是事实源；`style/vapor-native.css` 由 `pnpm vapor:prepare` 生成，禁止手改。
- 原生 CSS 会清理浏览器 `:root`、转换 `rem` 并提取静态/字面动态类；计算式类名和任意浏览器 CSS 需要独立检查。
- 原生 `text-indent`、`gap` 可能有 HBuilderX 警告，不能把警告隐瞒成全绿。uni-app x 原生 CSS 不支持 flex `gap`、`min-height: 100%` 和 `display: block`：原生页面间距用子元素 margin，尺寸用 number/pixel 或 `height`。
- Wot UI X 组件必须从 `@wot-ui/x/components/wd-*/wd-*.vue` 独立导入，easycom 只使用 `wot.config.ts` 的精确公开清单；组件样式默认隔离，演示/局部样式要写在组件自身 `<style>` 中。

## 5. 状态管理

- store 放在 `store/`，持久化使用已配置的 Pinia 插件；不手写分散的同步 storage 业务状态。
- 读取 `uni.getStorageSync` 的结果先校验类型和结构。

## 6. 验证命令

```bash
pnpm vapor:prepare
pnpm vapor:check:web
pnpm vapor:check:android
pnpm test:run
pnpm test:toolchain
pnpm type-check
pnpm exec eslint <changed-files>
git diff --check
```

`pnpm build` / `pnpm build:h5` 是正式 Web 发布，`pnpm build:app` 是 Android 正式打包；验证或文档任务不要执行。全量 lint 若被第三方示例阻塞，报告具体路径和错误，不得声称仓库全绿。当前测试计数必须填写根工程直接迁移后的实际结果，不能复用旧独立子工程记录。

## 7. Git 与交付

- 只在本地修改；未经用户明确要求，不执行 commit、push、merge、rebase、pull、reset --hard、checkout . 或 restore .。
- 交付说明必须区分：直接根工程 Vapor 结果、未执行的正式发布/打包、未验平台/真机和 legacy 历史结论。
