<script setup lang="ts">
import type { CustomTabBarItem } from './types'
import { tabbarStore } from './store'

defineOptions({
  // #ifdef VUE3-VAPOR
  styleIsolation: 'app',
  // #endif
})

defineProps<{
  item: CustomTabBarItem
  index: number
  color?: string
  isBulge?: boolean
}>()

function getImageByIndex(index: number, item: CustomTabBarItem) {
  if (!item.iconActive) {
    console.warn('image 模式下，需要配置 iconActive (高亮时的图片），否则无法切换高亮图片')
    return item.icon
  }
  return tabbarStore.curIdx === index ? item.iconActive : item.icon
}

function getVaporIconByIndex(index: number, item: CustomTabBarItem) {
  const staticIcons: Record<string, [string, string]> = {
    'i-carbon-home': ['/static/tabbar/home.png', '/static/tabbar/homeHL.png'],
    'i-carbon-menu': ['/static/tabbar/example.png', '/static/tabbar/exampleHL.png'],
    'i-carbon-user': ['/static/tabbar/personal.png', '/static/tabbar/personalHL.png'],
  }
  const paths = staticIcons[item.icon]
  if (!paths) {
    return ''
  }
  return tabbarStore.curIdx === index ? paths[1] : paths[0]
}
</script>

<template>
  <view class="flex flex-col items-center justify-center">
    <template v-if="item.iconType === 'uiLib'">
      <!-- TODO: 以下内容请根据选择的UI库自行替换 -->
      <!-- 如：<wd-icon name="home" /> (https://wot-design-uni.cn/component/icon.html) -->
      <!-- 如：<uv-icon name="home" /> (https://www.uvui.cn/components/icon.html) -->
      <!-- 如：<sar-icon name="image" /> (https://sard.wzt.zone/sard-uniapp-docs/components/icon)(sar没有home图标^_^) -->
      <!-- <wd-icon :name="item.icon" size="20" /> -->
    </template>
    <template v-if="item.iconType === 'unocss' || item.iconType === 'iconfont'">
      <!-- #ifdef VUE3-VAPOR -->
      <image :src="getVaporIconByIndex(index, item)" mode="scaleToFill" :class="isBulge ? 'h-20 w-20' : 'h-6 w-6'" />
      <!-- #endif -->
      <!-- #ifndef VUE3-VAPOR -->
      <view :class="[item.icon, isBulge ? 'text-80px' : 'text-20px']" />
      <!-- #endif -->
    </template>
    <template v-if="item.iconType === 'image'">
      <image :src="getImageByIndex(index, item)" mode="scaleToFill" :class="isBulge ? 'h-80px w-80px' : 'h-24px w-24px'" />
    </template>
    <text v-if="!isBulge" class="mt-2px text-12px" :style="{ color }">
      {{ item.text }}
    </text>
    <!-- 角标显示 -->
    <view v-if="item.badge">
      <template v-if="item.badge === 'dot'">
        <view class="absolute right-0 top-0 h-2 w-2 rounded-full bg-badge" />
      </template>
      <view v-else class="absolute top-0 box-border h-5 min-w-5 flex items-center justify-center rounded-full bg-badge px-1 -right-3">
        <text class="text-center text-xs text-white">
          {{ item.badge > 99 ? '99+' : item.badge }}
        </text>
      </view>
    </view>
  </view>
</template>
