# unibest — direct uni-app x Vapor branch

`feat/vapor-mode` adapts the existing repository in place. Open the repository root in HBuilderX. Root `.uvue` sources, `App.uvue`, `main.ts`, configurations and tests are the maintained application. Preparation does not copy sources or create a separate application.

## Requirements

- HBuilderX **5.34.x**, including its bundled `uniapp-cli-vite` compiler.
- Node.js 20+ and pnpm 9+; the declared manager is `pnpm@10.10.0`.
- The current wrapper supports a standard macOS HBuilderX.app installation. For a custom location, set `HBUILDERX_CLI` to `<HBuilderX.app>/Contents/MacOS/cli` and/or `HBUILDERX_PLUGIN_PACKAGE` to `<HBuilderX.app>/Contents/HBuilderX/plugins/uniapp-cli-vite/package.json`. Both must belong to the same installation. CLI and Vite both check the paths and 5.34.x compiler version before use.
- This adaptation adds no dependencies. Legacy compiler packages in the manifest are not evidence of Vapor compatibility.

## Prepare, open and check

```sh
pnpm vapor:prepare
pnpm vapor:open
pnpm vapor:check:web
pnpm vapor:check:android
```

Prepare only writes root `pages.json`, `manifest.json`, `.vapor` and `style/vapor-native.css`. Change page metadata, configuration or source styles and prepare again; never edit generated files as a lasting fix. Checks and development wrappers prepare automatically. Open the root project before compiling if HBuilderX does not already have it open.

Preparation validates page/subpackage roots, duplicates, missing configured pages, tabbar routes and custom/native tabbar images. Explicit subpackage page order and unique configuration fields are retained, while page-local metadata wins for matching fields. Configuration/CSS checks complete before root artifacts are written. Fixture integration tests exercise the actual prepare entry point.

| Command | Behavior |
| --- | --- |
| `pnpm dev`, `pnpm dev:h5` | Launch the root Web project through HBuilderX; use its printed URL. |
| `pnpm dev:app`, `pnpm dev:app-android`, `pnpm vapor:open` | Open the root project; choose device/run actions in HBuilderX. |
| `pnpm vapor:check:web`, `pnpm vapor:check:android` | Compile-only checks, without publication or packaging. |
| `pnpm build`, `pnpm build:h5`, `pnpm vapor:build:web` | Formal Web publication. |
| `pnpm build:app`, `pnpm build:app-android` | Formal Android pack, potentially submitting a remote job. |
| `pnpm vapor:precheck:android` | Contact the packaging service using production configuration, matching formal pack. |

Release/packaging/precheck operations require a separate explicit request and appropriate AppID access. They are not part of adaptation verification.

CLI result handling requires action-specific success. It recognizes explicit Chinese/English and structured JSON failures even after exit code zero. UTF-8 decoding is incremental; bounded semantic status markers survive verbose logs. Oversized incomplete log lines fail closed instead of losing a possible error. A Vite ready/stop message is insufficient for a compile check; a packaging task submission is insufficient for packaging completion.

## Runtime and source boundaries

- [manifest.config.ts](manifest.config.ts) directly declares Vapor bytecode, TypeScript scripts and style isolation v2. Use `web.router`; environment paths resolve from the repository root.
- [vite.config.ts](vite.config.ts) retains page metadata and Vue/uni-app/hook auto-import support. Automatic component/layout wrapping and `@uni-ku/root` are not installed; import/render components, layouts and tabbar explicitly. Classic `z-paging` and CLI feature integrations remain independently unverified.
- [http.ts](http/http.ts) explicitly prepares Vapor requests. APP does not send unsupported `dataType`/`responseType` options. HTTP response envelopes, Token/user state, storage and upload callbacks are validated before use.
- Single-token 401 clears local state and navigates to the registered [login page](pages/login/index.uvue); it does not call backend logout recursively. Double-token requests share a per-session refresh queue, settle every waiter and replay at most once. Session versions prevent stale refresh/login/logout/401 responses from overwriting or clearing a newer session, including when the backend returns the same Token string.
- Login uses the existing `/auth/login` + `/user/info` contract. No backend or test account was provisioned. The form prevents duplicate submit, keeps password whitespace intact, validates after interaction, and allows only registered local return pages after checking role permissions. Automatic expiry redirects preserve the page path without copying sensitive query parameters.
- [alova.ts](http/alova.ts) prepares URL/query/Token and validates responses; anonymous requests do not invalidate the active session. Alova does not provide the main HTTP wrapper's double-token refresh behavior.
- Both upload helpers use [uploadShared.ts](utils/uploadShared.ts). Android `chooseFile` uses `tempFiles[0].path`; selected/direct files have size checks. HTTP/business/JSON failures do not count as success. Direct APP/mini-program files use FileSystemManager; H5 reads Blob size and fails if unavailable.
- Routes use `UniPage.route/options`. URL flags and malformed percent encoding do not throw. Invalid tabbar storage falls back safely. Pinia validates data before hydration and before asynchronous writes; logged-out placeholder state is not rewritten after clear.

