import fs from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'
import postcss from 'postcss'
import { compile } from 'sass'
import { createGenerator } from 'unocss'
import { loadConfigFromFile } from 'vite'
import { extractVueClasses, projectManifest, projectPageComponent, projectPagesJson, stripNativeRootSelectors } from './vapor-project-helpers.mjs'

// Generate configuration and CSS for this project; never copy application code.
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const configEnv = { command: 'build', mode: process.env.NODE_ENV || 'development' }
async function loadConfig(name) {
  const loaded = await loadConfigFromFile(configEnv, path.join(root, name))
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

async function collectPages(directory) {
  const files = await filesIn(path.join(root, directory), '.uvue')
  const pages = []
  for (const file of files) {
    if (/\/(?:components|sections)\//u.test(file.replaceAll(path.sep, '/')))
      continue
    const { pageMeta } = projectPageComponent(await fs.readFile(file, 'utf8'), file)
    pages.push({ ...pageMeta, path: path.relative(path.join(root, directory === 'pages' ? '' : directory), file).replaceAll(path.sep, '/').replace(/\.uvue$/u, '') })
  }
  return pages.toSorted((a, b) => Number(b.type === 'home') - Number(a.type === 'home') || a.path.localeCompare(b.path))
}

const sourceConfig = await loadConfig('pages.config.ts')
const pages = await collectPages('pages')
if (!pages.length)
  throw new Error('No pages/*.uvue found. This command must run on the migrated root project.')
const configuredPackages = sourceConfig.subPackages || []
const subPackages = []
for (const entry of configuredPackages) {
  if (!entry.root || path.isAbsolute(entry.root) || entry.root.split(/[\\/]/u).includes('..'))
    throw new Error('A subpackage must have a project-relative root')
  const discovered = await collectPages(entry.root)
  subPackages.push({ ...entry, pages: discovered.length ? discovered : entry.pages || [] })
}
const pagesJson = await projectPagesJson({
  sourceConfig: { ...sourceConfig, subPackages },
  pages,
  tabBar: sourceConfig.tabBar,
  staticRoot: path.join(root, 'static'),
})
const manifest = projectManifest(await loadConfig('manifest.config.ts'), { vaporUniAppid: process.env.VAPOR_UNI_APPID })
await fs.writeFile(path.join(root, 'pages.json'), `${JSON.stringify(pagesJson, null, 2)}\n`)
await fs.writeFile(path.join(root, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`)
await fs.writeFile(path.join(root, '.vapor'), '')

const config = await loadConfig('uno.config.ts')
const componentFiles = (await Promise.all(['pages', 'components', 'tabbar', 'layouts', ...subPackages.map(entry => entry.root)].map(dir => filesIn(path.join(root, dir), '.uvue')))).flat()
const extracted = await Promise.all(componentFiles.map(async file => extractVueClasses(await fs.readFile(file, 'utf8'), file)))
const dynamicClasses = [...new Set(extracted.flatMap(result => result.dynamicClasses))]
const uno = await createGenerator({
  ...config,
  presets: config.presets.filter(preset => preset.name !== '@unocss/preset-icons'),
  safelist: [...(Array.isArray(config.safelist) ? config.safelist : []), ...dynamicClasses],
  preflights: [],
})
const tokens = extracted.flatMap(result => [...result.staticClasses, ...result.dynamicClasses])
const utilities = await uno.generate(tokens.join('\n'), { preflights: false })
const custom = postcss.parse(compile(path.join(root, 'style/index.scss'), { charset: false }).css)
const applies = []
custom.walkAtRules('apply', rule => applies.push(rule))
for (const rule of applies) {
  const generated = await uno.generate(rule.params, { preflights: false, safelist: false })
  const declarations = []
  postcss.parse(generated.css).walkDecls(declaration => declarations.push(declaration.clone()))
  rule.replaceWith(...declarations)
}
const native = postcss.parse(`${utilities.css}\n${custom.toString()}`)
stripNativeRootSelectors(native)
native.walkDecls((declaration) => {
  declaration.value = declaration.value.replace(/(-?(?:\d+(?:\.\d+)?|\.\d+))rem\b/gu, (_, value) => `${Number(value) * 16}px`)
})
await fs.writeFile(path.join(root, 'style/vapor-native.css'), `${native.toString()}\n`)
console.log(`Prepared current Vapor project: ${root}`)
console.log(`Registered ${pages.length} root pages and ${subPackages.length} subpackages; no subproject generated.`)
