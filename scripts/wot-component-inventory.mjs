import fs from 'node:fs'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'
import { parse as parseSfc } from 'vue/compiler-sfc'
import { parse as parseTemplate } from '@vue/compiler-dom'

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const internalComponent = 'WdPortalHost'
const expectedPublicCount = 102
const kebab = name => name.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase()
const camel = name => name.replace(/-([a-z])/g, (_, letter) => letter.toUpperCase())
const normalizeTag = name => name.replace(/-/g, '').toLowerCase()
const sourceFile = (name, text) => ts.createSourceFile(name, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS)
const nodeName = node => node && (ts.isIdentifier(node) || ts.isStringLiteral(node)) ? node.text : undefined
const unwrap = node => node && (ts.isAsExpression(node) || ts.isParenthesizedExpression(node) || ts.isSatisfiesExpression(node)) ? unwrap(node.expression) : node

function walk(node, visit) {
  visit(node)
  ts.forEachChild(node, child => walk(child, visit))
}

/** The installed declaration is the authority; no hand-maintained component list. */
export function readPublicInventory(packageRoot) {
  const file = path.join(packageRoot, 'global.d.ts')
  const ast = sourceFile(file, fs.readFileSync(file, 'utf8'))
  const declarations = []
  walk(ast, (node) => {
    if (!ts.isInterfaceDeclaration(node) || node.name.text !== 'GlobalComponents')
      return
    for (const member of node.members) {
      let componentPath
      walk(member, (child) => {
        if (ts.isImportTypeNode(child) && ts.isLiteralTypeNode(child.argument) && ts.isStringLiteral(child.argument.literal))
          componentPath = child.argument.literal.text
      })
      const name = nodeName(member.name)
      if (!name || !componentPath)
        throw new Error('GlobalComponents contains an unrecognized declaration')
      declarations.push({ name, tag: kebab(name), module: `@wot-ui/x/${componentPath.replace(/^\.\//, '')}`, file: path.resolve(packageRoot, componentPath) })
    }
  })
  if (!declarations.some(item => item.name === internalComponent))
    throw new Error('Internal portal-host exclusion changed; review the installed declarations')
  if (new Set(declarations.map(item => item.name)).size !== declarations.length)
    throw new Error('Duplicate GlobalComponents declarations')
  return { declarations, components: declarations.filter(item => item.name !== internalComponent) }
}

