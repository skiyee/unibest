# 性能与样式规范

## 验证边界

HBuilderX 开发编译含日志、sourcemap 和未压缩代码，不能用它证明正式包性能。Android Vapor 性能测试需要 release 正式包；当前适配验证不执行正式打包，也不宣称性能提升。

Web/Android compile-only 命令只做编译验证，不代表端到端启动、布局或性能验收。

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
