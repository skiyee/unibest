<script lang="ts" setup>
// #ifdef VUE3-VAPOR
defineOptions({
  styleIsolation: 'app',
})
// #endif

definePage({
  style: {
    navigationBarTitleText: '关于',
  },
})
</script>

<template>
  <!-- #ifdef VUE3-VAPOR -->
  <view class="mt-10 flex flex-row justify-center">
    <text class="text-center text-green-500">
      关于页面
    </text>
  </view>
  <!-- #endif -->
  <!-- #ifndef VUE3-VAPOR -->
  <view class="mt-10 text-center">
    <text class="text-green-500">
      关于页面
    </text>
  </view>
  <!-- #endif -->
</template>
