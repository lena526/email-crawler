import { createRouter, createWebHistory } from 'vue-router';
import type { RouteRecordRaw } from 'vue-router';

const routes: RouteRecordRaw[] = [
  {
    path: '/',
    name: 'Home',
    component: () => import('../views/HomeView.vue'),
  },
  {
    path: '/emails',
    name: 'Emails',
    component: () => import('../views/EmailListView.vue'),
  },
  {
    path: '/emails/:id',
    name: 'EmailDetail',
    component: () => import('../views/EmailDetailView.vue'),
  },
  {
    path: '/emails/create',
    name: 'CreateEmail',
    component: () => import('../views/EmailFormView.vue'),
  },
  {
    path: '/emails/edit/:id',
    name: 'EditEmail',
    component: () => import('../views/EmailFormView.vue'),
  },
  {
    path: '/search',
    name: 'Search',
    component: () => import('../views/SearchView.vue'),
  },
];

const router = createRouter({
  history: createWebHistory(),
  routes,
});

export default router;
