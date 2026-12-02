/* eslint test/no-import-node-test: off */
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import postcss from 'postcss'
import { fileURLToPath } from 'node:url'
import { after, describe, it } from 'node:test'
import { createGenerator } from 'unocss'
import { loadConfigFromFile } from 'vite'
import { extractVueClasses, projectManifest, projectPageComponent, projectPagesJson, stripNativeRootSelectors } from './vapor-project-helpers.mjs'
import { prepareVaporProject, resolveVaporCacheDir } from './prepare-vapor-project.mjs'

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const temporaryDirs = []
after(async () => {
  await Promise.all(temporaryDirs.map(directory => fs.rm(directory, { recursive: true, force: true })))
})

describe('Vapor project generation helpers', () => {
  it('removes unsupported :root selector branches while retaining page selectors', () => {
    const styles = postcss.parse(':root, page { --theme-color: red; } :root { color: red; } .card { color: blue; }')
    stripNativeRootSelectors(styles)

    assert.deepEqual(styles.nodes.map(rule => rule.selector), ['page', '.card'])
    assert.equal(styles.toString().includes(':root'), false)
  })

  it('projects static definePage metadata and removes only the macro call', () => {
    const source = `<script setup lang="ts">
const sharedStyle = { navigationBarTitleText: 'About', navigationStyle: 'default' } as const
definePage({ type: 'page', style: sharedStyle, layout: false })
const message = "definePage({ dynamic: true })"
</script>
<template><view /></template>`

    const result = projectPageComponent(source, 'about.vue')
    assert.deepEqual(result.pageMeta, {
      type: 'page',
      style: { navigationBarTitleText: 'About', navigationStyle: 'default' },
      layout: false,
    })
    assert.equal(result.source.includes(`definePage({ type: 'page'`), false)
    assert.equal(result.source.includes(`const message = "definePage({ dynamic: true })"`), true)
  })

  it('clearly rejects dynamic definePage metadata rather than dropping it', () => {
    const source = `<script setup lang="ts">
const title = getTitle()
definePage({ style: { navigationBarTitleText: title } })
</script>
<template><view /></template>`

    assert.throws(
      () => projectPageComponent(source, 'dynamic-page.vue'),
      /Cannot project definePage\(\) metadata in dynamic-page\.vue:.*unsupported dynamic expression "getTitle\(\)"/u,
    )
  })

  it('preserves root pages configuration and all three tabbar policies', async () => {
    const staticRoot = await createStaticTree()
    const pages = [{ path: 'pages/index/index', type: 'home' }, { path: 'pages/about/about' }]
    const rootConfig = {
      globalStyle: { navigationBarTitleText: 'source title', backgroundColor: '#fff' },
      easycom: { autoscan: true },
    }

    const noTabbar = await projectPagesJson({ sourceConfig: rootConfig, pages, tabBar: {}, staticRoot })
    assert.deepEqual(noTabbar.tabBar, {})
    assert.deepEqual(noTabbar.globalStyle, rootConfig.globalStyle)
    assert.deepEqual(noTabbar.easycom, rootConfig.easycom)

    const nativeTabbar = { custom: false, list: [{ pagePath: 'pages/index/index', iconPath: 'static/tabbar/home.png', selectedIconPath: 'static/tabbar/home-active.png' }] }
    assert.deepEqual((await projectPagesJson({ sourceConfig: rootConfig, pages, tabBar: nativeTabbar, staticRoot })).tabBar, nativeTabbar)

    const customTabbar = { custom: true, list: [{ pagePath: 'pages/index/index', text: 'Home' }] }
    const projectedCustom = await projectPagesJson({
      sourceConfig: rootConfig,
      pages,
      tabBar: customTabbar,
      customTabbarList: [{ pagePath: 'pages/index/index', iconType: 'image', icon: '/static/tabbar/home.png', iconActive: '/static/tabbar/home-active.png' }],
      staticRoot,
    })
    assert.deepEqual(projectedCustom.tabBar, customTabbar)
    assert.deepEqual(projectedCustom.subPackages, [])
  })

  it('rejects tabbar routes and images that do not exist in the generated project', async () => {
    const staticRoot = await createStaticTree()
    const pages = [{ path: 'pages/index/index' }]
    await assert.rejects(
      projectPagesJson({
        sourceConfig: {},
        pages,
        tabBar: { list: [{ pagePath: 'pages/missing/index' }] },
        staticRoot,
      }),
      /references missing page path "pages\/missing\/index"/u,
    )
    await assert.rejects(
      projectPagesJson({
        sourceConfig: {},
        pages,
        tabBar: { list: [{ pagePath: 'pages/index/index', iconPath: 'static/tabbar/missing.png' }] },
        staticRoot,
      }),
      /does not exist in static: static\/tabbar\/missing\.png/u,
    )
  })

  it('projects source manifest fields and warns for unsupported legacy app-plus fields', () => {
    const warnings = []
    const sourceManifest = {
      'name': 'Source app',
      'appid': '__UNI__SOURCE',
      'description': 'kept',
      'versionName': '2.0.0',
      'versionCode': '7',
      'h5': { router: { mode: 'hash', base: '/demo/' } },
      'mp-weixin': { appid: 'wx-source' },
      'app-plus': {
        nvueStyleCompiler: 'uni-app',
        distribute: {
          android: {
            minSdkVersion: 23,
            targetSdkVersion: 35,
            permissions: ['<uses-permission android:name="android.permission.CAMERA"/>'],
            unsupportedAndroidField: true,
          },
          icons: {
            android: { hdpi: 'static/icon.png' },
            ios: { appstore: 'static/icon-ios.png', iphone: { app: 'unsupported.png' } },
          },
          modules: { 'uni-location': {} },
          splashscreen: { alwaysShowBeforeRender: true },
        },
      },
    }

    const projected = projectManifest(sourceManifest, {
      vaporUniAppid: '__UNI__VAPOR',
      warn: message => warnings.push(message),
    })

    assert.equal(sourceManifest['app-plus'].distribute.android.minSdkVersion, 23)
    assert.equal(projected.appid, '__UNI__VAPOR')
    assert.equal(projected.versionCode, 7)
    assert.equal(projected.description, 'kept')
    assert.deepEqual(projected.h5, sourceManifest.h5)
    assert.deepEqual(projected['mp-weixin'], sourceManifest['mp-weixin'])
    assert.equal(projected['app-plus'], undefined)
    assert.deepEqual(projected['app-android'], {
      distribute: {
        minSdkVersion: 23,
        targetSdkVersion: 35,
        permissions: ['<uses-permission android:name="android.permission.CAMERA"/>'],
      },
    })
    assert.deepEqual(projected.app.distribute.modules, { 'uni-location': {} })
    assert.deepEqual(projected.app.distribute.icons, {
      android: { hdpi: 'static/icon.png' },
      ios: { appstore: 'static/icon-ios.png' },
    })
    assert.equal(projected['uni-app-x'].vapor, true)
    assert.ok(warnings.some(message => message.includes('unsupportedAndroidField')))
    assert.ok(warnings.some(message => message.includes('app-plus.nvueStyleCompiler')))
    assert.ok(warnings.some(message => message.includes('app-plus.distribute.splashscreen')))
    assert.ok(warnings.some(message => message.includes('app-plus.distribute.icons.ios.iphone')))
  })

  it('preserves explicit uni-app x Android settings over legacy distribution fields', () => {
    const sourceManifest = {
      'app-android': {
        defaultAppTheme: 'dark',
        distribute: { minSdkVersion: 26, syncDebug: true },
      },
      'app-plus': {
        distribute: { android: { minSdkVersion: 23, targetSdkVersion: 35, abiFilters: ['arm64-v8a'] } },
      },
    }
    const projected = projectManifest(sourceManifest)

    assert.deepEqual(projected['app-android'], {
      defaultAppTheme: 'dark',
      distribute: {
        minSdkVersion: 26,
        targetSdkVersion: 35,
        abiFilters: ['arm64-v8a'],
        syncDebug: true,
      },
    })
    assert.deepEqual(sourceManifest['app-android'].distribute, { minSdkVersion: 26, syncDebug: true })
  })

  it('keeps Web router settings when the manifest has a Web title override', () => {
    const projected = projectManifest({ h5: { router: { mode: 'history', base: '/demo/' } }, web: { title: 'Vapor' } })
    assert.deepEqual(projected.web, { title: 'Vapor', router: { mode: 'history', base: '/demo/' } })
    const explicit = projectManifest({ h5: { router: { mode: 'hash' } }, web: { router: { mode: 'history' } } })
    assert.equal(explicit.web.router.mode, 'history')
  })

  it('preserves configured subpackages during root configuration preparation', async () => {
    const subPackages = [{ root: 'pages-extra', pages: [{ path: 'detail/index' }] }]
    const projected = await projectPagesJson({ sourceConfig: { subPackages }, pages: [], staticRoot: await createStaticTree() })
    assert.deepEqual(projected.subPackages, subPackages)
  })

  it('extracts dynamic literal class names and generates their UnoCSS rules', async () => {
    const source = `<script setup lang="ts">const active = true</script>
<template>
  <image class="block" :class="isBulge ? 'h-80px w-80px' : 'h-24px w-24px'" />
  <view :class="{ 'text-12px': active, selected: !active }" />
  <view :class="['flex', active ? 'items-center' : 'justify-center']" />
</template>`
    const classes = extractVueClasses(source, 'TabbarItem.uvue')
    const realTabbarItem = await fs.readFile(path.join(repoRoot, 'tabbar/TabbarItem.uvue'), 'utf8')
    const realTabbarClasses = extractVueClasses(realTabbarItem, 'TabbarItem.vue')

    assert.deepEqual(classes.staticClasses, ['block'])
    assert.deepEqual(classes.dynamicClasses, [
      'h-80px',
      'w-80px',
      'h-24px',
      'w-24px',
      'text-12px',
      'selected',
      'flex',
      'items-center',
      'justify-center',
    ])
    assert.ok(realTabbarClasses.dynamicClasses.includes('h-24px'))
    assert.ok(realTabbarClasses.dynamicClasses.includes('w-24px'))

    const dynamicClasses = [...new Set([...classes.dynamicClasses, ...realTabbarClasses.dynamicClasses])]
    const loaded = await loadConfigFromFile({ command: 'build', mode: 'production' }, path.join(repoRoot, 'uno.config.ts'))
    assert.ok(loaded)
    const uno = await createGenerator({
      ...loaded.config,
      presets: loaded.config.presets.filter(preset => preset.name !== '@unocss/preset-icons'),
      safelist: [...(loaded.config.safelist || []), ...dynamicClasses],
      preflights: [],
    })
    const generated = await uno.generate(dynamicClasses.join('\n'), { preflights: false })
    assert.match(generated.css, /\.h-24px\s*\{/u)
    assert.match(generated.css, /\.w-24px\s*\{/u)
    assert.match(generated.css, /\.h-80px\s*\{/u)
    assert.match(generated.css, /\.w-80px\s*\{/u)
  })
})

describe('Vapor prepare fixture integration', () => {
  it('generates only root artifacts and wires pages, subpackages, App classes and tabbar images', async () => {
    const root = await createPrepareFixture()
    const before = await listFiles(root)
    const warnings = []
    const result = await prepareVaporProject(root, { mode: 'production', warn: message => warnings.push(message) })
    const after = await listFiles(root)
    const created = after.filter(file => !before.includes(file)).sort()

    assert.deepEqual(created, ['.vapor', 'manifest.json', 'pages.json', 'style/vapor-native.css'])
    await assert.rejects(fs.access(path.join(root, '.vapor-project')), { code: 'ENOENT' })
    await assert.rejects(fs.access(path.join(root, 'src')), { code: 'ENOENT' })

    const pagesJson = JSON.parse(await fs.readFile(path.join(root, 'pages.json'), 'utf8'))
    assert.deepEqual(pagesJson.pages.map(page => page.path), ['pages/index/index'])
    assert.equal(pagesJson.subPackages.length, 1)
    assert.equal(pagesJson.subPackages[0].marker, 'keep')
    assert.deepEqual(Object.keys(pagesJson.subPackages[0]), ['root', 'pages', 'marker'])
    assert.deepEqual(pagesJson.subPackages[0].pages.map(page => page.path), ['detail/index'])
    assert.deepEqual(Object.keys(pagesJson.subPackages[0].pages[0]), ['path', 'style'])
    assert.equal(pagesJson.subPackages[0].pages[0].style.navigationBarTitleText, 'Source detail')
    assert.equal(pagesJson.subPackages[0].pages[0].style.navigationBarBackgroundColor, '#123456')
    assert.deepEqual(pagesJson.subPackages[0].pages[0].style['mp-alipay'], {
      defaultTitle: 'Source detail',
      titleBarColor: '#ffffff',
    })

    const manifest = JSON.parse(await fs.readFile(path.join(root, 'manifest.json'), 'utf8'))
    assert.equal(manifest['uni-app-x'].vapor, true)
    assert.equal(await fs.readFile(path.join(root, '.vapor'), 'utf8'), '')
    assert.match(result.nativeCss, /\.app-native\s*\{/u)
    assert.match(result.nativeCss, /\.page-native\s*\{/u)
    assert.match(result.nativeCss, /\.card\s*\{/u)
    assert.match(result.nativeCss, /\.card\s*\{[^}]*margin-top:16px/u)
    assert.doesNotMatch(result.nativeCss, /\.i-carbon-home\s*\{/u)
    assert.ok(result.iconClasses.includes('i-carbon-home'))
    assert.ok(warnings.some(message => message.includes('Native CSS omits icon utilities') && message.includes('i-carbon-home')))
  })

  it('excludes components and sections using paths relative to the pages root', async () => {
    const root = await createPrepareFixture({ parentSegment: 'components' })
    const result = await prepareVaporProject(root, { mode: 'production', warn: () => {} })
    assert.deepEqual(result.pagesJson.pages.map(page => page.path), ['pages/index/index'])
  })

  it('rejects missing custom tabbar images through the Vapor conditional-comment fallback wiring', async () => {
    const root = await createPrepareFixture()
    await fs.rm(path.join(root, 'static', 'tabbar', 'home.png'))
    await assert.rejects(
      prepareVaporProject(root, { mode: 'production', warn: () => {} }),
      /customTabbarList\.icon does not exist in static/u,
    )
    await assert.rejects(fs.access(path.join(root, 'pages.json')), { code: 'ENOENT' })
  })

  it('rejects missing and duplicate subpackage pages and roots', async () => {
    const missingPage = await createPrepareFixture({
      subPackages: [{ root: 'pages-extra', pages: [{ path: 'missing/index' }] }],
    })
    await assert.rejects(
      prepareVaporProject(missingPage, { mode: 'production', warn: () => {} }),
      /Subpackage "pages-extra" references missing page source "missing\/index"/u,
    )

    const duplicateRoot = await createPrepareFixture({
      subPackages: [
        { root: 'pages-extra', pages: [{ path: 'detail/index' }] },
        { root: 'pages-extra', pages: [{ path: 'detail/index' }] },
      ],
    })
    await assert.rejects(
      prepareVaporProject(duplicateRoot, { mode: 'production', warn: () => {} }),
      /Duplicate subpackage root "pages-extra"/u,
    )

    const duplicatePage = await createPrepareFixture({
      subPackages: [{ root: 'pages-extra', pages: [{ path: 'detail/index' }, { path: 'detail/index' }] }],
    })
    await assert.rejects(
      prepareVaporProject(duplicatePage, { mode: 'production', warn: () => {} }),
      /Duplicate page path "detail\/index" in subpackage "pages-extra"/u,
    )

    const missingDirectory = await createPrepareFixture({
      subPackages: [{ root: 'pages-missing', pages: [{ path: 'detail/index' }] }],
    })
    await assert.rejects(
      prepareVaporProject(missingDirectory, { mode: 'production', warn: () => {} }),
      /Page directory does not exist/u,
    )
  })

  it('rejects variant @apply instead of flattening it into unconditional native CSS', async () => {
    const root = await createPrepareFixture()
    await fs.writeFile(path.join(root, 'style', 'index.scss'), '.card { @apply hover:mt-4; }\n')
    await assert.rejects(
      prepareVaporProject(root, { mode: 'production', warn: () => {} }),
      /Variant @apply "hover:mt-4".*cannot be flattened for native CSS/u,
    )
    await assert.rejects(fs.access(path.join(root, 'pages.json')), { code: 'ENOENT' })
  })

  it('rejects partially unknown @apply instead of silently dropping the token', async () => {
    const root = await createPrepareFixture()
    await fs.writeFile(path.join(root, 'style', 'index.scss'), '.card { @apply mt-4 definitely-unknown-token; }\n')
    await assert.rejects(
      prepareVaporProject(root, { mode: 'production', warn: () => {} }),
      /@apply contains unknown or unsupported token "definitely-unknown-token"/u,
    )
    await assert.rejects(fs.access(path.join(root, 'pages.json')), { code: 'ENOENT' })
  })

  it('rejects variant-group @apply with an explicit diagnostic', async () => {
    const root = await createPrepareFixture()
    await fs.writeFile(path.join(root, 'style', 'index.scss'), '.card { @apply sm:(mt-4 ml-4); }\n')
    await assert.rejects(
      prepareVaporProject(root, { mode: 'production', warn: () => {} }),
      /Variant group @apply "sm:\(mt-4 ml-4\)".*expand it into individual utilities/u,
    )
  })

  it('keeps important utility tokens intact in @apply', async () => {
    const root = await createPrepareFixture()
    await fs.writeFile(path.join(root, 'style', 'index.scss'), '.card { @apply mt-4!; }\n')
    const result = await prepareVaporProject(root, { mode: 'production', warn: () => {} })
    assert.match(result.nativeCss, /\.card\s*\{[^}]*margin-top:16px\s*!important/u)
  })

  it('guards temporary cache paths before deletion', () => {
    const allowed = path.join(os.tmpdir(), 'unibest-vapor-cache-test')
    assert.equal(resolveVaporCacheDir(allowed), path.resolve(allowed))
    assert.throws(() => resolveVaporCacheDir(path.join(os.tmpdir(), 'other-cache')), /Refusing to remove unexpected Vapor cache directory/u)
    assert.throws(() => resolveVaporCacheDir(path.join(os.tmpdir(), 'nested', 'unibest-vapor-cache-test')), /Refusing to remove unexpected Vapor cache directory/u)
  })
})

async function createPrepareFixture(options = {}) {
  const parent = await fs.mkdtemp(path.join(os.tmpdir(), 'unibest-vapor-prepare-'))
  temporaryDirs.push(parent)
  const root = options.parentSegment
    ? path.join(parent, options.parentSegment, 'fixture')
    : path.join(parent, 'fixture')
  const files = {
    'package.json': JSON.stringify({ type: 'module' }),
    'App.uvue': `<script setup lang="ts"></script>\n<template><view class="app-native"><slot /></view></template>\n`,
    'pages/index/index.uvue': `<script setup lang="ts">definePage({ type: 'home', style: { navigationBarTitleText: 'Home' } })</script>\n<template><view class="page-native" /></template>\n`,
    'pages/components/ignored.uvue': `<script setup lang="ts"></script>\n<template><view /></template>\n`,
    'pages/sections/ignored.uvue': `<script setup lang="ts"></script>\n<template><view /></template>\n`,
    'pages-extra/detail/index.uvue': `<script setup lang="ts">definePage({ style: { navigationBarTitleText: 'Source detail', 'mp-alipay': { defaultTitle: 'Source detail' } } })</script>\n<template><view /></template>\n`,
    'pages-extra/components/ignored.uvue': `<script setup lang="ts"></script>\n<template><view /></template>\n`,
    'pages.config.ts': `export default ${JSON.stringify({
      globalStyle: { navigationBarTitleText: 'Fixture' },
      easycom: { autoscan: false },
      subPackages: options.subPackages ?? [{
        root: 'pages-extra',
        pages: [{ path: 'detail/index', style: { 'navigationBarTitleText': 'Configured detail', 'navigationBarBackgroundColor': '#123456', 'mp-alipay': { defaultTitle: 'Configured detail', titleBarColor: '#ffffff' } } }],
        marker: 'keep',
      }],
      tabBar: { custom: true, list: [{ pagePath: 'pages/index/index', text: 'Home' }] },
    }, null, 2)}\n`,
    'manifest.config.ts': `export default ${JSON.stringify({ name: 'Fixture', appid: '__UNI__FIXTURE', web: { router: { mode: 'hash', base: '/' } } }, null, 2)}\n`,
    'uno.config.ts': `import { presetUno } from ${JSON.stringify(import.meta.resolve('unocss'))}\nexport default ${JSON.stringify({
      presets: ['presetUno()'],
      safelist: ['i-carbon-home'],
      rules: [
        ['app-native', { display: 'block' }],
        ['page-native', { color: 'red' }],
      ],
    }, null, 2).replace('"presetUno()"', 'presetUno()')}\n`,
    'style/index.scss': '.card { @apply mt-4; color: red; }\n',
    'tabbar/config.ts': `function useVaporTabbarIcon(item, icon, iconActive) {
  // #ifdef VUE3-VAPOR
  return { ...item, iconType: 'image', icon, iconActive }
  // #endif
  // #ifndef VUE3-VAPOR
  return item
  // #endif
}
export const customTabbarEnable = true
export const customTabbarList = [useVaporTabbarIcon(${JSON.stringify({ pagePath: 'pages/index/index', iconType: 'unocss', icon: 'i-carbon-home' })}, '/static/tabbar/home.png', '/static/tabbar/home-active.png')]
`,
    'static/tabbar/home.png': 'fixture',
    'static/tabbar/home-active.png': 'fixture',
  }
  await Promise.all(Object.entries(files).map(async ([file, content]) => {
    const destination = path.join(root, file)
    await fs.mkdir(path.dirname(destination), { recursive: true })
    await fs.writeFile(destination, content)
  }))
  return root
}

async function listFiles(root) {
  const files = []
  async function walk(directory) {
    const entries = await fs.readdir(directory, { withFileTypes: true })
    for (const entry of entries) {
      const file = path.join(directory, entry.name)
      if (entry.isDirectory())
        await walk(file)
      else
        files.push(path.relative(root, file).replaceAll(path.sep, '/'))
    }
  }
  await walk(root)
  return files.sort()
}

async function createStaticTree() {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'unibest-vapor-test-'))
  temporaryDirs.push(directory)
  const tabbar = path.join(directory, 'static', 'tabbar')
  await fs.mkdir(tabbar, { recursive: true })
  await Promise.all(['home.png', 'home-active.png'].map(file => fs.writeFile(path.join(tabbar, file), 'fixture')))
  return path.join(directory, 'static')
}
