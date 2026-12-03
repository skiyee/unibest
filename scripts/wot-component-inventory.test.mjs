/* eslint test/no-import-node-test: off */
import assert from 'node:assert/strict'
import test from 'node:test'
import { auditInventory, inspectSfc } from './wot-component-inventory.mjs'

const button = { name: 'WdButton', module: '@wot-ui/x/components/wd-button/wd-button.vue' }
const field = { name: 'WdInputNumber', module: '@wot-ui/x/components/wd-input-number/wd-input-number.vue' }
const wrap = (script, template) => `<script setup lang="ts">const fixture = true; ${script}</script><template>${template}</template>`
const buttonImport = `import WdButton from '${button.module}'`
const schemas = new Map([
  ['WdButton', new Map([['type', { enumValues: ['primary', 'success'] }]])],
  ['WdInputNumber', new Map([['modelValue', { required: true }]])],
])

function inspect(script, template) {
  return inspectSfc(wrap(script, template), 'fixture.uvue', [button, field], schemas)
}

test('installed public inventory, paths, allowlist, schemas and reachable templates agree', () => {
  const report = auditInventory()
  assert.deepEqual(report.issues, [])
  assert.equal(report.publicCount, 102)
  assert.equal(report.declarationCount, 103)
  assert.equal(report.independentCount, 103)
  assert.equal(report.coveredCount, 102)
  assert.equal(report.configuredCount, 102)
  assert.equal(report.reachableFiles.length, 7)
})

test('PascalCase and kebab-case tags require the matching independent import', () => {
  assert.deepEqual(inspect(buttonImport, '<WdButton type="primary" />').issues, [])
  assert.deepEqual(inspect(buttonImport, '<wd-button type="success" />').issues, [])
  assert.match(inspect('', '<WdButton />').issues.join('\n'), /no matching explicit/)
})

test('import-only, comments, text and dynamic is never establish static coverage', () => {
  for (const template of ['<view />', '<!-- <WdButton /> -->', '<text>WdButton</text>', '<component :is="WdButton" />']) {
    const report = inspect(buttonImport, template)
    assert.deepEqual(report.usage, [])
    assert.match(report.issues.join('\n'), /imported without a static template tag/)
  }
  assert.match(inspect(buttonImport, '<component :is="WdButton" />').issues.join('\n'), /dynamic components/)
})

test('incorrect .vue import, internal tags and explicit any fail', () => {
  assert.match(inspect('import WdButton from \'@wot-ui/x\'', '<WdButton />').issues.join('\n'), /explicit independent/)
  assert.match(inspect('', '<WdPortalHost />').issues.join('\n'), /unknown or internal/)
  assert.match(inspect(`${buttonImport}; const value: any = null`, '<WdButton />').issues.join('\n'), /any is forbidden/)
})

test('runtime required props, unknown props and invalid enum values fail', () => {
  const inputImport = `import WdInputNumber from '${field.module}'`
  assert.match(inspect(inputImport, '<WdInputNumber />').issues.join('\n'), /missing required prop modelValue/)
  assert.deepEqual(inspect(inputImport, '<WdInputNumber v-model="value" />').issues, [])
  assert.match(inspect(buttonImport, '<WdButton pretend="true" />').issues.join('\n'), /unknown prop pretend/)
  assert.match(inspect(buttonImport, '<WdButton type="invalid" />').issues.join('\n'), /invalid value invalid/)
})

test('imported but unused sections cannot contribute reachable coverage', () => {
  const unused = inspect('import Section from \'./sections/demo.uvue\'', '<view />')
  assert.deepEqual(unused.localImports, [])
  assert.match(unused.issues.join('\n'), /local component .* imported without a static template tag/)
  const used = inspect('import Section from \'./sections/demo.uvue\'', '<Section />')
  assert.deepEqual(used.localImports, ['./sections/demo.uvue'])
  assert.deepEqual(used.issues, [])
})

test('template errors and incorrect script ordering fail', () => {
  assert.ok(inspect(buttonImport, '<WdButton>').issues.length > 0)
  const source = `<template><WdButton /></template><script setup lang="ts">${buttonImport}</script>`
  assert.match(inspectSfc(source, 'fixture.uvue', [button]).issues.join('\n'), /setup must precede template/)
})
