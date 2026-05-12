import { createRouter, createWebHashHistory, type RouteRecordRaw } from 'vue-router'

const routes: RouteRecordRaw[] = [
  {
    path: '/',
    name: 'home',
    component: () => import('@/views/HomeView.vue'),
    meta: { title: 'Playground' },
  },
  {
    path: '/copilot-json',
    name: 'copilot-json',
    component: () => import('@/views/CopilotJsonView.vue'),
    meta: { title: 'Copilot JSON Viewer' },
  },
]

export const tools = [
  {
    name: 'Copilot JSON Viewer',
    to: '/copilot-json',
    blurb: 'Paste the NDJSON stream from `copilot -p ... --output-format json --stream on` and see what the CLI is actually doing.',
    status: 'ready' as const,
  },
  {
    name: 'Token Cost Calculator',
    to: '/token-cost',
    blurb: 'Drop in a prompt or token count, get the cost across model tiers. Coming soon.',
    status: 'planned' as const,
  },
]

const router = createRouter({
  history: createWebHashHistory(),
  routes,
})

router.afterEach((to) => {
  const title = (to.meta?.title as string | undefined) ?? 'Playground'
  document.title = `${title} · Playground`
})

export default router
