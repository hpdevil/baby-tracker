import { createRouter, createWebHistory } from 'vue-router'
import { useAuthStore } from '../stores/auth'
import { defaultHomeRouteName } from '../lib/simpleHomePrefer'

const routes = [
  {
    path: '/login',
    name: 'login',
    component: () => import('../views/LoginView.vue'),
    meta: { guest: true },
  },
  {
    path: '/q/:token/:action',
    name: 'quick-nfc',
    component: () => import('../views/QuickNfcView.vue'),
    meta: { public: true },
  },
  {
    path: '/admin',
    name: 'admin',
    component: () => import('../views/AdminView.vue'),
    meta: { public: true },
  },
  {
    path: '/night',
    name: 'night',
    component: () => import('../views/NightView.vue'),
    meta: { requiresAuth: true },
  },
  {
    path: '/export',
    name: 'export',
    component: () => import('../views/ExportView.vue'),
    meta: { requiresAuth: true },
  },
  {
    path: '/medicine-plans',
    name: 'medicine-plans',
    component: () => import('../views/MedicinePlansView.vue'),
    meta: { requiresAuth: true },
  },
  {
    path: '/',
    component: () => import('../layouts/MainLayout.vue'),
    meta: { requiresAuth: true },
    children: [
      { path: '', name: 'home', component: () => import('../views/HomeView.vue') },
      { path: 'timeline', name: 'timeline', component: () => import('../views/TimelineView.vue') },
      { path: 'milk-plan', name: 'milk-plan', component: () => import('../views/MilkPlanView.vue') },
      { path: 'vault', name: 'vault', component: () => import('../views/VaultView.vue') },
      { path: 'diet', redirect: { name: 'milk-plan' } },
      { path: 'stats', name: 'stats', component: () => import('../views/StatsView.vue') },
      { path: 'tips', name: 'tips', component: () => import('../views/TipsView.vue') },
      { path: 'manage', name: 'manage', component: () => import('../views/ManageView.vue') },
    ],
  },
]

const router = createRouter({
  history: createWebHistory(),
  routes,
})

router.beforeEach((to) => {
  if (to.meta.public) return true
  const auth = useAuthStore()
  if (to.meta.requiresAuth && !auth.isLoggedIn) {
    return { name: 'login' }
  }
  if (to.meta.guest && auth.isLoggedIn) {
    return { name: defaultHomeRouteName(auth.memberRole) }
  }
})

export default router
