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

async function createStaticTree() {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'unibest-vapor-test-'))
  temporaryDirs.push(directory)
  const tabbar = path.join(directory, 'static', 'tabbar')
  await fs.mkdir(tabbar, { recursive: true })
  await Promise.all(['home.png', 'home-active.png'].map(file => fs.writeFile(path.join(tabbar, file), 'fixture')))
  return path.join(directory, 'static')
}
