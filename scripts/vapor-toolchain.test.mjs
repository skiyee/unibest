/* eslint test/no-import-node-test: off */
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { Buffer } from 'node:buffer'
import { after, describe, it } from 'node:test'
import { appendBoundedOutput, classifyVaporCliResult, createVaporOutputCapture, resolveVaporNodeEnv, resolveVaporToolchain, validateVaporToolchain, validateVaporToolchainSync } from './vapor-toolchain.mjs'

const temporaryDirs = []
after(async () => {
  await Promise.all(temporaryDirs.map(directory => fs.rm(directory, { recursive: true, force: true })))
})

const classify = (action, stdout, code = 0) => classifyVaporCliResult({ action, stdout, code })

async function createToolchainFixture() {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'unibest-vapor-toolchain-'))
  temporaryDirs.push(directory)
  const appRoot = path.join(directory, 'HBuilderX.app')
  const cli = path.join(appRoot, 'Contents', 'MacOS', 'cli')
  const cliPackage = path.join(appRoot, 'Contents', 'HBuilderX', 'plugins', 'uniapp-cli-vite', 'package.json')
  await fs.mkdir(path.dirname(cli), { recursive: true })
  await fs.mkdir(path.dirname(cliPackage), { recursive: true })
  await fs.writeFile(cli, 'fixture')
  await fs.writeFile(cliPackage, JSON.stringify({ version: '5.34.2026102910.4125' }))
  return resolveVaporToolchain({ HBUILDERX_CLI: cli })
}

