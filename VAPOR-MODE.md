# unibest — direct uni-app x Vapor branch

`feat/vapor-mode` adapts the existing project directly. Open the repository root in HBuilderX: application sources, `App.uvue` and `main.ts` live there. There is one application source tree; preparation does not copy source files or create a separate application.

## Requirements

- HBuilderX **5.34**, including its bundled `uniapp-cli-vite` compiler, is the toolchain selected for this branch.
- Node.js 20+ and pnpm 9+; the package manager declaration is `pnpm@10.10.0`.
- For a non-default HBuilderX installation, set `HBUILDERX_PLUGIN_PACKAGE` to its `uniapp-cli-vite/package.json` and/or `HBUILDERX_CLI` to the matching CLI executable. Both must belong to the same installation.
- This adaptation reuses the existing dependencies. Compiler packages left in the package manifest are not evidence that the legacy compiler builds this branch.

## Prepare, open and check

Run these commands from the repository root:

```sh
pnpm vapor:prepare
pnpm vapor:open

# Compile checks; these do not publish or certify runtime behavior.
pnpm vapor:check:web
pnpm vapor:check:android
```

`vapor:prepare` reads root sources and configuration. It only writes root `pages.json`, `manifest.json`, the `.vapor` marker and `style/vapor-native.css`. It never copies or rewrites application sources. After changing page metadata, manifest settings or native styles, prepare again. The open/check/development/publication wrappers prepare before invoking HBuilderX.

| Command | Behavior in this branch |
| --- | --- |
| `pnpm dev`, `pnpm dev:h5` | Launch the root project's Web target through HBuilderX. Use the address printed by HBuilderX. |
| `pnpm dev:app`, `pnpm dev:app-android`, `pnpm vapor:open` | Open the root project in HBuilderX; select the device/run action there. Opening does not itself compile or install an app. |
| `pnpm vapor:check:web`, `pnpm vapor:check:android` | Invoke HBuilderX compile-only checks against the root project. |
| `pnpm build`, `pnpm build:h5`, `pnpm vapor:build:web` | Invoke formal Web publication. These are not the former legacy `dist/build/h5` build commands. |
| `pnpm build:app`, `pnpm build:app-android` | Invoke formal Android packaging; this can submit a packaging job. |
| `pnpm vapor:precheck:android` | Contact the packaging service for a precheck; this is not a purely offline compilation. |

Publication and packaging require an AppID owned by or shared with the signed-in HBuilderX account. The default comes from `manifest.config.ts` and `env/`; `VAPOR_UNI_APPID` can override it. Run release/packaging commands only when explicitly requested. No release or packaging success is claimed by the compile checks.

The wrapper checks structured JSON failures and error text in addition to the process exit code. HBuilderX can report failure while returning zero. Output streams are decoded incrementally to preserve Chinese status text across UTF-8 chunk boundaries. Compile checks require an explicit success message; a Vite server-start or stop notice alone is insufficient.

## Sources and compatibility boundaries

- Root `.uvue` files are the maintained page/component sources. Page-local `definePage(...)` metadata, `pages.config.ts` and `tabbar/config.ts` supply routing configuration. Tests stay with the maintained source tree. See [the source contract](./vapor-template-contract.md).
- `manifest.config.ts` directly declares `uni-app-x` Vapor, bytecode rendering, TypeScript scripts and style isolation v2. Web routing belongs in `web.router`; do not add a competing legacy `h5.router` block. Environment paths are resolved from the project root, independent of HBuilderX's working directory.
- The Vite entry resolves the uni-app compiler from HBuilderX. It retains page-metadata and API/hook auto-import support, but does not enable `@uni-ku/root`, automatic layout wrapping or component auto-registration. Import and render components explicitly, including the custom tabbar.
- Package presence does not establish Vapor compatibility. Classic `z-paging` and other legacy UI integrations require independent adaptation and testing.
- Wrapped HTTP and the utility uploader explicitly prepare request options for Vapor. The independent `hooks/useUpload.ts` also prepares the URL/header/timeout before passing upload callbacks to `uni.uploadFile`; runtime upload behavior still needs device validation. Existing Alova examples and HTTP 401/double-token behavior are not certified by this migration.
- Web uses root `uno.config.ts`. Native CSS extracts static and literal dynamic classes, applies the safelist, removes browser `:root` selectors and converts `rem` to `px`. Computed class names and arbitrary browser CSS require review; native `text-indent` may warn.
- Web/Android compile success does not establish visual parity, authentication behavior or device acceptance. iOS, HarmonyOS, mini-programs and real-device behavior remain unverified.

## Current root-project validation

Results below are from checks run **after** the direct migration on 2026-12-01. Previous validation of the removed generated-subproject approach, including its test counts and legacy H5 build, is historical evidence only and does not verify this root project.

| Check | Current result |
| --- | --- |
| `pnpm vapor:prepare` and root-source/configuration assertions | Passed on 2026-12-01 — current repository root, three pages. |
| HBuilderX 5.34 `pnpm vapor:check:web` | Passed on 2026-12-01 — current repository root, three pages. |
| HBuilderX 5.34 `pnpm vapor:check:android` | Passed — current repository root, Vapor bytecode, three pages; one native `text-indent` warning remains. |
| `pnpm test:run` / `pnpm test:toolchain` | Passed — 8 application suites / 62 tests and 2 toolchain suites / 20 tests. |
| `pnpm type-check` | Passed — includes maintained TypeScript and `.uvue` sources. |
| ESLint and `git diff --check` | Application sources and changed configuration/scripts passed targeted ESLint; whitespace check passed. Whole-repository lint still fails in existing CLI/chart feature sources (`packages/cli/features/ucharts`, CLI configuration and `scripts/bump-version.js`); these are outside the application migration. |
| Formal Web publication / Android packaging | Not run as part of migration verification; requires an explicit release request and AppID access. |
| Real-device / iOS / HarmonyOS / mini-program acceptance | Not verified. |

Keep diagnostic logs local; they can contain account details. All migration edits stay local for user review. Do not commit, push or publish automatically.
