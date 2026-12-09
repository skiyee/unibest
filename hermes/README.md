# unibest · Hermes 规范

当前分支在仓库根目录直接适配 uni-app x Vapor，使用 HBuilderX 5.34 或更高版本自带的编译器。根工程源码、配置和测试是唯一维护源。

## 三条铁律

1. 根 [pages.json](../pages.json)、[manifest.json](../manifest.json)、[vapor-native.css](../style/vapor-native.css) 是生成物。修改配置、页面元数据或源样式后执行 `pnpm vapor:prepare`。
2. 平台差异使用条件编译：`APP`、`APP-ANDROID`、`H5`、`MP-WEIXIN`、`VUE3-VAPOR`。不要用运行时 UA 猜测平台。
3. UI 优先 UnoCSS；组件、布局和 tabbar 显式导入。原生图标用已验证的图片或 iconfont，UnoCSS icon utility 不生成原生规则。

## 文档索引

| 文档 | 内容 |
| --- | --- |
| [architecture.md](architecture.md) | 事实源、根生成物和平台接缝 |
| [conventions.md](conventions.md) | SFC、类型、状态与验证 |
| [platforms.md](platforms.md) | 编译平台边界与兼容性 |
| [api.md](api.md) | 请求、认证、错误与上传 |
| [sop-new-page.md](sop-new-page.md) | 新页面、组件、分包和 tabbar |
| [performance.md](performance.md) | 性能验证与原生样式限制 |
| [release.md](release.md) | 发布边界与验证门禁 |
| [VAPOR-MODE.md](../VAPOR-MODE.md) | 当前验证记录 |

## 日常命令

```sh
pnpm vapor:prepare
pnpm vapor:open
pnpm dev
pnpm vapor:check:web
pnpm vapor:check:android
pnpm test:run
pnpm type-check
pnpm exec eslint <changed-files>
git diff --check
```

本分支没有 `dev:mp` / `build:mp`。小程序、iOS、HarmonyOS 尚未验收。正式发布和打包需要用户明确授权，检查适配时不执行。
