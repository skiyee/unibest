import ts from 'typescript'
import { parse as parseSfc } from '@vue/compiler-sfc'
import { parse as parseTemplate } from '@vue/compiler-dom'
import fs from 'node:fs/promises'
import path from 'node:path'

const SCRIPT_KIND = ts.ScriptKind.TS

/** Parse and remove static definePage calls without losing page metadata. */
export function projectPageComponent(source, filePath) {
  const { descriptor, errors } = parseSfc(source, { filename: filePath })
  if (errors.length) {
    throw new Error(`Unable to parse page SFC ${filePath}: ${errors.map(error => error.message).join('; ')}`)
  }

  const blocks = [descriptor.scriptSetup, descriptor.script].filter(Boolean)
  const calls = []
  for (const block of blocks) {
    if (block.src) {
      throw new Error(`Cannot project definePage metadata from an external script in ${filePath}`)
    }
    const ast = ts.createSourceFile(filePath, block.content, ts.ScriptTarget.Latest, true, SCRIPT_KIND)
    const constants = collectTopLevelConstants(ast)
    visit(ast, (node) => {
      if (!ts.isCallExpression(node) || !ts.isIdentifier(node.expression) || node.expression.text !== 'definePage')
        return
      calls.push({ node, block, constants })
    })
  }

  if (calls.length > 1) {
    throw new Error(`Expected at most one definePage() call in ${filePath}; found ${calls.length}`)
  }
  if (!calls.length)
    return { pageMeta: {}, source }

  const [{ node, block, constants }] = calls
  if (node.arguments.length !== 1) {
    throw new Error(`definePage() in ${filePath} must have exactly one statically projectable object argument`)
  }

  let pageMeta
  try {
    pageMeta = evaluateStatic(node.arguments[0], constants, new Set())
  }
  catch (error) {
    throw new Error(`Cannot project definePage() metadata in ${filePath}: ${error.message}`)
  }
  if (!pageMeta || Array.isArray(pageMeta) || typeof pageMeta !== 'object') {
    throw new Error(`Cannot project definePage() metadata in ${filePath}: expected a static object literal`)
  }
  if (Object.hasOwn(pageMeta, 'path')) {
    throw new Error(`Cannot project definePage() metadata in ${filePath}: page path comes from the source file, not definePage().path`)
  }

  const start = block.loc.start.offset + node.getStart()
  const end = block.loc.start.offset + node.end
  return {
    pageMeta,
    source: maskRange(source, start, end),
  }
}

/**
 * Return literal classes from a Vue template. Dynamic binding expressions are
 * deliberately reduced to their actual string literals and object keys; these
 * tokens can be passed to UnoCSS as safelist entries for native output.
 */
export function extractVueClasses(source, filePath = 'component.uvue') {
  const { descriptor, errors } = parseSfc(source, { filename: filePath })
  if (errors.length) {
    throw new Error(`Unable to parse Vue SFC ${filePath}: ${errors.map(error => error.message).join('; ')}`)
  }
  const template = descriptor.template?.content
  if (!template)
    return { staticClasses: [], dynamicClasses: [] }

  const root = parseTemplate(template)
  const staticClasses = []
  const dynamicClasses = []
  visitTemplate(root, (node) => {
    if (node.type !== 1)
      return
    for (const prop of node.props) {
      if (prop.type === 6 && prop.name === 'class') {
        staticClasses.push(...splitClassTokens(prop.value?.content || ''))
      }
      else if (prop.type === 7 && prop.name === 'bind' && prop.arg?.type === 4 && prop.arg.content === 'class' && prop.exp?.type === 4) {
        dynamicClasses.push(...collectExpressionClasses(prop.exp.content))
      }
    }
  })
  return {
    staticClasses: unique(staticClasses),
    dynamicClasses: unique(dynamicClasses),
  }
}

/**
 * Project the legacy manifest config into the uni-app x manifest shape.
 * Supported legacy app-plus fields are mapped explicitly; unsupported fields are
 * reported instead of being silently discarded.
 */
