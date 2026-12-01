/* eslint test/no-import-node-test: off */
import assert from 'node:assert/strict'
import { Buffer } from 'node:buffer'
import { describe, it } from 'node:test'
import { appendBoundedOutput, classifyVaporCliResult, createVaporOutputCapture, resolveVaporToolchain } from './vapor-toolchain.mjs'

const classify = (action, stdout, code = 0) => classifyVaporCliResult({ action, stdout, code })

describe('Vapor CLI status', () => {
  it('rejects membership errors even when the process exits zero', () => {
    assert.equal(classify('build:web', '此应用 DCloud appid 为 __UNI__TEST，您不是这个应用的项目成员。').exitCode, 1)
  })

  it('rejects each structured precheck failure indicator after a timestamp', () => {
    for (const result of [{ ok: false }, { result: 'error' }, { summary: { errors: 1 } }]) {
      assert.equal(classify('precheck:android', `10:58:09.068 ${JSON.stringify(result)}`).exitCode, 1)
    }
    assert.equal(classify('precheck:android', '10:58:09.068 {"ok":true,"summary":{"errors":0,"warnings":1}}').exitCode, 0)
  })

  it('accepts compilation with CSS warnings and a routine stop notice', () => {
    for (const action of ['check:web', 'check:android']) {
      assert.equal(classify(action, 'CSS WARNING: text-indent may not be supported\n项目 .vapor-project 编译成功。\n已停止运行...').exitCode, 0)
    }
  })

  it('requires compilation success and rejects explicit failures', () => {
    assert.equal(classify('check:web', '已停止运行...').exitCode, 1)
    assert.equal(classify('check:android', '编译失败').exitCode, 1)
    assert.equal(classify('build:web', '[Error] invalid configuration').exitCode, 1)
  })

  it('preserves nonzero process codes and maps missing status to failure', () => {
    assert.equal(classify('build:web', '', 17).exitCode, 17)
    assert.equal(classify('build:web', '', null).exitCode, 1)
  })

  it('bounds capture while retaining the final message across chunks', () => {
    assert.equal(appendBoundedOutput('abcdef', Buffer.from('ghij'), 6), 'efghij')
    const message = appendBoundedOutput('项目 .vapor-project 编译', Buffer.from('成功。'))
    assert.equal(classify('check:web', message).exitCode, 0)
  })

  it('recognizes successful compilation at every UTF-8 byte boundary', () => {
    const message = '项目 .vapor-project 编译成功。'
    const bytes = Buffer.from(message)
    for (let split = 1; split < bytes.length; split++) {
      const capture = createVaporOutputCapture()
      capture.append(bytes.subarray(0, split))
      capture.append(bytes.subarray(split))
      const output = capture.finish()
      assert.equal(output, message)
      for (const action of ['check:web', 'check:android'])
        assert.equal(classify(action, output).exitCode, 0)
    }
  })

  it('rejects failure output at every UTF-8 byte boundary on either stream', () => {
    for (const message of ['发行失败', '编译失败', '您不是这个应用的项目成员']) {
      const bytes = Buffer.from(message)
      for (let split = 1; split < bytes.length; split++) {
        const capture = createVaporOutputCapture()
        capture.append(bytes.subarray(0, split))
        capture.append(bytes.subarray(split))
        const output = capture.finish()
        assert.equal(output, message)
        for (const action of ['build:web', 'precheck:android']) {
          for (const stream of ['stdout', 'stderr'])
            assert.equal(classifyVaporCliResult({ action, code: 0, [stream]: output }).exitCode, 1)
        }
      }
    }
  })

  it('keeps independent bounded captures and flushes an incomplete final character', () => {
    const stdout = createVaporOutputCapture(9)
    const stderr = createVaporOutputCapture()
    stdout.append(Buffer.from('prefix编译'))
    stderr.append(Buffer.from('编译失败').subarray(0, 1))
    stdout.append(Buffer.from('成功。'))
    stderr.append(Buffer.from('编译失败').subarray(1))
    assert.equal(stdout.finish(), '成功。')
    assert.equal(stderr.finish(), '编译失败')
    const truncated = createVaporOutputCapture()
    truncated.append(Buffer.from([0xE5]))
    assert.equal(truncated.finish(), '\uFFFD')
  })

  it('resolves the compiler and CLI from the same custom installation', () => {
    const toolchain = resolveVaporToolchain({ HBUILDERX_CLI: '/custom/HBuilderX.app/Contents/MacOS/cli' })
    assert.equal(toolchain.cliPackage, '/custom/HBuilderX.app/Contents/HBuilderX/plugins/uniapp-cli-vite/package.json')
    assert.equal(resolveVaporToolchain({ HBUILDERX_PLUGIN_PACKAGE: toolchain.cliPackage }).cli, toolchain.cli)
  })
})
