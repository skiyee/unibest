<script lang="ts" setup>
// #ifdef VUE3-VAPOR
defineOptions({
  styleIsolation: 'app',
})
// #endif

definePage({
  style: {
    'mp-alipay': {
      defaultTitle: '我的',
      // transparentTitle: 'always', // 可选值    auto/always/none
      // titlePenetrate: 'YES',
      titleBarColor: '#ffffff',
    },
  },
})
</script>

<template>
  <!-- #ifdef VUE3-VAPOR -->
  <view class="mt-10 flex flex-row justify-center">
    <text class="text-center text-green-500">
      我的页面
    </text>
  </view>
  <!-- #endif -->
  <!-- #ifndef VUE3-VAPOR -->
  <view class="mt-10 text-center">
    <text class="text-green-500">
      我的页面
    </text>
  </view>
  <!-- #endif -->
</template>
