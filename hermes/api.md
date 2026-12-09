# 请求层规范

## 分层

页面和组件调用 [api](../api/) 中的 API；统一由 [http.ts](../http/http.ts) 处理请求，通过 [interceptor.ts](../http/interceptor.ts) 准备地址、query、超时和 Token。Vapor 不依赖全局 request/uploadFile interceptor。

```ts
import { httpGet, httpPost } from '@/http/http'

const info = await httpGet<IUser>('/user/info', { id: 1 })
await httpPost('/login', { username, password }, { platform: 'web' })
```

业务不直接调用 `uni.request`。第二参是 body，第三参是 query。请求准备复制选项，不原地修改调用参数，重试不会重复拼接 query。默认 60 秒超时，APP 不发送不支持的 `dataType` / `responseType`。

## 响应与错误

[response.ts](../http/response.ts) 校验 JSON 对象或 JSON 字符串中的数字 `code`、消息和 `data`。泛型只表达业务返回类型；Token、用户信息等敏感业务数据仍要在进入 store 前校验结构，不能把 TypeScript 断言当运行时校验。

| 错误类别 | 触发 |
| --- | --- |
| `Auth` | HTTP 401 或业务码 401 |
| `Business` | 2xx 业务失败或响应格式损坏 |
| `Http` | 非 2xx 状态 |
| `Network` | 请求 fail 或初始化失败 |

默认提示错误；由页面显示时传 `hideErrorToast: true`。不要记录密码、完整 Token 或认证响应。

## 401 与会话

- 单 Token：同步清理本地会话并防抖跳转到已注册的 [登录页](../pages/login/index.uvue)，不再调用后端退出接口。
- 双 Token：仅在 refreshToken 有效时刷新，多个请求共享刷新任务。成功后重放一次；失败拒绝全部等待请求并清会话，不无限重试。
- 延迟返回的旧 Token 401 在会话已更换时直接重放一次，避免重复刷新。登录、刷新、退出和 401 处理均比对非持久化 `sessionVersion`，旧响应不能恢复已退出会话或清除新会话。
- 登录、刷新、主动退出设置 `skipAuthRefresh`，不进入自身的刷新链。匿名登录/刷新再设置 `skipAuth`。
- 主动退出可以调用后端，但无论后端成功失败都会清理本地数据。认证过期直接用 `clearTokenInfo()`。

[login.ts](../api/login.ts) 继续使用现有 `/auth/login`、`/auth/refreshToken`、`/user/info` 契约。新增登录页面不代表后端或真实账号已验收。登录回跳仅允许已注册的站内页面，并重新检查 tabbar 角色权限。

## 上传与 Alova

[useUpload.ts](../hooks/useUpload.ts) 和 [uploadFile.ts](../utils/uploadFile.ts) 共用 [uploadShared.ts](../utils/uploadShared.ts)：先验证文件路径、大小，再显式准备请求；HTTP/业务失败、JSON 损坏不会被当成上传成功。取消不触发错误回调，完成状态幂等。直接文件读不到大小时拒绝上传，不能默默绕过限额。

[alova.ts](../http/alova.ts) 已接入有效 Token、Vapor 地址准备和响应校验；`meta.ignoreAuth` 代表匿名请求，不清理现有会话。Alova 的双 Token 自动刷新不与主 HTTP 封装等价，真实网络行为仍需单独验收。

## 持久化边界

[persistence.ts](../store/persistence.ts) 在 Pinia hydrate 前校验 Token 和用户信息，只恢复符合当前认证模式的业务字段，忽略旧时钟、会话版本和额外状态；写入同样校验，退出后异步订阅不会写回无效空会话。URL 参数、storage、响应和 SDK 回调都应先校验再消费。
