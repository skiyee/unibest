import { accessSync, readFileSync } from 'node:fs'
import { Buffer } from 'node:buffer'
import path from 'node:path'
import process from 'node:process'
import { StringDecoder } from 'node:string_decoder'

const MIN_VAPOR_VERSION = [5, 34]
const PRODUCTION_ACTIONS = new Set(['build:web', 'build:android', 'precheck:android'])
const DEFAULT_CLI_PACKAGE = '/Applications/HBuilderX.app/Contents/HBuilderX/plugins/uniapp-cli-vite/package.json'

const FAILURE_PATTERNS = [
  /您不是这个应用的项目成员|非当前账号[^\r\n]{1,80}所有/u,
  /(?:编译|打包|预检|发行|发布|运行|构建|导入|打开|操作)(?:失败|错误)/u,
  /\b(?:compilation|compile|build|packaging|package|precheck|publish|publication|import|open|run)\b[^\r\n]{1,80}\b(?:failed|failure|unsuccessful|error)\b/iu,
  /\b(?:failed|failure|unsuccessful)\b[^\r\n]{1,80}\b(?:compilation|compile|build|packaging|package|precheck|publish|publication|import|open|run)\b/iu,
  /\[Error\]/iu,
  /(?:^|\n)\s*(?:Error|ERROR|FATAL):/u,
]

const SUCCESS_PATTERNS = {
  'prepare': [/Prepared current Vapor project/u, /Registered \d+ root pages?/u],
  'open': [/项目导入成功/u, /project[^\r\n]{0,60}(?:imported|opened)[^\r\n]{0,20}successfully/iu, /opened successfully/iu],
  'dev:web': [/dev server running/iu, /ready in\s*\d+/iu, /启动成功/u],
  'check:web': [/编译成功/u, /compilation successful/iu, /compilation succeeded/iu, /compiled successfully/iu, /compile succeeded/iu],
  'check:android': [/编译成功/u, /compilation successful/iu, /compilation succeeded/iu, /compiled successfully/iu, /compile succeeded/iu],
  'build:web': [/发行成功/u, /发布成功/u, /published successfully/iu, /publication succeeded/iu, /publication successful/iu, /publish succeeded/iu],
  'build:android': [/打包成功/u, /packaged successfully/iu, /packaging succeeded/iu, /packaging successful/iu, /package succeeded/iu],
  'precheck:android': [/预检成功/u, /precheck passed/iu, /precheck succeeded/iu, /precheck successful/iu],
}

const STATUS_MARKER_PREFIX = '[vapor-status]'
const MAX_PENDING_CHARS = 16 * 1024

function standardInstallationFromPackage(cliPackage) {
  const suffix = `${path.sep}Contents${path.sep}HBuilderX${path.sep}plugins${path.sep}uniapp-cli-vite${path.sep}package.json`
  const resolved = path.resolve(cliPackage)
  if (!resolved.endsWith(suffix))
    return null
  const appRoot = resolved.slice(0, -suffix.length)
  return {
    appRoot,
    cliPackage: resolved,
    cli: path.join(appRoot, 'Contents', 'MacOS', 'cli'),
  }
}

function standardInstallationFromCli(cli) {
  const suffix = `${path.sep}Contents${path.sep}MacOS${path.sep}cli`
  const resolved = path.resolve(cli)
  if (!resolved.endsWith(suffix))
    return null
  const appRoot = resolved.slice(0, -suffix.length)
  return {
    appRoot,
    cli: resolved,
    cliPackage: path.join(appRoot, 'Contents', 'HBuilderX', 'plugins', 'uniapp-cli-vite', 'package.json'),
  }
}

/** Resolve compiler and CLI from one standard HBuilderX.app installation. */
export function resolveVaporToolchain(env = process.env) {
  const hasPackage = Boolean(env.HBUILDERX_PLUGIN_PACKAGE)
  const hasCli = Boolean(env.HBUILDERX_CLI)

  if (hasPackage && hasCli) {
    const installation = standardInstallationFromPackage(env.HBUILDERX_PLUGIN_PACKAGE)
    const cli = path.resolve(env.HBUILDERX_CLI)
    if (!installation)
      throw new Error(`HBUILDERX_PLUGIN_PACKAGE must point to <HBuilderX.app>/Contents/HBuilderX/plugins/uniapp-cli-vite/package.json; received ${env.HBUILDERX_PLUGIN_PACKAGE}`)
    if (cli !== installation.cli)
      throw new Error(`HBUILDERX_CLI and HBUILDERX_PLUGIN_PACKAGE must belong to the same HBuilderX.app installation; expected ${installation.cli}, received ${cli}`)
    return installation
  }

  if (hasPackage) {
    const installation = standardInstallationFromPackage(env.HBUILDERX_PLUGIN_PACKAGE)
    if (!installation)
      throw new Error(`Cannot derive the HBuilderX CLI from ${env.HBUILDERX_PLUGIN_PACKAGE}; set HBUILDERX_CLI to the matching <HBuilderX.app>/Contents/MacOS/cli`)
    return installation
  }

  if (hasCli) {
    const installation = standardInstallationFromCli(env.HBUILDERX_CLI)
    if (!installation)
      throw new Error(`Cannot derive the Vapor compiler from ${env.HBUILDERX_CLI}; set HBUILDERX_PLUGIN_PACKAGE to the matching <HBuilderX.app>/Contents/HBuilderX/plugins/uniapp-cli-vite/package.json`)
    return installation
  }

  return standardInstallationFromPackage(DEFAULT_CLI_PACKAGE)
}

