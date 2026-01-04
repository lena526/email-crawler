<template>
  <div class="space-y-8">
    <!-- 欢迎区域 -->
    <div class="bg-white rounded-lg shadow-md p-8 text-center">
      <h1 class="text-3xl font-bold text-gray-800 mb-4">欢迎使用邮件爬虫系统</h1>
      <p class="text-gray-600 mb-6">基于 TypeScript 全栈开发的邮件管理系统</p>
      <div class="flex justify-center space-x-4">
        <router-link 
          to="/emails" 
          class="px-6 py-3 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition"
        >
          查看邮件
        </router-link>
        <router-link 
          to="/search" 
          class="px-6 py-3 bg-gray-200 text-gray-700 rounded-lg hover:bg-gray-300 transition"
        >
          全文检索
        </router-link>
      </div>
    </div>

    <!-- 功能介绍 -->
    <div class="grid grid-cols-1 md:grid-cols-3 gap-6">
      <div class="bg-white rounded-lg shadow-md p-6">
        <div class="w-12 h-12 bg-blue-100 rounded-lg flex items-center justify-center mb-4">
          <svg class="w-6 h-6 text-blue-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
          </svg>
        </div>
        <h3 class="text-lg font-semibold text-gray-800 mb-2">爬虫采集</h3>
        <p class="text-gray-600 text-sm">使用 Puppeteer 自动登录邮箱，爬取邮件内容、图片和附件</p>
      </div>

      <div class="bg-white rounded-lg shadow-md p-6">
        <div class="w-12 h-12 bg-green-100 rounded-lg flex items-center justify-center mb-4">
          <svg class="w-6 h-6 text-green-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 7v10c0 2.21 3.582 4 8 4s8-1.79 8-4V7M4 7c0 2.21 3.582 4 8 4s8-1.79 8-4M4 7c0-2.21 3.582-4 8-4s8 1.79 8 4" />
          </svg>
        </div>
        <h3 class="text-lg font-semibold text-gray-800 mb-2">数据存储</h3>
        <p class="text-gray-600 text-sm">MongoDB 存储邮件数据，支持文本、图片、附件分类管理</p>
      </div>

      <div class="bg-white rounded-lg shadow-md p-6">
        <div class="w-12 h-12 bg-purple-100 rounded-lg flex items-center justify-center mb-4">
          <svg class="w-6 h-6 text-purple-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
          </svg>
        </div>
        <h3 class="text-lg font-semibold text-gray-800 mb-2">全文检索</h3>
        <p class="text-gray-600 text-sm">支持邮件主题、内容、发件人等多字段全文搜索</p>
      </div>
    </div>

    <!-- 技术栈 -->
    <div class="bg-white rounded-lg shadow-md p-6">
      <h2 class="text-xl font-bold text-gray-800 mb-4">技术栈</h2>
      <div class="flex flex-wrap gap-3">
        <span class="px-3 py-1 bg-blue-100 text-blue-800 rounded-full text-sm">TypeScript</span>
        <span class="px-3 py-1 bg-green-100 text-green-800 rounded-full text-sm">Vue 3</span>
        <span class="px-3 py-1 bg-yellow-100 text-yellow-800 rounded-full text-sm">Express.js</span>
        <span class="px-3 py-1 bg-purple-100 text-purple-800 rounded-full text-sm">MongoDB</span>
        <span class="px-3 py-1 bg-red-100 text-red-800 rounded-full text-sm">Puppeteer</span>
        <span class="px-3 py-1 bg-indigo-100 text-indigo-800 rounded-full text-sm">Tesseract.js</span>
        <span class="px-3 py-1 bg-pink-100 text-pink-800 rounded-full text-sm">TailwindCSS</span>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
</script>
