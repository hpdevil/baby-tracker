import { createApp } from 'vue'
import { createPinia } from 'pinia'
import {
  Button,
  Dialog,
  Field,
  Popup,
  Radio,
  RadioGroup,
  Tabbar,
  TabbarItem,
  Toast,
  SwipeCell,
  TimePicker,
  DatePicker,
  PickerGroup,
  Swipe,
  SwipeItem,
  Loading,
  Slider,
  PullRefresh,
  Calendar,
  setToastDefaultOptions,
} from 'vant'
import 'vant/lib/index.css'
import '@vant/touch-emulator'

import App from './App.vue'
import router from './router'
import { useAuthStore } from './stores/auth'
import { applyNativeSafePad } from './lib/nativeChrome'
import './style.css'

applyNativeSafePad()

const app = createApp(App)
const pinia = createPinia()

app.use(pinia)
// 必须在 router 启动前恢复登录态，否则路由守卫和 API 请求都会缺少认证信息
const authStore = useAuthStore()
authStore.loadFromStorage()
authStore.refreshAgeDays()
// 跨日打开页面时刷新天数
if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') authStore.refreshAgeDays()
  })
}
app.use(router)
app.use(Button)
app.use(Field)
app.use(Popup)
app.use(Radio)
app.use(RadioGroup)
app.use(Tabbar)
app.use(TabbarItem)
app.use(Toast)
app.use(Dialog)
app.use(SwipeCell)

setToastDefaultOptions({
  duration: 2200,
  forbidClick: false,
  overlay: false,
  position: 'top',
  className: 'app-toast',
})
setToastDefaultOptions('fail', { className: 'app-toast app-toast--fail', forbidClick: false })
setToastDefaultOptions('success', { className: 'app-toast app-toast--success', forbidClick: false })
setToastDefaultOptions('loading', { forbidClick: true, position: 'middle' })

function clearStaleToastLock() {
  if (document.querySelector('.van-toast')) return
  document.body.classList.remove('van-toast--unclickable')
}
document.addEventListener('touchend', clearStaleToastLock, { passive: true })
document.addEventListener('pointerup', clearStaleToastLock, { passive: true })
app.use(TimePicker)
app.use(DatePicker)
app.use(PickerGroup)
app.use(Swipe)
app.use(SwipeItem)
app.use(Loading)
app.use(Slider)
app.use(PullRefresh)
app.use(Calendar)

app.mount('#app')