function readPropSchema(component, cache) {
  function readModule(file) {
    if (cache.has(file))
      return cache.get(file)
    const ast = sourceFile(file, fs.readFileSync(file, 'utf8'))
    const variables = new Map()
    const aliases = new Map()
    const imports = new Map()
    for (const statement of ast.statements) {
      if (ts.isVariableStatement(statement)) {
        for (const declaration of statement.declarationList.declarations) {
          if (ts.isIdentifier(declaration.name))
            variables.set(declaration.name.text, declaration.initializer)
        }
      }
      if (ts.isTypeAliasDeclaration(statement))
        aliases.set(statement.name.text, statement.type)
      if (ts.isImportDeclaration(statement) && ts.isStringLiteral(statement.moduleSpecifier) && statement.moduleSpecifier.text.startsWith('.')) {
        const bindings = statement.importClause?.namedBindings
        if (bindings && ts.isNamedImports(bindings)) {
          for (const entry of bindings.elements)
            imports.set(entry.name.text, { name: entry.propertyName?.text ?? entry.name.text, module: statement.moduleSpecifier.text })
        }
      }
    }
    const module = { ast, variables, aliases, imports, file }
    cache.set(file, module)
    return module
  }
  function imported(module, name) {
    const entry = module.imports.get(name)
    if (!entry)
      return undefined
    const file = path.resolve(path.dirname(module.file), `${entry.module}.ts`)
    return fs.existsSync(file) ? { module: readModule(file), name: entry.name } : undefined
  }
  function literals(module, type, seen = new Set()) {
    if (!type)
      return undefined
    if (ts.isLiteralTypeNode(type) && ts.isStringLiteral(type.literal))
      return [type.literal.text]
    if (ts.isUnionTypeNode(type)) {
      const members = type.types.map(item => literals(module, item, seen))
      return members.every(Boolean) ? members.flat() : undefined
    }
    if (ts.isTypeReferenceNode(type) && ts.isIdentifier(type.typeName)) {
      const name = type.typeName.text
      const key = `${module.file}:${name}`
      if (seen.has(key))
        return undefined
      const next = new Set([...seen, key])
      const alias = module.aliases.get(name)
      if (alias)
        return literals(module, alias, next)
      const dependency = imported(module, name)
      if (dependency)
        return literals(dependency.module, dependency.module.aliases.get(dependency.name), next)
    }
    return undefined
  }
  function properties(module, value) {
    const result = new Map()
    const object = unwrap(value)
    if (!object || !ts.isObjectLiteralExpression(object))
      return result
    for (const prop of object.properties) {
      if (ts.isSpreadAssignment(prop) && ts.isIdentifier(prop.expression)) {
        const dependency = imported(module, prop.expression.text)
        if (dependency) {
          for (const [key, value] of properties(dependency.module, dependency.module.variables.get(dependency.name)))
            result.set(key, value)
        }
        else {
          for (const [key, value] of properties(module, module.variables.get(prop.expression.text)))
            result.set(key, value)
        }
      }
      if (!ts.isPropertyAssignment(prop))
        continue
      const name = nodeName(prop.name)
      if (!name)
        continue
      const value = unwrap(prop.initializer)
      let required = false
      let type = prop.initializer
      if (value && ts.isObjectLiteralExpression(value)) {
        for (const option of value.properties) {
          if (!ts.isPropertyAssignment(option))
            continue
          if (nodeName(option.name) === 'required')
            required = unwrap(option.initializer)?.kind === ts.SyntaxKind.TrueKeyword
          if (nodeName(option.name) === 'type')
            type = option.initializer
        }
      }
      let enumValues
      walk(type, (node) => {
        if (ts.isTypeReferenceNode(node) && ts.isIdentifier(node.typeName) && node.typeName.text === 'PropType')
          enumValues = literals(module, node.typeArguments?.[0])
      })
      const runtime = unwrap(type)
      result.set(name, { required, enumValues, primitive: runtime && ts.isIdentifier(runtime) ? runtime.text : undefined })
    }
    return result
  }
  const module = readModule(path.join(path.dirname(component.file), 'types.ts'))
  const declaration = [...module.variables.entries()].find(([name, value]) => name.endsWith('Props') && ts.isObjectLiteralExpression(unwrap(value)))
  if (!declaration)
    throw new Error(`${component.name}: cannot locate runtime props schema`)
  return properties(module, declaration[1])
}

