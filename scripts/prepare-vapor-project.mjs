import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'
import postcss from 'postcss'
import { compile } from 'sass'
import { createGenerator, extractorSplit } from 'unocss'
import { createServer, loadConfigFromFile } from 'vite'
import { extractVueClasses, projectManifest, projectPageComponent, projectPagesJson, stripNativeRootSelectors } from './vapor-project-helpers.mjs'

const scriptPath = fileURLToPath(import.meta.url)
const defaultRoot = path.resolve(path.dirname(scriptPath), '..')

async function loadConfig(root, name, mode) {
  const loaded = await loadConfigFromFile({ command: 'build', mode }, path.join(root, name))
  if (!loaded)
    throw new Error(`Unable to load ${name}`)
  return loaded.config
}

async function filesIn(directory, extension) {
  let entries
  try {
    entries = await fs.readdir(directory, { withFileTypes: true })
  }
  catch (error) {
    if (error.code === 'ENOENT')
      return []
    throw error
  }
  const files = []
  for (const entry of entries) {
    const file = path.join(directory, entry.name)
    if (entry.isDirectory() && !['node_modules', 'unpackage', '.git'].includes(entry.name))
      files.push(...await filesIn(file, extension))
    else if (entry.isFile() && entry.name.endsWith(extension))
      files.push(file)
  }
  return files.toSorted()
}

function assertUniquePages(pages, label) {
  const seen = new Set()
  for (const page of pages) {
    if (seen.has(page.path))
      throw new Error(`Duplicate page path "${page.path}" in ${label}`)
    seen.add(page.path)
  }
}

