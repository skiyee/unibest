import { spawn } from 'node:child_process'
import { access } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'
import { classifyVaporCliResult, createVaporOutputCapture, resolveVaporToolchain } from './vapor-toolchain.mjs'

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const project = repoRoot
const commands = {
  'open': ['project', 'open', '--path', project],
  'dev:web': ['launch', 'web', '--project', project],
  'build:android': ['pack', '--project', project, '--platform', 'android'],
  'build:web': ['publish', 'web', '--project', project],
  'check:web': ['launch', 'web', '--compile', 'true', '--project', project],
  'check:android': ['launch', 'app-android', '--compile', 'true', '--project', project],
  'precheck:android': ['pack', '--project', project, '--platform', 'android', '--precheck', 'true'],
}
const action = process.argv[2]
if (!Object.hasOwn(commands, action)) {
  throw new Error(`Unknown Vapor action: ${action}. Choose ${Object.keys(commands).join(', ')}.`)
}

const toolchain = resolveVaporToolchain()
await access(toolchain.cli)
await access(toolchain.cliPackage)
const env = { ...process.env, NODE_ENV: action.startsWith('build:') ? 'production' : process.env.NODE_ENV || 'development', HBUILDERX_PLUGIN_PACKAGE: toolchain.cliPackage }
const prepared = await run(process.execPath, [path.join(repoRoot, 'scripts/prepare-vapor-project.mjs')])
process.exitCode = prepared === 0 ? await run(toolchain.cli, commands[action], action) : prepared

function run(command, args, cliAction = 'prepare') {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd: repoRoot, env, stdio: ['inherit', 'pipe', 'pipe'] })
    const stdout = createVaporOutputCapture()
    const stderr = createVaporOutputCapture()
    child.stdout.on('data', (chunk) => {
      process.stdout.write(chunk)
      stdout.append(chunk)
    })
    child.stderr.on('data', (chunk) => {
      process.stderr.write(chunk)
      stderr.append(chunk)
    })
    child.once('error', reject)
    child.once('close', (code, signal) => {
      if (signal) {
        reject(new Error(`Vapor command interrupted by ${signal}`))
        return
      }
      const result = classifyVaporCliResult({ action: cliAction, code, stdout: stdout.finish(), stderr: stderr.finish() })
      if (result.reason)
        console.error(result.reason)
      resolve(result.exitCode)
    })
  })
}