## Styles

Web uses [uno.config.ts](uno.config.ts). Native CSS scans root App, pages/components, layouts, tabbar and configured subpackages, extracts static/literal classes and safelist, removes `:root` selectors and converts `rem` to `px`.

Icon preset utilities are intentionally omitted from native CSS with an explicit prepare warning; Web safelist remains intact. Native consumers require explicit image/iconfont fallbacks; current tabbar uses local images. Variant/unknown/partly unknown `@apply` tokens are rejected rather than silently dropped or flattened. Computed classes and arbitrary browser CSS still require target review.

The home page no longer uses the unsupported `text-indent` utility. Login uses Vapor-supported vertical scrolling and isolates Web ARIA/input enhancements from APP. Android minimum/target API are 23/36 (Android 6+ minimum); final packaging/plugin compatibility remains unverified.

## Current root-project validation — 2026-12-02

These results are from the repaired direct root project. Earlier 2026-12-01 or generated-subproject results are historical and are not substituted for the checks below.

| Check | Actual result |
| --- | --- |
| Root prepare | Passed — **4 pages**, including login; 0 subpackages. Only root configuration/native CSS artifacts generated. |
| HBuilderX 5.34 Web compile | Passed — explicit `项目 unibest 编译成功。`, 4 pages. |
| HBuilderX 5.34 Android compile | Passed — Vapor bytecode, 4 pages; no native CSS/unsupported-property warning in the final compile. |
| Application tests | Passed — **17 suites / 140 tests**, including upload boundaries, refresh/401 races, login validation/return routes, Web input enhancement and real Pinia persistence. |
| Toolchain tests | Passed — **4 suites / 38 tests**, including actual prepare fixtures, missing images/pages, metadata merging, `@apply`, bounded output and compiler validation. |
| Type check | Passed — maintained TypeScript and `.uvue` sources. |
| Targeted ESLint | Passed — application, layouts/tabbar, API, request/upload/session helpers, configurations and Vapor scripts/tests. |
| Whole-repository ESLint | Failed — **810 errors / 63 warnings**, unchanged legacy scope: [customize-tab-bar/index.js](customize-tab-bar/index.js), [lime-echart hook](packages/cli/features/lime-echart/files/src/pages-demo/hooks/useEcharts.ts), [ucharts feature](packages/cli/features/ucharts/), [CLI tsconfig](packages/cli/tsconfig.json), [bump-version.js](scripts/bump-version.js). |
| Whitespace check | Passed — `git diff HEAD --check`. |
| Formal publication, packaging or remote precheck | Not run. |
| Real-device, visual parity, real-account auth/upload, iOS/HarmonyOS/mini-program acceptance | Not verified. |

Vitest uses Vue/jsdom and does not apply uni-app condition compilation. HBuilderX checks only compile the maintained entry graph; helper tests use mocks and fixture data. Browser autofill/keyboard/accessibility behavior, FileSystemManager and real backend sessions still need browser/device acceptance. Prepare continues to print the documented native-icon limitation, and the local Node runner reports proxy/Baseline-data notices; these are not native compiler errors.

All edits remain local for user review; no commit, push, publication or formal packaging was performed. Keep diagnostic logs local because they may include host/account information.
