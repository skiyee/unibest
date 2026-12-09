# 架构规范

## 1. 事实源与根工程生成物

`feat/vapor-mode` 的事实源是仓库根工程：页面/组件 `.uvue`、`App.uvue`、`main.ts`、根部 `*.config.ts`、页面 `definePage` 和显式 tabbar 配置。HBuilderX 打开的路径就是仓库根目录。

| 事实源（手改这里） | 生成物（禁止手改） | 生成者 |
| --- | --- | --- |
| `pages.config.ts`、页面 `definePage`、tabbar 配置 | 根 `pages.json` | `pnpm vapor:prepare` / uni pages 插件 |
| `manifest.config.ts` | 根 `manifest.json` | `pnpm vapor:prepare` |
| 根源样式、UnoCSS 配置、`.uvue` 类名 | `style/vapor-native.css` | `pnpm vapor:prepare` |
| 页面/组件 `.uvue` | HBuilderX 直接编译 | HBuilderX 5.34 或更高版本 |
| `App.uvue`、`main.ts` | Vapor 应用入口 | HBuilderX 5.34 或更高版本 |

`pnpm vapor:prepare` 只生成根 `pages.json`、`manifest.json`、`.vapor` 和 `style/vapor-native.css`；不复制源码、不创建 `.vapor-project`。任何生成物问题都应修正事实源后重新准备。

## 2. Vite 与平台接缝

- CLI 和 Vite 从同一套 HBuilderX.app 安装中解析 uni-app Vapor 编译器；不要把另一套 CLI 和插件混用。
- 条件编译是编译期平台差异的主要手段：使用 `// #ifdef` / `// #endif`，模板使用对应注释。
- `manifest.config.ts` 直接声明 `uni-app-x` Vapor、bytecode、TypeScript script 和 style isolation v2。
- Web 路由配置使用 `web.router`；不要将路由留在会被 `web` 对象覆盖的 legacy `h5.router`。
- 环境文件从仓库根部 `env/` 绝对解析，不依赖 HBuilderX 当前工作目录。
- 当前 Vite 不启用 `@uni-ku/root`、自动 layout 包装或组件自动注册；组件、布局和 tabbar 必须显式导入/渲染。

## 3. 路由、请求与边界校验

- 页面路由元数据来自页面 `definePage`、`pages.config.ts` 和显式 tabbar 配置；不要绕过事实源手改 `pages.json`。
- Vapor 页面使用 `UniPage.route/options`，不依赖 legacy `$page.fullPath`。
- HTTP 响应在 `http` / 拦截器边界统一处理；业务层不重复猜测响应形状。
- URL options、storage、postMessage/SDK 回调和上传结果都是不可信边界，进入业务层前必须校验。
- Vapor 请求 wrapper 和工具上传显式准备 URL、query、timeout、Authorization 等参数；不把全局 `uni.addInterceptor('request')` 当作原生 Vapor 的保证。
- `hooks/useUpload.ts` 也显式准备 URL、header 和 timeout；上传行为仍需目标端验收。

## 4. 样式与组件边界

- 根 `uno.config.ts` 是 UnoCSS 事实源；动态类名和 icon 名称必须进入 safelist。
- 原生 CSS 生成处理静态/字面动态类、safelist、浏览器 `:root` 和 `rem`；计算式类名和任意浏览器 CSS 需要独立审查。
- `style/vapor-native.css` 是生成物，不能手改；原生 `text-indent` 可能产生警告，警告须记录。
- 原生文本使用受支持的文本元素，布局使用显式 flex；不要假定 Web DOM/CSS 的全部行为。
- `@uni-ku/root`、自动注册和 legacy `z-paging` 不得默认视为 Vapor 兼容，须有针对性适配或验证。

## 5. 目录分层

```text
unibest/
├── *.uvue             # 页面/组件维护源
├── App.uvue           # 应用入口
├── main.ts            # 启动入口
├── api/               # API 定义
├── components/        # 显式使用的组件
├── hooks/             # 组合式函数
├── http/              # 请求封装
├── pages/             # 页面路由
├── store/             # Pinia 状态
├── static/            # 静态资源
├── style/             # 源样式与 vapor-native.css 生成物
└── types/             # 类型声明/生成声明
```

## 6. 验收边界

`pnpm vapor:check:web` 和 `pnpm vapor:check:android` 只证明 HBuilderX 编译检查达到成功条件；不证明正式 Web 发布、Android pack、真机、视觉一致性、认证流程或其他平台运行。mini-program、iOS、HarmonyOS 当前未验。

正式发布/打包需要 AppID 权限，验证阶段不应执行。旧独立 `.vapor-project` 方案的测试计数和编译记录不能回填为本根工程迁移结果；当前结果必须由根工程迁移后的实际命令产生。
