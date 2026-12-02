import path from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'
import { loadEnv } from 'vite'

const root = path.dirname(fileURLToPath(import.meta.url))
const env = loadEnv(process.env.NODE_ENV || 'development', path.join(root, 'env'))

export default {
  'name': env.VITE_APP_TITLE,
  'appid': process.env.VAPOR_UNI_APPID || env.VITE_UNI_APPID,
  'description': '',
  'versionName': '1.0.0',
  'versionCode': 100,
  'locale': env.VITE_FALLBACK_LOCALE,
  'uni-app-x': {
    'vapor': true,
    'vapor-render-target': 'bytecode',
    'vapor-default-script-lang': 'ts',
    'styleIsolationVersion': '2',
  },
  'web': {
    title: env.VITE_APP_TITLE,
    router: { mode: env.VITE_APP_ROUTER_MODE || 'hash', base: env.VITE_APP_PUBLIC_BASE || '/' },
  },
  'app': {
    distribute: {
      icons: {
        android: {
          hdpi: 'static/app/icons/72x72.png',
          xhdpi: 'static/app/icons/96x96.png',
          xxhdpi: 'static/app/icons/144x144.png',
          xxxhdpi: 'static/app/icons/192x192.png',
        },
        ios: { appstore: 'static/app/icons/1024x1024.png' },
      },
    },
  },
  'app-android': {
    distribute: {
      minSdkVersion: 21,
      targetSdkVersion: 30,
      abiFilters: ['armeabi-v7a', 'arm64-v8a'],
      permissions: [
        '<uses-permission android:name="android.permission.CHANGE_NETWORK_STATE"/>',
        '<uses-permission android:name="android.permission.MOUNT_UNMOUNT_FILESYSTEMS"/>',
        '<uses-permission android:name="android.permission.VIBRATE"/>',
        '<uses-permission android:name="android.permission.READ_LOGS"/>',
        '<uses-permission android:name="android.permission.ACCESS_WIFI_STATE"/>',
        '<uses-feature android:name="android.hardware.camera.autofocus"/>',
        '<uses-permission android:name="android.permission.ACCESS_NETWORK_STATE"/>',
        '<uses-permission android:name="android.permission.CAMERA"/>',
        '<uses-permission android:name="android.permission.GET_ACCOUNTS"/>',
        '<uses-permission android:name="android.permission.READ_PHONE_STATE"/>',
        '<uses-permission android:name="android.permission.CHANGE_WIFI_STATE"/>',
        '<uses-permission android:name="android.permission.WAKE_LOCK"/>',
        '<uses-permission android:name="android.permission.FLASHLIGHT"/>',
        '<uses-feature android:name="android.hardware.camera"/>',
        '<uses-permission android:name="android.permission.WRITE_SETTINGS"/>',
      ],
    },
  },
  'mp-weixin': {
    appid: env.VITE_WX_APPID,
    setting: { urlCheck: false, es6: true, minified: true },
    optimization: { subPackages: true },
    mergeVirtualHostAttributes: true,
    usingComponents: true,
  },
  'mp-alipay': {
    usingComponents: true,
    styleIsolation: 'shared',
    optimization: { subPackages: true },
    compileOptions: {
      globalObjectMode: 'enable',
      transpile: { script: { ignore: ['node_modules/**'] } },
    },
  },
  'mp-baidu': { usingComponents: true },
  'mp-toutiao': { usingComponents: true },
  'quickapp': {},
  'uniStatistics': { enable: false },
  'vueVersion': '3',
}