function isSupportedVaporVersion(version) {
  // Bundled compiler versions can have more than three numeric components.
  const match = typeof version === 'string' && /^(\d+)\.(\d+)(?:\.\d+)*$/u.exec(version)
  if (!match)
    return false
  const major = Number(match[1])
  const minor = Number(match[2])
  const [minimumMajor, minimumMinor] = MIN_VAPOR_VERSION
  return Number.isSafeInteger(major) && Number.isSafeInteger(minor)
    && (major > minimumMajor || (major === minimumMajor && minor >= minimumMinor))
}

/** Validate files and the bundled compiler version before loading the Vite plugin. */
export function validateVaporToolchainSync(toolchain) {
  const resolved = resolveVaporToolchain({
    HBUILDERX_PLUGIN_PACKAGE: toolchain.cliPackage,
    HBUILDERX_CLI: toolchain.cli,
  })
  try {
    accessSync(resolved.cli)
  }
  catch {
    throw new Error(`HBuilderX CLI not found at ${resolved.cli}; set HBUILDERX_CLI to the executable in the matching HBuilderX.app installation`)
  }
  try {
    accessSync(resolved.cliPackage)
  }
  catch {
    throw new Error(`HBuilderX Vapor compiler package not found at ${resolved.cliPackage}; set HBUILDERX_PLUGIN_PACKAGE to the package.json in the matching HBuilderX.app installation`)
  }

  let packageJson
  try {
    packageJson = JSON.parse(readFileSync(resolved.cliPackage, 'utf8'))
  }
  catch (error) {
    throw new Error(`Unable to read HBuilderX Vapor compiler package metadata at ${resolved.cliPackage}: ${error.message}`, { cause: error })
  }
  const version = packageJson?.version
  if (!isSupportedVaporVersion(version)) {
    throw new Error(`Unsupported HBuilderX Vapor toolchain version ${JSON.stringify(version)} at ${resolved.cliPackage}; this branch requires HBuilderX ${MIN_VAPOR_VERSION.join('.')} or newer`)
  }
  return { ...resolved, version }
}

export async function validateVaporToolchain(toolchain) {
  return validateVaporToolchainSync(toolchain)
}

export function resolveVaporNodeEnv(action, current = process.env.NODE_ENV) {
  return PRODUCTION_ACTIONS.has(action) ? 'production' : current || 'development'
}

/** Forward all output, retaining only a bounded tail for diagnostics. */
export function appendBoundedOutput(current, chunk, maxBytes = 64 * 1024) {
  const output = Buffer.concat([Buffer.from(current), Buffer.from(chunk)])
  let start = Math.max(0, output.length - maxBytes)
  while (start < output.length && (output[start] & 0xC0) === 0x80)
    start += 1
  return output.subarray(start).toString('utf8')
}

function marker(name) {
  return `${STATUS_MARKER_PREFIX} ${name}`
}

/**
 * Decode each stream incrementally while retaining only fixed semantic markers
 * and a bounded tail. Complete lines are inspected once; an overflowing partial
 * line is inspected before its tail is trimmed and forces fail-closed handling.
 */