describe('Vapor CLI status', () => {
  it('rejects membership errors even when the process exits zero', () => {
    assert.equal(classify('build:web', '此应用 DCloud appid 为 __UNI__TEST，您不是这个应用的项目成员。').exitCode, 1)
  })

  it('rejects structured JSON failures after a timestamp and with trailing text', () => {
    for (const result of [
      { ok: false },
      { success: false },
      { result: 'error' },
      { status: 'error' },
      { status: 'failed' },
      { error: 'boom' },
      { summary: { errors: 1 } },
    ]) {
      assert.equal(classify('precheck:android', `10:58:09.068 ${JSON.stringify(result)} trailing log`).exitCode, 1)
    }
  })

  it('accepts explicit structured precheck success', () => {
    for (const result of [
      { ok: true, summary: { errors: 0, warnings: 1 } },
      { success: true },
      { result: 'success' },
      { status: 'passed' },
    ]) {
      assert.equal(classify('precheck:android', `10:58:09.068 ${JSON.stringify(result)}`).exitCode, 0)
    }
  })

  it('accepts compilation with CSS warnings and a routine stop notice', () => {
    for (const action of ['check:web', 'check:android']) {
      assert.equal(classify(action, 'CSS WARNING: text-indent may not be supported\n项目 unibest 编译成功。\n已停止运行...').exitCode, 0)
    }
  })

  it('rejects unsuccessful and failed text even when the process exits zero', () => {
    for (const [action, output] of [
      ['check:web', 'Compilation unsuccessful'],
      ['check:android', '编译不成功'],
      ['build:android', '打包失败'],
      ['build:web', 'Build failed'],
      ['build:web', 'Publication unsuccessful'],
      ['precheck:android', '预检失败'],
      ['precheck:android', 'Precheck failed'],
    ]) {
      assert.equal(classify(action, output).exitCode, 1, `${action}: ${output}`)
    }
  })

  it('requires action-specific explicit success', () => {
    for (const action of ['prepare', 'open', 'dev:web', 'check:web', 'check:android', 'build:web', 'build:android', 'precheck:android']) {
      assert.equal(classify(action, '').exitCode, 1, action)
    }
    assert.equal(classify('check:web', 'vite dev server running at: http://localhost:9000\nready in 5s').exitCode, 1)
    assert.equal(classify('build:web', 'ready in 5s').exitCode, 1)
    assert.equal(classify('build:android', 'ready in 5s').exitCode, 1)
    assert.equal(classify('prepare', 'Prepared current Vapor project: /fixture\nRegistered 3 root pages and 0 subpackages; no subproject generated.').exitCode, 0)
    assert.equal(classify('open', '项目导入成功').exitCode, 0)
    assert.equal(classify('dev:web', 'dev server running at: http://localhost:9000\nready in 5s').exitCode, 0)
    assert.equal(classify('build:web', 'Web 发行成功。').exitCode, 0)
    assert.equal(classify('build:android', 'Android 打包成功。').exitCode, 0)
    assert.equal(classify('precheck:android', 'Android 预检成功。').exitCode, 0)
  })

  it('fails closed for unknown actions', () => {
    assert.equal(classify('unknown', 'success').exitCode, 1)
  })

  it('preserves nonzero process codes and maps missing status to failure', () => {
    assert.equal(classify('build:web', '', 17).exitCode, 17)
    assert.equal(classify('build:web', '', null).exitCode, 1)
  })

  it('bounds capture while retaining the final message across chunks', () => {
    assert.equal(appendBoundedOutput('abcdef', Buffer.from('ghij'), 6), 'efghij')
    const message = appendBoundedOutput('项目 unibest 编译', Buffer.from('成功。'))
    assert.equal(classify('check:web', message).exitCode, 0)
  })

  it('recognizes successful compilation at every UTF-8 byte boundary', () => {
    const message = '项目 unibest 编译成功。'
    const bytes = Buffer.from(message)
    for (let split = 1; split < bytes.length; split += 1) {
      const capture = createVaporOutputCapture()
      capture.append(bytes.subarray(0, split))
      capture.append(bytes.subarray(split))
      const output = capture.finish()
      assert.ok(output.includes(message))
      assert.ok(output.includes('[vapor-status] success:check:web'))
      for (const action of ['check:web', 'check:android'])
        assert.equal(classify(action, output).exitCode, 0)
    }
  })

  it('rejects failure output at every UTF-8 byte boundary on either stream', () => {
    for (const message of ['发行失败', '编译失败', '您不是这个应用的项目成员']) {
      const bytes = Buffer.from(message)
      for (let split = 1; split < bytes.length; split += 1) {
        const capture = createVaporOutputCapture()
        capture.append(bytes.subarray(0, split))
        capture.append(bytes.subarray(split))
        const output = capture.finish()
        assert.ok(output.includes(message))
        assert.ok(output.includes('[vapor-status] failure'))
        for (const action of ['build:web', 'precheck:android']) {
          for (const stream of ['stdout', 'stderr'])
            assert.equal(classifyVaporCliResult({ action, code: 0, [stream]: output }).exitCode, 1)
        }
      }
    }
  })

  it('does not lose an early failure or success signal after verbose output', () => {
    const verbose = `${'x'.repeat(70 * 1024)}\n`
    const failure = createVaporOutputCapture(1024)
    failure.append('Build failed\n')
    failure.append(verbose)
    assert.equal(classify('build:web', failure.finish()).exitCode, 1)

    const success = createVaporOutputCapture(1024)
    success.append('项目 unibest 编译成功。\n')
    success.append(verbose)
    assert.equal(classify('check:web', success.finish()).exitCode, 0)

    const precheck = createVaporOutputCapture(1024)
    precheck.append('{"ok":true,"summary":{"errors":0}}\n')
    precheck.append(verbose)
    assert.equal(classify('precheck:android', precheck.finish()).exitCode, 0)
  })

  it('keeps semantic state bounded across many status-like lines', () => {
    const capture = createVaporOutputCapture(1024)
    capture.append('WARNING: repeated warning\nERROR: repeated error\n'.repeat(5000))
    const output = capture.finish()
    assert.ok(output.length < 2048)
    assert.ok(output.includes('[vapor-status] failure'))
    assert.equal(classify('check:web', output).exitCode, 1)
  })

  it('fails closed when an unbounded partial line overflows the pending window', () => {
    const capture = createVaporOutputCapture(1024, { maxPendingChars: 32 })
    capture.append('项目 unibest 编译成功。\n')
    capture.append('x'.repeat(70 * 1024))
    const output = capture.finish()
    assert.ok(output.includes('[vapor-status] overflow'))
    assert.ok(output.length < 2048)
    assert.equal(classify('check:web', output).exitCode, 1)
  })

  it('keeps independent bounded captures and flushes an incomplete final character', () => {
    const stdout = createVaporOutputCapture(9)
    const stderr = createVaporOutputCapture()
    stdout.append(Buffer.from('prefix编译'))
    stderr.append(Buffer.from('编译失败').subarray(0, 1))
    stdout.append(Buffer.from('成功。'))
    stderr.append(Buffer.from('编译失败').subarray(1))
    const stdoutOutput = stdout.finish()
    assert.ok(stdoutOutput.includes('[vapor-status] success:check:web'))
    assert.match(stdoutOutput, /成功。$/u)
    const stderrOutput = stderr.finish()
    assert.ok(stderrOutput.includes('[vapor-status] failure'))
    assert.match(stderrOutput, /编译失败$/u)
    const truncated = createVaporOutputCapture()
    truncated.append(Buffer.from([0xE5]))
    assert.equal(truncated.finish(), '\uFFFD')
  })
})

