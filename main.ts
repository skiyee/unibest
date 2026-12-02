import { createSSRApp } from 'vue'
import App from './App.uvue'
import { routeInterceptor } from './router/interceptor'
// Native Vapor does not support global request interceptors. The request
// wrapper still applies the same URL/token helper at the request boundary.
// #ifndef VUE3-VAPOR
import { requestInterceptor } from './http/interceptor'
// #endif

import store from './store'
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

  return {
    app,
  }
}