async function collectPages(root, directory, pathBase = '') {
  const absoluteDirectory = path.resolve(root, directory)
  await fs.access(absoluteDirectory).catch(() => {
    throw new Error(`Page directory does not exist: ${absoluteDirectory}`)
  })
  const files = await filesIn(absoluteDirectory, '.uvue')
  const pages = []
  for (const file of files) {
    const relativeFile = path.relative(absoluteDirectory, file).replaceAll(path.sep, '/')
    if (/(?:^|\/)(?:components|sections)\//u.test(relativeFile))
      continue
    const pagePath = path.relative(path.resolve(root, pathBase), file).replaceAll(path.sep, '/').replace(/\.uvue$/u, '')
    if (!pagePath || pagePath === '..' || pagePath.startsWith('../'))
      throw new Error(`Page source escapes its configured root: ${file}`)
    const { pageMeta } = projectPageComponent(await fs.readFile(file, 'utf8'), file)
    pages.push({ ...pageMeta, path: pagePath })
  }
  assertUniquePages(pages, directory)
  return pages.toSorted((a, b) => Number(b.type === 'home') - Number(a.type === 'home') || a.path.localeCompare(b.path))
}

function normalizeSubpackageRoot(value) {
  if (typeof value !== 'string' || !value.trim())
    throw new Error('A subpackage must have a non-empty project-relative root')
  const normalized = value.replaceAll('\\', '/').replace(/^\/+|\/+$/gu, '')
  const segments = normalized.split('/')
  if (path.isAbsolute(value) || /^[a-z]:\//iu.test(value) || normalized === 'pages' || segments.some(segment => !segment || segment === '.' || segment === '..'))
    throw new Error(`A subpackage must have a project-relative root without traversing the main pages directory: ${JSON.stringify(value)}`)
  return normalized
}

function normalizeConfiguredPagePath(value, label) {
  if (typeof value !== 'string' || !value.trim())
    throw new Error(`${label} must contain non-empty page paths`)
  const normalized = value.replaceAll('\\', '/').replace(/^\/+|\/+$/gu, '')
  const segments = normalized.split('/')
  if (path.posix.isAbsolute(value) || /^[a-z]:\//iu.test(value) || segments.some(segment => !segment || segment === '.' || segment === '..'))
    throw new Error(`${label} contains an invalid page path: ${JSON.stringify(value)}`)
  return normalized
}

function isRecord(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function mergePageMetadata(configuredPage, discoveredPage) {
  const merged = { ...configuredPage, ...discoveredPage }
  if (!isRecord(configuredPage.style) && !isRecord(discoveredPage.style))
    return merged

  const configuredStyle = isRecord(configuredPage.style) ? configuredPage.style : {}
  const discoveredStyle = isRecord(discoveredPage.style) ? discoveredPage.style : {}
  merged.style = { ...configuredStyle, ...discoveredStyle }
  for (const key of Object.keys(merged.style)) {
    if (isRecord(configuredStyle[key]) && isRecord(discoveredStyle[key]))
      merged.style[key] = { ...configuredStyle[key], ...discoveredStyle[key] }
  }
  return merged
}

async function collectSubpackages(root, configuredPackages, mainPages) {
  if (!Array.isArray(configuredPackages))
    throw new Error('pages.config.ts subPackages must be an array')
  const roots = new Set()
  const routes = new Set(mainPages.map(page => page.path))
  const subPackages = []

  for (const entry of configuredPackages) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry))
      throw new Error('Each subpackage must be a configuration object')
    const subpackageRoot = normalizeSubpackageRoot(entry.root)
    if (roots.has(subpackageRoot))
      throw new Error(`Duplicate subpackage root "${subpackageRoot}"`)
    roots.add(subpackageRoot)

    const discovered = await collectPages(root, subpackageRoot, subpackageRoot)
    if (!discovered.length)
      throw new Error(`Subpackage "${subpackageRoot}" does not contain any .uvue pages`)
    const discoveredByPath = new Map(discovered.map(page => [page.path, page]))
    const configuredPages = entry.pages ?? []
    if (!Array.isArray(configuredPages))
      throw new Error(`Subpackage "${subpackageRoot}" pages must be an array`)

    const configuredByPath = new Map()
    for (const configuredPage of configuredPages) {
      if (!configuredPage || typeof configuredPage !== 'object' || Array.isArray(configuredPage))
        throw new Error(`Subpackage "${subpackageRoot}" pages must contain page configuration objects`)
      const pagePath = normalizeConfiguredPagePath(configuredPage.path, `Subpackage "${subpackageRoot}"`)
      if (configuredByPath.has(pagePath))
        throw new Error(`Duplicate page path "${pagePath}" in subpackage "${subpackageRoot}"`)
      if (!discoveredByPath.has(pagePath))
        throw new Error(`Subpackage "${subpackageRoot}" references missing page source "${pagePath}"`)
      configuredByPath.set(pagePath, configuredPage)
    }

    const orderedPages = []
    for (const [pagePath, configuredPage] of configuredByPath)
      orderedPages.push(mergePageMetadata(configuredPage, discoveredByPath.get(pagePath)))
    for (const page of discovered) {
      if (!configuredByPath.has(page.path))
        orderedPages.push(page)
    }

    for (const page of orderedPages) {
      const route = `${subpackageRoot}/${page.path}`
      if (routes.has(route))
        throw new Error(`Duplicate page route "${route}"`)
      routes.add(route)
    }
    subPackages.push({ ...entry, pages: orderedPages })
  }
  return subPackages
}

export function resolveVaporCacheDir(cacheDir) {
  const resolved = path.resolve(cacheDir)
  const tempRoot = path.resolve(os.tmpdir())
  if (path.dirname(resolved) !== tempRoot || !path.basename(resolved).startsWith('unibest-vapor-cache-'))
    throw new Error(`Refusing to remove unexpected Vapor cache directory: ${resolved}`)
  return resolved
}

async function loadTabbarConfig(root) {
  const configPath = path.join(root, 'tabbar', 'config.ts')
  try {
    await fs.access(configPath)
  }
  catch (error) {
    if (error.code === 'ENOENT')
      return { customTabbarList: [], customTabbarEnable: false }
    throw error
  }

  const cacheDir = resolveVaporCacheDir(await fs.mkdtemp(path.join(os.tmpdir(), 'unibest-vapor-cache-')))
  let server
  try {
    server = await createServer({
      appType: 'custom',
      cacheDir,
      configFile: false,
      envFile: false,
      logLevel: 'silent',
      optimizeDeps: { include: [], noDiscovery: true },
      resolve: { alias: { '@': root, '@img': path.join(root, 'static', 'images') } },
      root,
      server: { hmr: false, middlewareMode: true, watch: null },
    })
    const module = await server.ssrLoadModule('/tabbar/config.ts')
    if (module.customTabbarList !== undefined && !Array.isArray(module.customTabbarList))
      throw new Error('tabbar/config.ts customTabbarList must be an array')
    return {
      customTabbarList: module.customTabbarList || [],
      customTabbarEnable: module.customTabbarEnable === true,
    }
  }
  finally {
    await server?.close()
    await fs.rm(cacheDir, { recursive: true, force: true })
  }
}

function isIconClass(token) {
  return token === 'iconfont' || /^i-[a-z0-9]/iu.test(token)
}

function hasVariantOutput(cssRoot) {
  let variant = false
  cssRoot.walkAtRules(() => {
    variant = true
  })
  cssRoot.walkRules((rule) => {
    let escaped = false
    for (const character of rule.selector) {
      if (escaped) {
        escaped = false
        continue
      }
      if (character === '\\') {
        escaped = true
        continue
      }
      if (':[]>+~#,'.includes(character) || /\s/u.test(character)) {
        variant = true
        break
      }
    }
  })
  return variant
}

async function expandNativeApplies(custom, uno, sourcePath) {
  const applies = []
  custom.walkAtRules('apply', rule => applies.push(rule))
  for (const rule of applies) {
    if (rule.params.includes(':('))
      throw new Error(`Variant group @apply ${JSON.stringify(rule.params)} in ${sourcePath} is not supported for native CSS; expand it into individual utilities`)
    const tokens = extractorSplit.extract({ code: rule.params }).filter(Boolean)
    if (!tokens.length)
      throw new Error(`@apply ${JSON.stringify(rule.params)} in ${sourcePath} did not contain any utility tokens`)

    const generatedCss = []
    for (const token of tokens) {
      const generated = await uno.generate(token, { preflights: false, safelist: false })
      if (!generated.css.trim())
        throw new Error(`@apply contains unknown or unsupported token ${JSON.stringify(token)} in ${sourcePath}`)
      generatedCss.push(generated.css)
    }

    const expanded = postcss.parse(generatedCss.join('\n'))
    if (hasVariantOutput(expanded)) {
      throw new Error(`Variant @apply ${JSON.stringify(rule.params)} in ${sourcePath} cannot be flattened for native CSS; use template utilities or explicit variant CSS`)
    }
    const declarations = []
    expanded.walkDecls(declaration => declarations.push(declaration.clone()))
    rule.replaceWith(...declarations)
  }
}

async function generateNativeCss(root, subPackages, config, warn) {
  const componentFiles = (await Promise.all(['pages', 'components', 'tabbar', 'layouts', ...subPackages.map(entry => entry.root)].map(dir => filesIn(path.join(root, dir), '.uvue')))).flat()
  const appFile = path.join(root, 'App.uvue')
  try {
    await fs.access(appFile)
    componentFiles.unshift(appFile)
  }
  catch (error) {
    if (error.code !== 'ENOENT')
      throw error
  }

  const extracted = await Promise.all(componentFiles.map(async file => extractVueClasses(await fs.readFile(file, 'utf8'), file)))
  const dynamicClasses = [...new Set(extracted.flatMap(result => result.dynamicClasses))]
  const safelist = Array.isArray(config.safelist) ? config.safelist : []
  const classes = extracted.flatMap(result => [...result.staticClasses, ...result.dynamicClasses])
  const iconClasses = [...new Set([...safelist, ...classes].filter(isIconClass))]
  if (iconClasses.length) {
    warn(`Native CSS omits icon utilities (${iconClasses.join(', ')}); use explicit native image/iconfont fallbacks. Web UnoCSS safelist remains unchanged.`)
  }

  const uno = await createGenerator({
    ...config,
    presets: (config.presets || []).filter(preset => preset.name !== '@unocss/preset-icons'),
    safelist: [...safelist, ...dynamicClasses],
    preflights: [],
  })
  const tokens = [...new Set(classes.filter(token => !isIconClass(token)))]
  const utilities = await uno.generate(tokens.join('\n'), { preflights: false })
  const stylePath = path.join(root, 'style', 'index.scss')
  const custom = postcss.parse(compile(stylePath, { charset: false }).css)
  await expandNativeApplies(custom, uno, stylePath)
  const native = postcss.parse(`${utilities.css}\n${custom.toString()}`)
  stripNativeRootSelectors(native)
  native.walkDecls((declaration) => {
    declaration.value = declaration.value.replace(/(-?(?:\d+(?:\.\d+)?|\.\d+))rem\b/gu, (_, value) => `${Number(value) * 16}px`)
  })
  return { css: native.toString(), iconClasses }
}

/** Generate only root configuration and native CSS; never copy application source. */
export async function prepareVaporProject(projectRoot, options = {}) {
  const root = path.resolve(projectRoot)
  const mode = options.mode || process.env.NODE_ENV || 'development'
  const warn = typeof options.warn === 'function' ? options.warn : message => console.warn(`[vapor] ${message}`)
  const sourceConfig = await loadConfig(root, 'pages.config.ts', mode)
  if (!sourceConfig || typeof sourceConfig !== 'object' || Array.isArray(sourceConfig))
    throw new Error('pages.config.ts must export a static configuration object')

  const pages = await collectPages(root, 'pages')
  if (!pages.length)
    throw new Error('No pages/*.uvue found. This command must run on the migrated root project.')
  const subPackages = await collectSubpackages(root, sourceConfig.subPackages || [], pages)
  const tabbarConfig = await loadTabbarConfig(root)
  const customTabbarList = tabbarConfig.customTabbarEnable || sourceConfig.tabBar?.custom
    ? tabbarConfig.customTabbarList
    : []
  const pagesJson = await projectPagesJson({
    sourceConfig: { ...sourceConfig, subPackages },
    pages,
    tabBar: sourceConfig.tabBar,
    staticRoot: path.join(root, 'static'),
    customTabbarList,
  })
  const manifest = projectManifest(await loadConfig(root, 'manifest.config.ts', mode), {
    vaporUniAppid: process.env.VAPOR_UNI_APPID,
    warn,
  })
  const unoConfig = await loadConfig(root, 'uno.config.ts', mode)
  if (!unoConfig || typeof unoConfig !== 'object' || Array.isArray(unoConfig))
    throw new Error('uno.config.ts must export a static configuration object')
  const native = await generateNativeCss(root, subPackages, unoConfig, warn)

  await fs.mkdir(path.join(root, 'style'), { recursive: true })
  await Promise.all([
    fs.writeFile(path.join(root, 'pages.json'), `${JSON.stringify(pagesJson, null, 2)}\n`),
    fs.writeFile(path.join(root, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`),
    fs.writeFile(path.join(root, '.vapor'), ''),
    fs.writeFile(path.join(root, 'style', 'vapor-native.css'), `${native.css}\n`),
  ])
  console.log(`Prepared current Vapor project: ${root}`)
  console.log(`Registered ${pages.length} root pages and ${subPackages.length} subpackages; no subproject generated.`)
  return { pagesJson, manifest, nativeCss: native.css, iconClasses: native.iconClasses }
}

if (process.argv[1] && path.resolve(process.argv[1]) === scriptPath)
  await prepareVaporProject(defaultRoot)