export function createVaporOutputCapture(maxBytes = 64 * 1024, options = {}) {
  const decoder = new StringDecoder('utf8')
  const maxPendingChars = options.maxPendingChars ?? MAX_PENDING_CHARS
  if (!Number.isInteger(maxPendingChars) || maxPendingChars < 1)
    throw new Error('maxPendingChars must be a positive integer')
  const markers = new Set()
  let output = ''
  let pending = ''
  let overflow = false

  function inspectText(text) {
    if (FAILURE_PATTERNS.some(pattern => pattern.test(text)))
      markers.add(marker('failure'))
    for (const [action, patterns] of Object.entries(SUCCESS_PATTERNS)) {
      if (patterns.some(pattern => pattern.test(text)))
        markers.add(marker(`success:${action}`))
    }
  }

  function inspectLine(line) {
    inspectText(line)
    for (const result of parseJsonObjects(line)) {
      const classification = classifyJsonResult(result)
      if (classification === 'failure')
        markers.add(marker('json-failure'))
      else if (classification === 'success')
        markers.add(marker('json-success'))
    }
  }

  function appendText(text) {
    output = appendBoundedOutput(output, text, maxBytes)
    const combined = `${pending}${text}`
    let start = 0
    let newline = combined.indexOf('\n')
    while (newline >= 0) {
      inspectLine(combined.slice(start, newline).replace(/\r$/u, ''))
      start = newline + 1
      newline = combined.indexOf('\n', start)
    }
    pending = combined.slice(start)
    if (pending.length > maxPendingChars) {
      inspectText(pending)
      overflow = true
      pending = pending.slice(-maxPendingChars)
    }
  }

  return {
    append(chunk) {
      appendText(decoder.write(chunk))
    },
    finish() {
      appendText(decoder.end())
      if (pending && !overflow)
        inspectLine(pending)
      if (overflow)
        markers.add(marker('overflow'))
      pending = ''
      const status = [...markers].join('\n')
      return status ? `${status}\n${output}` : output
    },
  }
}

function parseJsonObjects(line) {
  const results = []
  let start = line.indexOf('{')
  while (start >= 0) {
    let depth = 0
    let inString = false
    let escaped = false
    let end = -1
    for (let index = start; index < line.length; index += 1) {
      const character = line[index]
      if (inString) {
        if (escaped)
          escaped = false
        else if (character === '\\')
          escaped = true
        else if (character === '"')
          inString = false
        continue
      }
      if (character === '"') {
        inString = true
      }
      else if (character === '{') {
        depth += 1
      }
      else if (character === '}') {
        depth -= 1
        if (depth === 0) {
          end = index + 1
          break
        }
      }
    }
    if (end < 0)
      break
    try {
      results.push(JSON.parse(line.slice(start, end)))
    }
    catch {
      // A non-JSON log line containing braces is not a structured result.
    }
    start = line.indexOf('{', end)
  }
  return results
}

function classifyJsonResult(result) {
  if (!result || typeof result !== 'object' || Array.isArray(result))
    return null
  if (result.ok === false || result.success === false || result.result === 'error' || result.error)
    return 'failure'
  if (['error', 'failed', 'failure'].includes(String(result.status || '').toLowerCase()))
    return 'failure'
  if (Number(result.summary?.errors) > 0)
    return 'failure'
  if (result.ok === true || result.success === true || result.result === 'success')
    return 'success'
  if (['success', 'ok', 'passed'].includes(String(result.status || '').toLowerCase()))
    return 'success'
  return null
}

/** HBuilderX can report errors with exit code zero, including JSON prechecks. */
export function classifyVaporCliResult({ action, code, stdout = '', stderr = '' }) {
  if (code !== 0)
    return { exitCode: code ?? 1, reason: null }

  const output = `${stdout}\n${stderr}`
  if (output.includes(marker('failure')) || output.includes(marker('json-failure')) || output.includes(marker('overflow')))
    return { exitCode: 1, reason: 'HBuilderX reported an error or an unbounded status line despite returning exit code zero; see the output above.' }
  if (FAILURE_PATTERNS.some(pattern => pattern.test(output)))
    return { exitCode: 1, reason: 'HBuilderX reported an error despite returning exit code zero; see the output above.' }

  let jsonSuccess = output.includes(marker('json-success'))
  for (const line of output.split(/[\r\n]+/u)) {
    for (const result of parseJsonObjects(line)) {
      const classification = classifyJsonResult(result)
      if (classification === 'failure')
        return { exitCode: 1, reason: 'HBuilderX reported a failed check in its JSON result.' }
      if (classification === 'success')
        jsonSuccess = true
    }
  }

  if (action === 'precheck:android' && jsonSuccess)
    return { exitCode: 0, reason: null }

  const successPatterns = SUCCESS_PATTERNS[action]
  if (!successPatterns)
    return { exitCode: 1, reason: `No success criteria are defined for Vapor action ${action}.` }
  const markedSuccess = output.includes(marker(`success:${action}`))
  if (!markedSuccess && !successPatterns.some(pattern => pattern.test(output)))
    return { exitCode: 1, reason: `HBuilderX did not confirm successful ${action}; see the output above.` }
  return { exitCode: 0, reason: null }
}
