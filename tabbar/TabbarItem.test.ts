import type { CustomTabBarItem } from './types'
import { defineComponent, h } from 'vue'
import { mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import TabbarItem from './TabbarItem.uvue'

vi.mock('@wot-ui/x/components/wd-icon/wd-icon.vue', () => ({
  default: defineComponent({
    name: 'WdIcon',
    props: {
      name: { type: String, required: true },
      size: { type: [String, Number], default: undefined },
      color: { type: String, default: undefined },
    },
    setup(props) {
      return () => h('view', {
        'data-testid': 'wd-icon',
        'data-name': props.name,
        'data-size': String(props.size ?? ''),
        'data-color': props.color ?? '',
      })
    },
  }),
}))

// mock tabbar store，避免 uni.getStorageSync 在模块加载时执行
vi.mock('./store', () => ({
  tabbarStore: { curIdx: 0 },
}))

const baseItem: CustomTabBarItem = {
  text: '首页',
  pagePath: 'pages/index/index',
  iconType: 'unocss',
  icon: 'i-carbon-home',
}

describe('tabbarItem', () => {
  let wrapper: ReturnType<typeof mount>

  afterEach(() => {
    wrapper?.unmount()
  })

  it('渲染 text 文本', () => {
    wrapper = mount(TabbarItem, {
      props: { item: baseItem, index: 0 },
    })
    expect(wrapper.text()).toContain('首页')
  })

  it('isBulge=true 时不渲染文本', () => {
    wrapper = mount(TabbarItem, {
      props: { item: baseItem, index: 0, isBulge: true },
    })
    expect(wrapper.text()).not.toContain('首页')
  })

  it('iconType=unocss 时渲染图标 class', () => {
    wrapper = mount(TabbarItem, {
      props: { item: baseItem, index: 0 },
    })
    expect(wrapper.html()).toContain('i-carbon-home')
  })

  it('iconType=uiLib 时渲染 Wot UI X 图标并传递名称和颜色', () => {
    const item: CustomTabBarItem = { ...baseItem, iconType: 'uiLib', icon: 'home' }
    wrapper = mount(TabbarItem, {
      props: { item, index: 0, color: '#0957DE' },
    })
    const icon = wrapper.find('[data-testid="wd-icon"]')
    expect(icon.exists()).toBe(true)
    expect(icon.attributes('data-name')).toBe('home')
    expect(icon.attributes('data-size')).toBe('20')
    expect(icon.attributes('data-color')).toBe('#0957DE')
  })

  it('uiLib 鼓包图标使用放大尺寸', () => {
    const item: CustomTabBarItem = { ...baseItem, iconType: 'uiLib', icon: 'home' }
    wrapper = mount(TabbarItem, {
      props: { item, index: 0, isBulge: true },
    })
    expect(wrapper.find('[data-testid="wd-icon"]').attributes('data-size')).toBe('80')
  })

  it('badge=dot 时渲染小红点（包含 rounded-full 样式）', () => {
    const item: CustomTabBarItem = { ...baseItem, badge: 'dot' }
    wrapper = mount(TabbarItem, {
      props: { item, index: 0 },
    })
    expect(wrapper.html()).toContain('rounded-full')
  })

  it('badge 为数字时渲染数字角标', () => {
    const item: CustomTabBarItem = { ...baseItem, badge: 5 }
    wrapper = mount(TabbarItem, {
      props: { item, index: 0 },
    })
    expect(wrapper.text()).toContain('5')
  })

  it('badge > 99 时显示 99+', () => {
    const item: CustomTabBarItem = { ...baseItem, badge: 100 }
    wrapper = mount(TabbarItem, {
      props: { item, index: 0 },
    })
    expect(wrapper.text()).toContain('99+')
  })
})
