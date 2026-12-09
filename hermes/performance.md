# 性能与样式规范

## 验证边界

HBuilderX 开发编译含日志、sourcemap 和未压缩代码，不能用它证明正式包性能。Android Vapor 性能测试需要 release 正式包；当前适配验证不执行正式打包，也不宣称性能提升。

Web/Android compile-only 命令只做编译验证，不代表端到端启动、布局或性能验收。

[vapor-toolchain.mjs](../scripts/vapor-toolchain.mjs) 校验最低版本 5.34；更高版本不因版本号被拒绝，编译结果仍以 [实际验证记录](../VAPOR-MODE.md) 为准。

## 已消除的重复同步工作

导航和切前后台是 tabbar 状态最热的几条路径：H5 `permission.beforeEach`、`uni` 路由拦截器、tabbar 点击回调和延迟同步。它们经常在同一次操作里落到同一个目标路径，之前会重复执行同步 `uni.setStorageSync`（App 端是阻塞式原生调用）。

- [tabbar/store.ts](../tabbar/store.ts) 的 `setCurPath` 在路径未变化时直接返回：不写同步 storage，也不把 `prevPath` 抹成当前页（`prevIdx` 仍表示「上一个不同的 tab」）。空路径改为移除持久化键，不再写入空值。
- `syncCurIdxByCurrentPageAsync` 合并同一等待窗口内多次触发的延迟同步，只保留最后一次，避免 `visibilitychange`、`pageshow` 与 `switchTab` 成功回调叠加定时器并重复调用 `getCurrentPages()`。

证据只到调用次数：[tabbar/store.test.ts](../tabbar/store.test.ts) 断言「同一路径重复同步只写一次 storage」「连续延迟同步只读一次当前页面」。这不是正式包帧率或启动耗时基准，收益边界以调用次数为准。

组件画廊已经按 section 惰性挂载（一次只渲染一组示例）。五个 section 仍静态导入 Wot 组件；Web 端是否值得改为按需加载，需另行验证分包行为与实际体积，当前未改动。

## 原生样式

[uno.config.ts](../uno.config.ts) 和源样式是事实源，执行 `pnpm vapor:prepare` 生成 [vapor-native.css](../style/vapor-native.css)。不要手改生成物。

- UI 优先使用基础 UnoCSS 原子类，原生文本用 `text`，布局显式 flex。
- 原生生成支持静态类、字面动态类与 safelist；计算式类名需要显式 safelist 和目标端检查。
- 原生不生成 icon preset 的 CSS，prepare 会明确提示；当前 tabbar 使用本地图片。不要把 Web icon safelist 当作原生兼容保证。
- variant `@apply` 不可直接 flatten，prepare 会拒绝；在模板中使用对应 utility 或编写明确平台样式。
- 浏览器 `:root` 会移除，`rem` 转换为 `px`，其他浏览器 CSS 不会自动变成原生兼容 CSS。
- 首页已去掉产生原生 `text-indent` 警告的 utility。以后新增不支持样式时，应记录警告并从事实源修复。

## 分包与依赖

分包以 [pages.config.ts](../pages.config.ts) 为准；此分支没有启用 legacy bundle optimizer。小程序包体积和分包运行尚未验收。

旧 `z-paging`、图表、UI 库和 CLI feature 不能默认认为适配 Vapor。新增依赖或集成组件前检查实际目标端支持，再编译和真机验收。

不要运行 `pnpm build:h5` 只为查看包体积，它在此分支是正式发布命令。