export function projectManifest(sourceManifest, options = {}) {
  if (!sourceManifest || typeof sourceManifest !== 'object' || Array.isArray(sourceManifest))
    throw new Error('manifest.config.ts must export a static configuration object')

  const warn = typeof options.warn === 'function' ? options.warn : message => console.warn(`[vapor] ${message}`)
  const manifest = structuredClone(sourceManifest)
  const legacyAppPlus = manifest['app-plus']
  delete manifest['app-plus']

  const existingVapor = manifest['uni-app-x'] && typeof manifest['uni-app-x'] === 'object'
    ? manifest['uni-app-x']
    : {}
  manifest['uni-app-x'] = {
    ...existingVapor,
    'vapor': true,
    'styleIsolationVersion': '2',
    'vapor-render-target': 'bytecode',
    'vapor-default-script-lang': 'ts',
  }

  const app = manifest.app && typeof manifest.app === 'object' ? manifest.app : {}
  const appDistribute = app.distribute && typeof app.distribute === 'object' ? app.distribute : {}
  const legacyDistribute = legacyAppPlus?.distribute && typeof legacyAppPlus.distribute === 'object'
    ? legacyAppPlus.distribute
    : {}

  const projectedApp = { ...app }
  const projectedDistribute = { ...appDistribute }
  const projectCommon = (key) => {
    if (legacyDistribute[key] === undefined || projectedDistribute[key] !== undefined)
      return
    projectedDistribute[key] = structuredClone(legacyDistribute[key])
  }

  projectCommon('modules')
  if (legacyDistribute.icons !== undefined && projectedDistribute.icons === undefined)
    projectedDistribute.icons = projectManifestIcons(legacyDistribute.icons, warn)

  if (Object.keys(projectedDistribute).length)
    projectedApp.distribute = projectedDistribute
  if (Object.keys(projectedApp).length)
    manifest.app = projectedApp

  const legacyAndroid = legacyDistribute.android
  if (legacyAndroid && typeof legacyAndroid === 'object') {
    const android = projectKnownFields(legacyAndroid, [
      'permissions',
      'excludePermissions',
      'minSdkVersion',
      'targetSdkVersion',
      'abiFilters',
      'enableResourceOptimizations',
      'aaptOptions',
      'buildFeatures',
      'packagingOptions',
    ], 'app-plus.distribute.android', warn)
    const existingAndroid = manifest['app-android'] && typeof manifest['app-android'] === 'object'
      ? manifest['app-android']
      : {}
    manifest['app-android'] = {
      ...existingAndroid,
      distribute: {
        ...android,
        ...(existingAndroid.distribute && typeof existingAndroid.distribute === 'object' ? existingAndroid.distribute : {}),
      },
    }
  }

  if (legacyDistribute.ios && typeof legacyDistribute.ios === 'object') {
    const ios = projectKnownFields(legacyDistribute.ios, [
      'distribute',
    ], 'app-plus.distribute.ios', warn)
    if (Object.keys(ios).length) {
      manifest['app-ios'] = {
        ...(manifest['app-ios'] && typeof manifest['app-ios'] === 'object' ? manifest['app-ios'] : {}),
        ...ios,
      }
    }
  }

  if (legacyAppPlus && typeof legacyAppPlus === 'object') {
    for (const key of Object.keys(legacyAppPlus)) {
      if (key !== 'distribute')
        warn(`legacy manifest field app-plus.${key} is not projected into uni-app x`)
    }
    for (const key of Object.keys(legacyDistribute)) {
      if (!['modules', 'icons', 'android', 'ios'].includes(key))
        warn(`legacy manifest field app-plus.distribute.${key} is not projected into uni-app x`)
    }
  }

  if (options.vaporUniAppid)
    manifest.appid = options.vaporUniAppid
  if (!manifest.appid)
    manifest.appid = '__UNI__'
  if (!manifest.name)
    manifest.name = options.fallbackName || 'unibest Vapor'
  if (manifest.versionCode == null) {
    manifest.versionCode = 100
  }
  else if (typeof manifest.versionCode !== 'number') {
    const versionCode = Number(manifest.versionCode)
    if (Number.isInteger(versionCode))
      manifest.versionCode = versionCode
    else
      warn(`manifest.versionCode must be an integer; preserving ${JSON.stringify(manifest.versionCode)}`)
  }

  if (!manifest.web)
    manifest.web = { title: manifest.name }
  else if (manifest.web.title == null)
    manifest.web = { ...manifest.web, title: manifest.name }

  return manifest
}

function projectManifestIcons(icons, warn) {
  if (!icons || typeof icons !== 'object' || Array.isArray(icons)) {
    warn('legacy manifest field app-plus.distribute.icons is not an object; it was not projected')
    return undefined
  }
  const output = {}
  const android = projectKnownFields(icons.android, ['hdpi', 'xhdpi', 'xxhdpi', 'xxxhdpi'], 'app-plus.distribute.icons.android', warn)
  const ios = projectKnownFields(icons.ios, ['appstore'], 'app-plus.distribute.icons.ios', warn)
  if (Object.keys(android).length)
    output.android = android
  if (Object.keys(ios).length)
    output.ios = ios
  return output
}

function projectKnownFields(source, supported, label, warn) {
  if (!source || typeof source !== 'object' || Array.isArray(source))
    return {}
  const output = {}
  for (const key of Object.keys(source)) {
    if (supported.includes(key))
      output[key] = structuredClone(source[key])
    else
      warn(`legacy manifest field ${label}.${key} is not projected into uni-app x`)
  }
  return output
}

