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

## Wot UI X components

`@wot-ui/x@2.5.1` is the official uni-app x Vapor component library (102 public components; `wd-portal-host` is an internal runtime host and is excluded). It is installed from npm and every use site imports the independent `.vue` file explicitly; pages stay `.uvue`.

- [`wot.config.ts`](wot.config.ts) maps the exact public `wd-*` tags for easycom. Keep the explicit list: the official `^wd-(.*)` wildcard also matches internal children such as `wd-key`, resolves them to nonexistent public paths and fails Android compilation.
- [`components/fg-page/fg-page.uvue`](components/fg-page/fg-page.uvue) wraps pages with `wd-config-provider` (theme from [`theme.ts`](theme.ts)), the page root and the Toast/Dialog/Notify hosts. [`hooks/useWotPage.ts`](hooks/useWotPage.ts) provides the RootPortal page root and closes feedback when the page hides.
- Login keeps the existing native `input`/`button` controls inside the `fg-page` hosts: 2.5.1 `wd-input` compiles its inner control to an unresolved `v-uni-input` on Vapor Web, so the field cannot be typed into there; Wot form controls stay in the gallery, where both targets compile even though their Vapor Web runtime is also upstream-broken. The form now uses plain `@submit` because `.prevent` throws on the Vapor Web `uni-form` event. The custom tabbar's `uiLib` branch renders `wd-icon`.
- [`pages/wot/index.uvue`](pages/wot/index.uvue) and five `sections/*.uvue` render all 102 public components as a static, local gallery: overlays start closed, and no page requests the network, permissions or media playback. [`scripts/wot-component-inventory.mjs`](scripts/wot-component-inventory.mjs) checks declarations, independent paths, the allowlist, explicit imports, reachable static template coverage and required/unknown/enum props; its regression test runs inside `pnpm test:toolchain`.
- `patches/@wot-ui__x@2.5.1.patch` adds `// @ts-nocheck` to the four library sources whose own declarations conflict with this project's classic uni-app type set. It only affects `vue-tsc`; the runtime sources are unchanged.

Native App CSS constraints apply to the gallery: uni-app x does not support flex `gap`, `min-height: 100%` or `display: block`. The page root now uses supported `height: 100%`, and each section carries its own demo styles because component styles are isolated. `gap-2`/`gap-4` are still used for Web spacing, so the Android compile reports two `gap` warnings and native App drops that spacing. Native UI should use child margins instead. Device rendering, accessibility and gestures remain unverified.

An interactive Web pass (headless Chrome for Testing, 390×844, local dev server) loads the gallery and switches all five groups; local buttons update their own state and dialogs stay closed until pressed. The same pass exposes upstream Web gaps in 2.5.1: Wot's internal `v-uni-*` elements are not resolved by the Vapor Web runtime (buttons still respond), `uni.createSelectorQuery().in(...)` returns no rendered order so grid/table/steps/tabbar/sidebar/drop-menu fall back to registration order (drop-menu stops rendering its title), `wd-index-bar` hangs the renderer on mount and is therefore mounted on App only (`#ifdef APP`), and re-entering the visual group logs `wd-rich-text` setup and `wd-circle` canvas errors. These are library/Web-runtime limitations, not build failures; they require upstream fixes or platform-specific acceptance.

## Current root-project validation — 2026-12-03

These results are from the repaired direct root project. Earlier 2026-12-01 or generated-subproject results are historical and are not substituted for the checks below.

| Check | Actual result |
| --- | --- |
| Root prepare | Passed — **5 pages** (index, about, me, login, Wot gallery); 0 subpackages. Only root configuration/native CSS artifacts generated. |
| HBuilderX 5.34 Web compile | Passed — explicit `项目 unibest 编译成功。`, 5 pages. |
| HBuilderX 5.34 Android compile | Passed — Vapor bytecode, 5 pages, all 102 public Wot components compiled; two native CSS `gap` warnings from the gallery, no unsupported-property errors. |
| Wot component inventory | Passed — 102 public / 103 global declarations / 103 independent paths / 102 reachable static template consumers; `issues: []`. |
| Web runtime smoke | Gallery shell loads and all five groups switch; the login page renders two native inputs, accepts typed values and runs client validation. Upstream Wot Web gaps are listed in the Wot UI X section; no backend was available for a real login request. |
| Application tests | Passed — **17 suites / 142 tests**, including upload boundaries, refresh/401 races, login validation/return routes, Web input enhancement, tabbar icon branch and real Pinia persistence. |
| Toolchain tests | Passed — **4 suites / 45 tests**, including prepare fixtures, missing images/pages, metadata merging, `@apply`, bounded output, compiler validation and the Wot inventory regression. |
| Type check | Passed — 0 diagnostics; the Wot `@ts-nocheck` patch removes library-internal noise while maintained sources stay checked. |
| Targeted ESLint | Passed — Wot page/hook/theme/config/scripts, application pages, login Web helper, tabbar and Vapor scripts/tests. |
| Whole-repository ESLint | Failed — **810 errors / 63 warnings**, unchanged legacy scope: [customize-tab-bar/index.js](customize-tab-bar/index.js), [lime-echart hook](packages/cli/features/lime-echart/files/src/pages-demo/hooks/useEcharts.ts), [ucharts feature](packages/cli/features/ucharts/), [CLI tsconfig](packages/cli/tsconfig.json), [bump-version.js](scripts/bump-version.js). |
| Whitespace check | Passed — `git diff HEAD --check`. |
| Formal publication, packaging or remote precheck | Not run. |
| Real-device, visual parity, real-account auth/upload, iOS/HarmonyOS/mini-program acceptance | Not verified. |

Vitest uses Vue/jsdom and does not apply uni-app condition compilation. HBuilderX checks only compile the maintained entry graph; helper tests use mocks and fixture data. Browser autofill/keyboard/accessibility behavior, FileSystemManager and real backend sessions still need browser/device acceptance. Prepare continues to print the documented native-icon limitation, and the local Node runner reports proxy/Baseline-data notices; these are not native compiler errors.

All edits remain local for user review; no commit, push, publication or formal packaging was performed. Keep diagnostic logs local because they may include host/account information.
