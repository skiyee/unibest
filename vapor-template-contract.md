# Source code conversion contract

This document records the intentionally narrow projection from tracked unibest sources into `.vapor-project/`. Run `pnpm vapor:prepare` after source changes, or use a `vapor:open`/check/build/precheck command, which prepares the project first. Never edit generated output directly.

## Sources and generated configuration

- `.vue` pages/components become `.uvue`; TypeScript utilities/stores remain `.ts` for the checked HBuilderX 5.34 toolchain. Business API modules, hooks, stores, utilities and static assets are copied from source.
- `pages.config.ts`, `src/tabbar/config.ts` and page-local `definePage(...)` are the metadata sources. The generator reads static `definePage` metadata through the SFC/TypeScript AST, projects it into root `pages.json`, then removes the macro from generated page scripts. Unsupported dynamic metadata fails preparation instead of being silently dropped.
- The current scope is the three pages under `src/pages/`. The generated `subPackages` is `[]`; legacy subpackages are not copied/migrated. Tabbar routes and local icon paths are validated against projected pages/assets.
- `manifest.config.ts` supplies the source manifest and its environment-derived AppID; `VAPOR_UNI_APPID` overrides the generated AppID. The generator enables `uni-app-x.vapor`, bytecode rendering, TypeScript scripts and style isolation v2.
- Manifest conversion is a limited experimental projection, not full release parity: selected legacy `app-plus` fields are mapped explicitly (including selected Android settings/permissions and icon entries); unsupported fields produce warnings. Android SDK, ABI and permission fields are placed in `app-android.distribute`; existing explicit uni-app x Android settings take precedence over legacy fields. Existing platform publication settings, permissions and icons do not automatically migrate completely. Verify the generated configuration against each platform's release requirements; native publication/packaging has not passed validation.
- `.unibest-vapor-generated` marks the disposable output that preparation may recreate. Preparation can leave an incomplete directory on failure; correct the source/toolchain and regenerate rather than repairing output by hand.

## Runtime and style boundaries

- Wrapped HTTP calls explicitly use the request-options helper on Vapor; the utility uploader does likewise. Do not assume a global `uni.addInterceptor('request')` covers native Vapor Android/iOS.
- `src/hooks/useUpload.ts` is a separate hook that still calls `uni.uploadFile` directly without the Vapor request helper. The current three pages do not use it. Callers that bypass the wrappers require their own verified adapter.
- Existing Alova token-example and HTTP 401/double-token issues are outside this conversion's scope; copying those modules does not certify their authentication flows.
- Route data uses uni-app x `UniPage.route/options` instead of legacy `$page.fullPath`. Native text is wrapped in `<text>` and page layouts use explicit flex layout.
- The generated project reuses source `uno.config.ts`; icon collections are explicitly resolved. Native CSS extracts static classes and literal class names/object keys from dynamic bindings, applies the source safelist, removes browser `:root` selectors and converts `rem` to `px`. Computed class construction and arbitrary browser CSS still need independent review. Native `text-indent` may warn, and a successful compile does not prove visual parity.

## Verification boundary

On **2026-12-01**, HBuilderX 5.34 `pnpm vapor:check:web` and `pnpm vapor:check:android` reported Vapor mode and successful compilation; Android reported bytecode rendering with three pages. Formal Web publication and Android packaging precheck were blocked by template AppID membership permissions. The wrapper treats structured JSON/text failures as errors even when the underlying CLI exits 0, incrementally decodes each output stream to preserve UTF-8 status messages across chunk boundaries, and requires a compile-success message for checks.

Android precheck contacts the packaging service; it is not purely offline. The recorded run submitted no actual packaging job/application upload. No real-device, iOS, HarmonyOS or mini-program runtime success is claimed. See [Vapor Mode validation record](./VAPOR-MODE.md#validation-record--2026-12-01) for the final test counts and passing type-check/legacy H5 results.