/** Preserve root pages.config.ts fields and project the configured tab bar. */
export async function projectPagesJson({ sourceConfig, pages, tabBar = sourceConfig?.tabBar || {}, staticRoot, customTabbarList = [] }) {
  if (!sourceConfig || typeof sourceConfig !== 'object' || Array.isArray(sourceConfig))
    throw new Error('pages.config.ts must export a static configuration object')

  await validateTabBar({ tabBar, pages, staticRoot, customTabbarList })
  return {
    ...sourceConfig,
    tabBar,
    pages,
    // Vapor preparation intentionally covers the root pages only; subpackages
    // are not copied or migrated by this generator.
    subPackages: [],
  }
}

export function stripNativeRootSelectors(root) {
  root.walkRules((rule) => {
    const selectors = rule.selectors
    const supportedSelectors = selectors.filter(selector => !/:root\b/iu.test(selector))
    if (supportedSelectors.length === selectors.length)
      return
    if (!supportedSelectors.length) {
      rule.remove()
      return
    }
    rule.selectors = supportedSelectors
  })
  return root
}

/** Validate that every configured tab route and local image will be copied. */
export async function validateTabBar({ tabBar, pages, staticRoot, customTabbarList = [] }) {
  const paths = new Set(pages.map(page => page.path))
  const nativeList = Array.isArray(tabBar?.list) ? tabBar.list : []
  for (const item of nativeList) {
    validatePagePath(item?.pagePath, paths, 'tabBar.list')
    await validateIcon(item?.iconPath, staticRoot, 'tabBar.list.iconPath')
    await validateIcon(item?.selectedIconPath, staticRoot, 'tabBar.list.selectedIconPath')
  }

  for (const item of customTabbarList) {
    validatePagePath(item?.pagePath, paths, 'customTabbarList')
    if (item?.iconType === 'image') {
      await validateIcon(item.icon, staticRoot, 'customTabbarList.icon')
      await validateIcon(item.iconActive, staticRoot, 'customTabbarList.iconActive')
    }
  }
}

function validatePagePath(pagePath, pagePaths, source) {
  if (typeof pagePath !== 'string' || !pagePaths.has(pagePath.replace(/^\/+/, ''))) {
    throw new Error(`${source} references missing page path ${JSON.stringify(pagePath)}`)
  }
}

async function validateIcon(iconPath, staticRoot, source) {
  if (iconPath == null || iconPath === '')
    return
  if (typeof iconPath !== 'string')
    throw new Error(`${source} must be a local static icon path`)
  const withoutLeadingSlash = iconPath.replace(/^\/+/, '')
  if (pathIsAbsoluteUrl(withoutLeadingSlash))
    throw new Error(`${source} must resolve to a local file under src/static: ${iconPath}`)
  const normalized = withoutLeadingSlash.replace(/^static[\\/]/u, '')
  const segments = normalized.split(/[\\/]+/u)
  if (!normalized || segments.includes('..'))
    throw new Error(`${source} must resolve to a local file under src/static: ${iconPath}`)
  if (!staticRoot)
    throw new Error(`Cannot validate ${source} without the source static directory`)

  const resolvedStaticRoot = path.resolve(staticRoot)
  const filePath = path.resolve(resolvedStaticRoot, ...segments)
  if (filePath !== resolvedStaticRoot && !filePath.startsWith(`${resolvedStaticRoot}${path.sep}`))
    throw new Error(`${source} escapes the source static directory: ${iconPath}`)
  return fs.access(filePath).catch(() => {
    throw new Error(`${source} does not exist in src/static: ${iconPath}`)
  })
}

function pathIsAbsoluteUrl(value) {
  return /^(?:[a-z]+:)?\/\//iu.test(value)
}

