import path from 'node:path'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'

const hbuilderRequire = createRequire("/Applications/HBuilderX.app/Contents/HBuilderX/plugins/uniapp-cli-vite/package.json")
const projectRoot = path.dirname(fileURLToPath(import.meta.url))
const projectRequire = createRequire(path.join(projectRoot, 'package.json'))
const uniModule = hbuilderRequire('@dcloudio/vite-plugin-uni')
const uni = uniModule.default || uniModule
const shared = hbuilderRequire('@dcloudio/uni-cli-shared')
const builtInPinia = shared.resolvePinia()
const root = path.dirname(fileURLToPath(import.meta.url))
const autoImportModule = projectRequire('unplugin-auto-import/vite')
const unoModule = projectRequire('unocss/vite')
const AutoImport = autoImportModule.default || autoImportModule
const UnoCSS = unoModule.default || unoModule
const isNative = process.env.UNI_PLATFORM === 'app' || process.env.UNI_PLATFORM?.startsWith('app-')

export default defineConfig({
  plugins: [
    AutoImport({
      imports: ['vue', 'uni-app'],
      dts: false,
      dirs: [path.join(root, 'hooks')],
      include: [/\.uvue$/, /\.ts$/],
    }),
    ...isNative ? [] : [UnoCSS({
      content: { pipeline: { include: [/\.uvue$/, /\.ts$/] } },
    })],
    {
      name: 'unibest-vapor-hbuilder-pinia',
      enforce: 'pre',
      resolveId(id) {
        if (id === 'pinia') return builtInPinia
      },
    },
    uni(),
  ],
  resolve: {
    alias: {
      '@': root,
      '@img': path.join(root, 'static/images'),
    },
  },
})
