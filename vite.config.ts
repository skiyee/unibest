import path from 'node:path'
import process from 'node:process'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import UniPages from '@uni-helper/vite-plugin-uni-pages'
import UnoCSS from 'unocss/vite'
import AutoImport from 'unplugin-auto-import/vite'
import { defineConfig, loadEnv } from 'vite'
import { resolveVaporToolchain, validateVaporToolchainSync } from './scripts/vapor-toolchain.mjs'
import pagesConfig from './pages.config'

const root = path.dirname(fileURLToPath(import.meta.url))
const vaporToolchain = validateVaporToolchainSync(resolveVaporToolchain())
const hbuilderRequire = createRequire(vaporToolchain.cliPackage)
const uniModule = hbuilderRequire('@dcloudio/vite-plugin-uni')
const Uni = uniModule.default || uniModule
const shared = hbuilderRequire('@dcloudio/uni-cli-shared')
const pinia = shared.resolvePinia()
const sharedDir = path.dirname(hbuilderRequire.resolve('@dcloudio/uni-cli-shared/package.json'))
const devtools = path.join(sharedDir, 'lib/dom2/@vue/devtools-api/dist/index.js')

export default defineConfig(({ mode }) => {
  const envDir = path.join(root, 'env')
  const env = loadEnv(mode, envDir)
  const isNative = process.env.UNI_PLATFORM === 'app' || process.env.UNI_PLATFORM?.startsWith('app-')
  return {
    envDir,
    base: env.VITE_APP_PUBLIC_BASE,
    plugins: [
      UniPages({
        dir: 'pages',
        outDir: '.',
        subPackages: (pagesConfig.subPackages as { root: string }[]).map(entry => entry.root),
        exclude: ['**/components/**/**.*', '**/sections/**/**.*'],
        dts: 'types/uni-pages.d.ts',
      }),
      AutoImport({
        imports: ['vue', 'uni-app'],
        dts: 'types/auto-import.d.ts',
        dirs: [path.join(root, 'hooks')],
        include: [/\.uvue(?:\?|$)/, /\.ts(?:\?|$)/],
        vueTemplate: true,
      }),
      ...isNative
        ? []
        : [UnoCSS({
            content: { pipeline: { include: [/\.uvue(?:\?|$)/, /\.[jt]sx?(?:\?|$)/] } },
          })],
      {
        name: 'unibest-vapor-pinia',
        enforce: 'pre',
        resolveId(id) {
          if (id === 'pinia')
            return pinia
          if (id === '@vue/devtools-api')
            return devtools
        },
      },
      Uni(),
      {
        name: 'unibest-html',
        transformIndexHtml(html) {
          return html.replace('%VITE_APP_TITLE%', env.VITE_APP_TITLE || 'unibest').replace('%BUILD_TIME%', new Date().toISOString())
        },
      },
    ],
    css: {
      preprocessorOptions: {
        scss: { api: 'modern-compiler' },
      },
    },
    define: { __VITE_APP_PROXY__: JSON.stringify(env.VITE_APP_PROXY_ENABLE === 'true') },
    resolve: {
      alias: { '@': root, '@img': path.join(root, 'static/images') },
    },
    server: {
      host: '0.0.0.0',
      port: Number.parseInt(env.VITE_APP_PORT || '9000', 10),
      proxy: env.VITE_APP_PROXY_ENABLE === 'true'
        ? { [env.VITE_APP_PROXY_PREFIX]: {
            target: env.VITE_SERVER_BASEURL,
            changeOrigin: true,
            rewrite: value => value.startsWith(env.VITE_APP_PROXY_PREFIX) ? value.slice(env.VITE_APP_PROXY_PREFIX.length) : value,
          } }
        : undefined,
    },
    esbuild: { drop: env.VITE_DELETE_CONSOLE === 'true' ? ['console', 'debugger'] : [] },
  }
})
