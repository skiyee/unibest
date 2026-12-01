# unibest Vapor Mode experiment

This branch keeps the existing Vue-based unibest template and generates a separate HBuilderX uni-app x Vapor project at `.vapor-project/` from tracked sources. It is an opt-in experiment covering the current three root pages; it is not a full platform migration.

## Requirements

- macOS with HBuilderX 5.31+; validation below used HBuilderX 5.34.
- Node.js 20+ and pnpm 9+ for source preparation, CSS utilities and local tests.
- HBuilderX's bundled `uniapp-cli-vite` compiler. For a non-default install, set `HBUILDERX_PLUGIN_PACKAGE` to its `package.json` and/or `HBUILDERX_CLI` to the matching CLI executable.

## Commands

```sh
pnpm install --frozen-lockfile --ignore-scripts
pnpm vapor:prepare
pnpm vapor:open

# Compile checks; these do not prove device/runtime behavior.
pnpm vapor:check:web
pnpm vapor:check:android

# Formal Web publication and Android packaging precheck.
pnpm vapor:build:web
pnpm vapor:precheck:android
```

The `vapor:open`, `vapor:check:*`, `vapor:build:web` and `vapor:precheck:android` commands regenerate `.vapor-project/` before opening or invoking HBuilderX. Change tracked sources and rerun the command; never hand-edit generated files. Preparation is not atomic: a failed run can leave an incomplete, disposable directory. Fix the source/toolchain issue and rerun `pnpm vapor:prepare`; the generated marker identifies a directory the script may recreate.

`vapor:check:web` and `vapor:check:android` use HBuilderX compile-only launch commands. `vapor:build:web` invokes its Web publication command. Android precheck contacts the packaging service for validation; it is not a purely offline local check. The recorded precheck did not submit an actual packaging job or upload an application.

Use an AppID owned by or shared with the signed-in HBuilderX account for publication/precheck. The default comes from the source manifest/environment configuration; override it for Vapor commands with `VAPOR_UNI_APPID`. Do not treat a template AppID as production credentials.

The wrapper checks structured JSON failures and error text as well as the process exit code, because HBuilderX can return exit code 0 for a failed publication/precheck. Each output stream is decoded incrementally before retaining its bounded status tail, preserving Chinese status messages split across UTF-8 byte boundaries. Compile checks must also report successful compilation; a Vite server-start or stop notice alone is insufficient.

## Projection and compatibility boundaries

- Existing `pnpm dev:*` and `pnpm build:*` commands remain the legacy uni-app path. The generator uses the selected HBuilderX compiler without adding DCloud compiler packages to the legacy lockfile.
- Root page metadata, global page configuration and tabbar come from `src/pages/**`, `pages.config.ts` and `src/tabbar/config.ts`. Only the current three root pages are covered; generated `subPackages` is empty. See [the conversion contract](./vapor-template-contract.md).
- The generated manifest enables Vapor, bytecode rendering and style isolation v2. It now projects the source `manifest.config.ts` with explicit mappings for selected legacy App fields and warnings for unsupported fields. This remains an experimental, limited projection: platform publication settings, permissions and icons are not guaranteed to migrate completely or behave equivalently. Review warnings and verify each target's release configuration before shipping.
- Classic `z-paging` and `@uni-ku/root` are not enabled in the generated project. Their compatibility requires an x-specific package or an independently verified alternative.
- Wrapped HTTP and the utility uploader explicitly prepare request options for Vapor. The separate `src/hooks/useUpload.ts` still calls `uni.uploadFile` directly without this helper; the current three pages do not use that hook. Existing Alova token-example and HTTP 401/double-token issues are outside this change's scope.
- Web reuses the source UnoCSS configuration, including explicitly resolved icon collections. Native CSS extracts static classes and literal classes in dynamic bindings, removes browser `:root` rules and converts `rem` to `px`. This is not a general native CSS compatibility guarantee; `text-indent` may still produce a native warning. Check styles and third-party UI on each target.
- iOS, HarmonyOS and mini-programs require independent builds and runtime testing. No real-device, iOS, HarmonyOS or mini-program runtime pass is claimed here.

## Validation record — 2026-12-01

| Check | Observed result |
| --- | --- |
| Generator helper tests | 8 passed, including Android distribution field placement and explicit uni-app x override precedence. With the 10 CLI-result/toolchain tests (including UTF-8 chunk boundaries), the two Node test suites total 18 passed. |
| `pnpm test:run` | 8 files / 62 tests passed, including empty-page-stack login navigation, redirect/mode preservation and duplicate-login prevention. |
| ESLint on files changed in this work | Passed. Repository-wide `pnpm lint` was also run and remains blocked by existing third-party examples under `.agents/skills/uniapp-project/examples/`. |
| `pnpm type-check` | Passed after removing two stale references to nonexistent async declaration files from `compilerOptions.types`; `src/**/*.d.ts` remains included for generated declarations. |
| `pnpm build:h5` | Passed with legacy compiler 4.76 after the final source/configuration changes. |
| HBuilderX 5.34 `pnpm vapor:check:web` | Reported `uni-app x 蒸汽模式` and `编译成功`; wrapper exit 0. |
| HBuilderX 5.34 `pnpm vapor:check:android` | Reported Vapor bytecode compilation and `编译成功`; three pages registered, wrapper exit 0. |
| `pnpm vapor:build:web` | Blocked by template AppID membership permission; no successful formal Web release claimed. The wrapper correctly returned 1 despite the underlying CLI returning 0. |
| `pnpm vapor:precheck:android` | Blocked by the same AppID membership permission; no successful packaging precheck claimed. The wrapper correctly returned 1 despite the underlying CLI returning 0. No actual packaging job/application upload was submitted. |

These are compile and precheck observations, not end-to-end runtime acceptance. Earlier legacy baseline: `pnpm build:h5` passed with compiler 4.76 and the then-current test suite passed 51 tests. Local diagnostic logs can contain account information; do not copy them into documentation or commits.