/** Parse actual templates, never count comments, imports, text, or dynamic :is. */
export function inspectSfc(text, filename, components, schemaByName = new Map()) {
  const issues = []
  const { descriptor, errors } = parseSfc(text, { filename })
  issues.push(...errors.map(error => `${filename}: ${String(error)}`))
  const setup = descriptor.scriptSetup
  if (!setup || setup.lang !== 'ts' || !descriptor.template)
    return { issues: [...issues, `${filename}: requires script setup lang="ts" and template`], imports: [], usage: [], localImports: [] }
  if (text.indexOf('<script') > text.indexOf('<template'))
    issues.push(`${filename}: setup must precede template`)
  const ast = sourceFile(filename, setup.content)
  issues.push(...ast.parseDiagnostics.map(diagnostic => `${filename}: ${ts.flattenDiagnosticMessageText(diagnostic.messageText, '\n')}`))
  const byModule = new Map(components.map(item => [item.module, item]))
  const byTag = new Map(components.map(item => [normalizeTag(item.name), item]))
  const bindings = new Map()
  const imports = []
  const localImports = []
  const localBindings = new Map()
  const usedTags = new Set()
  for (const statement of ast.statements) {
    if (!ts.isImportDeclaration(statement) || !ts.isStringLiteral(statement.moduleSpecifier))
      continue
    const module = statement.moduleSpecifier.text
    if (module.startsWith('.') || module.startsWith('@/')) {
      localImports.push(module)
      if (module.endsWith('.uvue') && statement.importClause?.name)
        localBindings.set(module, normalizeTag(statement.importClause.name.text))
    }
    const component = byModule.get(module)
    if (component && statement.importClause?.name && !statement.importClause.isTypeOnly) {
      bindings.set(normalizeTag(statement.importClause.name.text), component)
      imports.push(component.name)
    }
    else if (module.startsWith('@wot-ui/x') && !statement.importClause?.isTypeOnly && !module.endsWith('/types')) {
      issues.push(`${filename}: use explicit independent .vue default imports: ${module}`)
    }
  }
  walk(ast, (node) => {
    if (node.kind === ts.SyntaxKind.AnyKeyword)
      issues.push(`${filename}: explicit TypeScript any is forbidden`)
  })
  let template
  try {
    template = parseTemplate(descriptor.template.content, { comments: true })
  }
  catch (error) {
    return { issues: [...issues, `${filename}: ${String(error)}`], imports, usage: [], localImports }
  }
  const usage = []
  function visit(node) {
    if (node.type === 1) {
      if (node.tag.toLowerCase() === 'component' || node.props.some(prop => prop.type === 7 && prop.name === 'bind' && prop.arg?.content === 'is'))
        issues.push(`${filename}: dynamic components cannot establish coverage`)
      const normalized = normalizeTag(node.tag)
      usedTags.add(normalized)
      const component = bindings.get(normalized) ?? byTag.get(normalized)
      if (component) {
        if (!bindings.has(normalized)) {
          issues.push(`${filename}: ${node.tag} has no matching explicit .vue default import`)
        }
        else {
          usage.push(component.name)
        }
        const schema = schemaByName.get(component.name)
        const supplied = new Set()
        for (const prop of node.props) {
          if (prop.type === 7 && prop.name === 'on')
            continue
          const raw = prop.type === 6 ? prop.name : prop.type === 7 && ['bind', 'model'].includes(prop.name) ? prop.arg?.content ?? (prop.name === 'model' ? 'modelValue' : undefined) : undefined
          if (!raw)
            continue
          const name = camel(raw)
          supplied.add(name)
          if (!schema || ['id', 'class', 'style', 'key', 'ref', 'role', 'slot'].includes(name) || name.startsWith('aria'))
            continue
          const entry = schema.get(name)
          if (!entry) {
            issues.push(`${filename}: ${component.name} has unknown prop ${raw}`)
            continue
          }
          if (prop.type === 6 && prop.value) {
            if (entry.enumValues && !entry.enumValues.includes(prop.value.content))
              issues.push(`${filename}: ${component.name}.${name} invalid value ${prop.value.content}`)
            if (['Number', 'Boolean', 'Array', 'Object'].includes(entry.primitive))
              issues.push(`${filename}: ${component.name}.${name} must use a bound ${entry.primitive} value`)
          }
        }
        if (schema) {
          for (const [name, entry] of schema) {
            if (entry.required && !supplied.has(name))
              issues.push(`${filename}: ${component.name} missing required prop ${name}`)
          }
        }
      }
      else if (/^wd-/i.test(node.tag) || /^Wd[A-Z]/.test(node.tag)) {
        issues.push(`${filename}: unknown or internal Wot tag ${node.tag}`)
      }
    }
    for (const child of node.children ?? [])
      visit(child)
  }
  visit(template)
  for (const name of imports) {
    if (!usage.includes(name))
      issues.push(`${filename}: ${name} imported without a static template tag`)
  }
  for (const [module, tag] of localBindings) {
    if (!usedTags.has(tag))
      issues.push(`${filename}: local component ${module} is imported without a static template tag`)
  }
  return { issues, imports, usage, localImports: localImports.filter(module => !localBindings.has(module) || usedTags.has(localBindings.get(module))) }
}

function filesBelow(directory) {
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap(entry => entry.isDirectory() ? filesBelow(path.join(directory, entry.name)) : [path.join(directory, entry.name)])
}