function collectExpressionClasses(expression) {
  const ast = ts.createSourceFile('dynamic-class.ts', `const __vapor = (${expression})`, ts.ScriptTarget.Latest, true, SCRIPT_KIND)
  const declaration = ast.statements[0]?.declarationList.declarations[0]
  if (!declaration?.initializer)
    return []

  const values = []
  const collect = (node) => {
    if (ts.isStringLiteralLike(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
      values.push(...splitClassTokens(node.text))
      return
    }
    if (ts.isObjectLiteralExpression(node)) {
      for (const property of node.properties) {
        const name = property.name
        if (name && (ts.isIdentifier(name) || ts.isStringLiteralLike(name) || ts.isNumericLiteral(name)))
          values.push(...splitClassTokens(name.text))
        ts.forEachChild(property, child => collect(child))
      }
      return
    }
    ts.forEachChild(node, child => collect(child))
  }
  collect(declaration.initializer)
  return unique(values)
}

function collectTopLevelConstants(sourceFile) {
  const constants = new Map()
  for (const statement of sourceFile.statements) {
    if (!ts.isVariableStatement(statement) || !(statement.declarationList.flags & ts.NodeFlags.Const))
      continue
    for (const declaration of statement.declarationList.declarations) {
      if (ts.isIdentifier(declaration.name) && declaration.initializer) {
        if (constants.has(declaration.name.text))
          constants.set(declaration.name.text, undefined)
        else
          constants.set(declaration.name.text, declaration.initializer)
      }
    }
  }
  return constants
}

function evaluateStatic(input, constants, visiting) {
  const node = unwrapExpression(input)
  if (ts.isStringLiteralLike(node) || ts.isNoSubstitutionTemplateLiteral(node))
    return node.text
  if (ts.isNumericLiteral(node))
    return Number(node.text)
  if (node.kind === ts.SyntaxKind.TrueKeyword)
    return true
  if (node.kind === ts.SyntaxKind.FalseKeyword)
    return false
  if (node.kind === ts.SyntaxKind.NullKeyword)
    return null
  if (ts.isPrefixUnaryExpression(node) && (node.operator === ts.SyntaxKind.MinusToken || node.operator === ts.SyntaxKind.PlusToken)) {
    const value = evaluateStatic(node.operand, constants, visiting)
    if (typeof value !== 'number')
      throw new Error('unary numeric values must be static numbers')
    return node.operator === ts.SyntaxKind.MinusToken ? -value : value
  }
  if (ts.isIdentifier(node)) {
    const name = node.text
    const initializer = constants.get(name)
    if (!initializer)
      throw new Error(`dynamic or unresolved identifier "${name}"`)
    if (visiting.has(name))
      throw new Error(`cyclic constant reference "${name}"`)
    visiting.add(name)
    const value = evaluateStatic(initializer, constants, visiting)
    visiting.delete(name)
    return value
  }
  if (ts.isArrayLiteralExpression(node)) {
    return node.elements.map((element) => {
      if (ts.isSpreadElement(element)) {
        const expanded = evaluateStatic(element.expression, constants, visiting)
        if (!Array.isArray(expanded))
          throw new Error('array spread values must be static arrays')
        return expanded
      }
      if (ts.isOmittedExpression(element))
        throw new Error('sparse arrays are not statically projectable')
      return evaluateStatic(element, constants, visiting)
    }).flat()
  }
  if (ts.isObjectLiteralExpression(node)) {
    const output = {}
    for (const property of node.properties) {
      if (ts.isSpreadAssignment(property)) {
        const expanded = evaluateStatic(property.expression, constants, visiting)
        if (!expanded || typeof expanded !== 'object' || Array.isArray(expanded))
          throw new Error('object spread values must be static objects')
        Object.assign(output, expanded)
        continue
      }
      if (ts.isShorthandPropertyAssignment(property)) {
        output[property.name.text] = evaluateStatic(property.name, constants, visiting)
        continue
      }
      if (!ts.isPropertyAssignment(property))
        throw new Error('methods and accessors are not statically projectable')
      const key = evaluatePropertyName(property.name, constants, visiting)
      output[key] = evaluateStatic(property.initializer, constants, visiting)
    }
    return output
  }
  throw new Error(`unsupported dynamic expression "${input.getText()}"`)
}

function evaluatePropertyName(name, constants, visiting) {
  if (ts.isIdentifier(name) || ts.isStringLiteralLike(name) || ts.isNumericLiteral(name))
    return name.text
  if (ts.isComputedPropertyName(name)) {
    const key = evaluateStatic(name.expression, constants, visiting)
    if (typeof key === 'string' || typeof key === 'number')
      return String(key)
  }
  throw new Error(`property name "${name.getText()}" is not static`)
}

function unwrapExpression(node) {
  while (ts.isParenthesizedExpression(node)
    || ts.isAsExpression(node)
    || ts.isTypeAssertionExpression(node)
    || ts.isSatisfiesExpression(node)
    || ts.isNonNullExpression(node)) {
    node = node.expression
  }
  return node
}

function visit(node, callback) {
  callback(node)
  ts.forEachChild(node, child => visit(child, callback))
}

function visitTemplate(node, callback) {
  callback(node)
  if (Array.isArray(node.children)) {
    for (const child of node.children)
      visitTemplate(child, callback)
  }
}

function splitClassTokens(value) {
  return value.split(/\s+/u).filter(Boolean)
}

function unique(values) {
  return [...new Set(values)]
}

function maskRange(source, start, end) {
  return `${source.slice(0, start)}${source.slice(start, end).replace(/[^\r\n]/gu, ' ')}${source.slice(end)}`
}