describe('Vapor toolchain resolution', () => {
  it('resolves the compiler and CLI from the same custom installation', () => {
    const toolchain = resolveVaporToolchain({ HBUILDERX_CLI: '/custom/HBuilderX.app/Contents/MacOS/cli' })
    assert.equal(toolchain.cliPackage, '/custom/HBuilderX.app/Contents/HBuilderX/plugins/uniapp-cli-vite/package.json')
    assert.equal(resolveVaporToolchain({ HBUILDERX_PLUGIN_PACKAGE: toolchain.cliPackage }).cli, toolchain.cli)
  })

  it('rejects mismatched installations and non-standard custom paths clearly', () => {
    assert.throws(
      () => resolveVaporToolchain({
        HBUILDERX_CLI: '/one/HBuilderX.app/Contents/MacOS/cli',
        HBUILDERX_PLUGIN_PACKAGE: '/two/HBuilderX.app/Contents/HBuilderX/plugins/uniapp-cli-vite/package.json',
      }),
      /must belong to the same HBuilderX\.app installation/u,
    )
    assert.throws(
      () => resolveVaporToolchain({ HBUILDERX_PLUGIN_PACKAGE: '/opt/hbuilderx/plugins/uniapp-cli-vite/package.json' }),
      /Cannot derive the HBuilderX CLI.*set HBUILDERX_CLI/u,
    )
    assert.throws(
      () => resolveVaporToolchain({ HBUILDERX_CLI: '/opt/hbuilderx/cli' }),
      /Cannot derive the Vapor compiler.*set HBUILDERX_PLUGIN_PACKAGE/u,
    )
  })

  it('accepts bundled compiler version 5.34 and newer numeric versions', async () => {
    const resolved = await createToolchainFixture()
    for (const version of [
      '5.34',
      '5.34.0',
      '5.34.2026102910.4125',
      '5.38.2026112414.2134',
      '5.100.0',
      '6.0.0',
      '10.0.0',
    ]) {
      await fs.writeFile(resolved.cliPackage, JSON.stringify({ version }))
      assert.equal(validateVaporToolchainSync(resolved).version, version)
      assert.equal((await validateVaporToolchain(resolved)).version, version)
    }
  })

  it('rejects versions below 5.34 and missing or malformed versions', async () => {
    const resolved = await createToolchainFixture()
    for (const version of [
      '4.100.0',
      '5.3.0',
      '5.33.999999',
      '',
      'unknown',
      '5',
      '5.34.x',
      '5.34.0garbage',
      '5.38.1\n',
      '9007199254740992.0',
      '5.9007199254740992',
      5.38,
      null,
      undefined,
      {},
      ['5.38.0'],
    ]) {
      await fs.writeFile(resolved.cliPackage, JSON.stringify({ version }))
      assert.throws(() => validateVaporToolchainSync(resolved), /requires HBuilderX 5\.34 or newer/u)
      await assert.rejects(validateVaporToolchain(resolved), /requires HBuilderX 5\.34 or newer/u)
    }
  })

  it('still requires the matching CLI file', async () => {
    const resolved = await createToolchainFixture()
    assert.equal(validateVaporToolchainSync(resolved).version, '5.34.2026102910.4125')
    await fs.rm(resolved.cli)
    assert.throws(() => validateVaporToolchainSync(resolved), /HBuilderX CLI not found/u)
    await assert.rejects(validateVaporToolchain(resolved), /HBuilderX CLI not found/u)
  })

  it('uses production configuration for prechecks and formal builds', () => {
    assert.equal(resolveVaporNodeEnv('precheck:android', 'development'), 'production')
    assert.equal(resolveVaporNodeEnv('build:android', 'test'), 'production')
    assert.equal(resolveVaporNodeEnv('build:web', 'test'), 'production')
    assert.equal(resolveVaporNodeEnv('check:web', 'test'), 'test')
    assert.equal(resolveVaporNodeEnv('open', ''), 'development')
  })
})
