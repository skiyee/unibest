import { tabBar } from './tabbar/config'
import { wotEasycom } from './wot.config'

export default {
  globalStyle: {
    navigationStyle: 'default',
    navigationBarTitleText: 'unibest',
    navigationBarBackgroundColor: '#f8f8f8',
    navigationBarTextStyle: 'black',
    backgroundColor: '#FFFFFF',
  },
  easycom: {
    autoscan: true,
    custom: {
      '^fg-(.*)': '@/components/fg-$1/fg-$1.uvue',
      ...wotEasycom,
    },
  },
  // Add subpackages as { root: 'pages-demo', pages: [] }; preparation scans .uvue pages.
  subPackages: [],
  tabBar,
}
