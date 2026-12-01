import { createSSRApp } from 'vue'
import App from './App.uvue'
import store from './store'
import { routeInterceptor } from './router/interceptor'
// #ifndef VUE3-VAPOR
import { requestInterceptor } from './http/interceptor'
// #endif
// #ifndef APP
import 'virtual:uno.css'
// #endif

export function createApp() {
  const app = createSSRApp(App)
  app.use(store)
  app.use(routeInterceptor)
  // #ifndef VUE3-VAPOR
  app.use(requestInterceptor)
  // #endif
  return { app }
}
