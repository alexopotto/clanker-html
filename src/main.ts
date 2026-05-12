import { createApp } from 'vue'
import App from './App.vue'
import router from './router'
import { initShiki } from './lib/shiki'
import './styles/global.css'

initShiki()

createApp(App).use(router).mount('#app')
