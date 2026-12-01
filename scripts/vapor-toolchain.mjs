import { Buffer } from 'node:buffer'
import path from 'node:path'
import process from 'node:process'
import { StringDecoder } from 'node:string_decoder'

/** Resolve both entrypoints from the same HBuilderX installation. */
export function resolveVaporToolchain(env = process.env) {
  const cliPackage = path.resolve(env.HBUILDERX_PLUGIN_PACKAGE
    || (env.HBUILDERX_CLI
      ? path.resolve(path.dirname(env.HBUILDERX_CLI), '../HBuilderX/plugins/uniapp-cli-vite/package.json')
      : '/Applications/HBuilderX.app/Contents/HBuilderX/plugins/uniapp-cli-vite/package.json'))
  const cli = env.HBUILDERX_CLI
    ? path.resolve(env.HBUILDERX_CLI)
    : path.resolve(path.dirname(cliPackage), '../../../MacOS/cli')

  return { cliPackage, cli }
}

/** Forward all output, retaining only a bounded tail for status checks. */
export function appendBoundedOutput(current, chunk, maxBytes = 64 * 1024) {
  const output = Buffer.concat([Buffer.from(current), Buffer.from(chunk)])
  return output.subarray(Math.max(0, output.length - maxBytes)).toString('utf8')
}

/** Decode each stream incrementally before retaining its bounded status tail. */
export function createVaporOutputCapture(maxBytes = 64 * 1024) {
  const decoder = new StringDecoder('utf8')
  let output = ''
  return {
    append(chunk) {
      output = appendBoundedOutput(output, decoder.write(chunk), maxBytes)
    },
    finish() {
      output = appendBoundedOutput(output, decoder.end(), maxBytes)
      return output
    },
  }
}

/** HBuilderX can report errors with exit code zero, including JSON prechecks. */
export function classifyVaporCliResult({ action, code, stdout = '', stderr = '' }) {
  if (code !== 0)
    return { exitCode: code ?? 1, reason: null }

  const output = `${stdout}\n${stderr}`
  for (const line of output.split(/[\r\n]+/u)) {
    const start = line.indexOf('{')
    if (start < 0)
      continue
    let result
    try {
      result = JSON.parse(line.slice(start))
    }
    catch {
      continue
    }
    if (result?.ok === false || result?.result === 'error' || result?.summary?.errors > 0) {
      return { exitCode: 1, reason: 'HBuilderX reported a failed check in its JSON result.' }
    }
  }
  if (/您不是这个应用的项目成员|非当前账号[^\r\n]{0,80}所有|编译失败|发行失败|发布失败|\[Error\]/iu.test(output)) {
    return { exitCode: 1, reason: 'HBuilderX reported an error despite returning exit code zero; see the output above.' }
  }
  if ((action === 'check:web' || action === 'check:android') && !/编译成功|compil(?:e|ation)[^\r\n]{0,40}success/iu.test(output)) {
    return { exitCode: 1, reason: `HBuilderX did not confirm successful compilation for ${action}.` }
  }
  return { exitCode: 0, reason: null }
}
