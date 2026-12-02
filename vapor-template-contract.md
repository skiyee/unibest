# Direct Vapor source contract

This branch adapts the existing repository to uni-app x Vapor in place. The repository root is the HBuilderX project. There is no generated `.vapor-project` application and no copied sibling source tree.

## Sources and generated root files

- The maintained application tree is the root source tree after migration: pages/components are `.uvue`, while TypeScript utilities, stores, tests and configuration remain alongside them. `App.uvue` and `main.ts` are root entry points.
- `pages.config.ts`, page-local `definePage(...)` metadata and the explicit tabbar configuration are the routing sources. `pnpm vapor:prepare` writes root `pages.json`; do not hand-edit that generated file.
- `manifest.config.ts` is the manifest source. Preparation writes root `manifest.json` and the `.vapor` marker. It also writes `style/vapor-native.css` from the root styles and UnoCSS tokens.
- `scripts/prepare-vapor-project.mjs` only generates those root configuration/style artifacts. It must never copy application sources, create `.vapor-project`, or be described as a subproject generator.
- `web.router` is the Web router configuration. Do not reintroduce a separate legacy `h5.router` block: an existing `web` object takes precedence over `h5`.
- Environment paths are resolved from the repository root. They must not depend on the current HBuilderX working directory.

## Vite and component boundaries

- CLI and Vite validate the same standard macOS HBuilderX.app installation and bundled compiler version 5.34.x before loading the compiler. No new dependency was added for this migration.
- Auto-import covers Vue/uni-app APIs and configured hooks. `@uni-ku/root`, automatic layout wrapping and component auto-registration are not enabled by this Vite configuration. Components, layouts and the explicit tabbar must be imported/rendered directly.
- Existing tests and `definePage` metadata remain with the source tree; they are not copied into a disposable project.

## Runtime and style boundaries

- HTTP wrappers and the utility uploader explicitly prepare request options for Vapor. `hooks/useUpload.ts` now prepares URL/header/timeout independently of the upload callbacks; other direct callers must do the same.
- Route data uses uni-app x `UniPage.route/options`, not legacy `$page.fullPath`. Native text must use supported text elements and layouts must use explicit flex behavior.
- Native CSS scans root App, components/pages, layouts, tabbar and configured subpackages. It applies static/literal classes and the safelist, removes `:root` and converts `rem` to `px`. Icon utilities are omitted with an explicit warning and need native fallbacks. Unknown/variant `@apply` tokens are rejected; computed classes and arbitrary browser CSS require target review.
- The root `uno.config.ts` is the style source. Do not hand-edit `style/vapor-native.css` as a lasting fix; change the source style/configuration and rerun `pnpm vapor:prepare`.
- The absence of `@uni-ku/root` and automatic component/layout plugins means legacy components such as `z-paging` require explicit, independently verified Vapor compatibility.

## Verification boundary

On 2026-12-02 the repaired root project passed four-page Web/Android Vapor compilation, 140 application tests, 38 toolchain tests, type-check, targeted ESLint and whitespace checks. The final Android compile has no native CSS/unsupported-property warnings. Prepare explicitly reports that icon utilities require native fallbacks. Whole-repository lint still has 810 errors and 63 warnings in legacy sources; see [the actual validation table](VAPOR-MODE.md). Historical subproject checks are not root-project evidence.

Login, refresh, logout and request 401s use non-persisted session versions so late responses cannot overwrite or clear a newer session. Data is checked before hydration and before persistence writes. The new login page uses the existing backend contract; no real account, backend deployment or true authentication/upload acceptance is claimed.

`pnpm vapor:check:web` and `pnpm vapor:check:android` are compile checks only. They do not prove Web publication, Android packaging, authentication, visual parity or real-device behavior. iOS, HarmonyOS and mini-program support remain unverified until independently built and tested. New native CSS warnings must be recorded without treating them as silent success.

Formal Web publication and Android packaging are separate operations requiring an AppID owned by or shared with the signed-in HBuilderX account. Do not run them while merely verifying the migration.
