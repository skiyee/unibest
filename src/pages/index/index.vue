<script lang="ts" setup>
defineOptions({
  name: 'Home',
  // #ifdef VUE3-VAPOR
  styleIsolation: 'app',
  // #endif
})
definePage({
  // 使用 type: "home" 属性设置首页，其他页面不需要设置，默认为page
  type: 'home',
  style: {
    // 'custom' 表示开启自定义导航栏，默认 'default'
    'navigationStyle': 'custom',
    'navigationBarTitleText': '首页',
    'mp-alipay': {
      defaultTitle: '首页',
      transparentTitle: 'always', // 可选值    auto/always/none
      titlePenetrate: 'YES',
      titleBarColor: '#ffffff',
    },
  },
})

const description = ref(
  'unibest 是一个集成了多种工具和技术的 uniapp 开发模板，由 uniapp + Vue3 + Ts + Vite5 + UnoCss + VSCode 构建，模板具有代码提示、自动格式化、统一配置、代码片段等功能，并内置了许多常用的基本组件和基本功能，让你编写 uniapp 拥有 best 体验。',
)
console.log('index/index 首页打印了')

onLoad(() => {
  console.log('测试 uni API 自动引入: onLoad')
})
</script>

<template>
  <view class="bg-white px-4 pt-safe">
    <view class="mt-10 flex flex-row justify-center">
      <image src="/static/logo.svg" class="h-28 w-28" />
    </view>
    <view class="mt-4 flex flex-row justify-center">
      <text class="text-center text-4xl text-brand">
        unibest
      </text>
    </view>
    <view class="mb-8 mt-2 flex flex-row justify-center">
      <text class="text-center text-2xl">
        最好用的 uniapp 开发模板
      </text>
    </view>

    <view class="m-auto mb-2 max-w-100">
      <text class="text-justify indent text-4">
        {{ description }}
      </text>
    </view>
    <view class="mt-4 flex flex-row justify-center">
      <text class="text-center">
        作者：
      </text>
      <text class="text-center text-green-500">
        菲鸽
      </text>
    </view>
    <view class="mt-4 flex flex-row justify-center">
      <text class="text-center">
        官网地址：
      </text>
      <text class="text-center text-green-500">
        https://unibest.tech
      </text>
    </view>
  </view>
</template>