export function auditInventory(root = projectRoot) {
  const packageRoot = path.join(root, 'node_modules/@wot-ui/x')
  const { declarations, components } = readPublicInventory(packageRoot)
  const issues = []
  if (components.length !== expectedPublicCount)
    issues.push(`Public inventory changed: expected ${expectedPublicCount}, installed declarations contain ${components.length}; review upgrade coverage`)
  const schemaCache = new Map()
  const schemaByName = new Map()
  for (const component of components) {
    if (!fs.existsSync(component.file))
      issues.push(`${component.name}: independent .vue file missing: ${component.file}`)
    else
      schemaByName.set(component.name, readPropSchema(component, schemaCache))
  }
  const independentFiles = fs.readdirSync(path.join(packageRoot, 'components'), { withFileTypes: true })
    .filter(entry => entry.isDirectory() && entry.name.startsWith('wd-') && fs.existsSync(path.join(packageRoot, 'components', entry.name, `${entry.name}.vue`)))
    .map(entry => entry.name)
  const declaredTags = new Set(declarations.map(item => item.tag))
  for (const tag of independentFiles) {
    if (!declaredTags.has(tag))
      issues.push(`Independent component ${tag} is absent from global.d.ts; review the public inventory`)
  }
  for (const item of declarations) {
    if (!independentFiles.includes(item.tag))
      issues.push(`${item.name}: declaration does not match an independent component path`)
  }
  const config = sourceFile('wot.config.ts', fs.readFileSync(path.join(root, 'wot.config.ts'), 'utf8'))
  let configured = []
  walk(config, (node) => {
    if (ts.isVariableDeclaration(node) && nodeName(node.name) === 'wotComponents') {
      const array = unwrap(node.initializer)
      if (array && ts.isArrayLiteralExpression(array))
        configured = array.elements.filter(ts.isStringLiteral).map(item => `wd-${item.text}`)
    }
  })
  const publicTags = new Set(components.map(item => item.tag))
  for (const tag of publicTags) {
    if (!configured.includes(tag))
      issues.push(`wot.config.ts public allowlist missing ${tag}`)
  }
  for (const tag of configured) {
    if (!publicTags.has(tag))
      issues.push(`wot.config.ts contains unknown/internal component ${tag}`)
  }
  if (new Set(configured).size !== configured.length)
    issues.push('wot.config.ts has duplicate public components')

  const files = [...filesBelow(path.join(root, 'pages/wot')).filter(file => file.endsWith('.uvue')), path.join(root, 'components/fg-page/fg-page.uvue')]
  const reports = new Map(files.map((file) => {
    const report = inspectSfc(fs.readFileSync(file, 'utf8'), path.relative(root, file), components, schemaByName)
    issues.push(...report.issues)
    return [file, report]
  }))
  // Only imports reachable from the actual gallery entry can establish coverage.
  const reached = new Set()
  function reach(file) {
    if (reached.has(file))
      return
    reached.add(file)
    const report = reports.get(file)
    if (!report)
      return
    for (const module of report.localImports) {
      const target = module.startsWith('@/') ? path.join(root, module.slice(2)) : path.resolve(path.dirname(file), module)
      if (target.endsWith('.uvue')) {
        if (!fs.existsSync(target))
          issues.push(`${path.relative(root, file)}: missing imported section/component ${module}`)
        if (reports.has(target))
          reach(target)
      }
    }
  }
  reach(path.join(root, 'pages/wot/index.uvue'))
  const consumed = new Set([...reached].flatMap(file => reports.get(file)?.usage ?? []))
  for (const component of components) {
    if (!consumed.has(component.name))
      issues.push(`Missing reachable static template consumption: ${component.name}`)
  }
  const entry = fs.readFileSync(path.join(root, 'pages/wot/index.uvue'), 'utf8')
  const entrySetup = parseSfc(entry).descriptor.scriptSetup
  let hasMetadata = false
  if (entrySetup) {
    walk(sourceFile('index.uvue', entrySetup.content), (node) => {
      if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === 'definePage') {
        const argument = node.arguments[0]
        hasMetadata = Boolean(argument && ts.isObjectLiteralExpression(argument) && argument.properties.some(prop => nodeName(prop.name) === 'style'))
      }
    })
  }
  if (!hasMetadata || !entry.includes('navigationBarTitleText'))
    issues.push('Gallery entry is missing static definePage navigation metadata')
  return { publicCount: components.length, declarationCount: declarations.length, independentCount: independentFiles.length, coveredCount: consumed.size, configuredCount: configured.length, reachableFiles: [...reached].map(file => path.relative(root, file)), issues }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const report = auditInventory()
    console.log(JSON.stringify(report, null, 2))
    if (report.issues.length)
      process.exitCode = 1
  }
  catch (error) {
    console.error(error instanceof Error ? error.message : String(error))
    process.exitCode = 1
  }
}
