<template>
  <div class="space-y-6">
    <h1 class="text-2xl font-bold text-gray-800">全文检索</h1>

    <!-- 搜索框 -->
    <div class="bg-white rounded-lg shadow-md p-6">
      <form @submit.prevent="handleSearch" class="flex space-x-4">
        <input 
          v-model="keyword"
          type="text"
          placeholder="输入关键词搜索邮件..."
          class="flex-1 px-4 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
        />
        <button 
          type="submit"
          :disabled="!keyword.trim() || searching"
          class="px-6 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {{ searching ? '搜索中...' : '搜索' }}
        </button>
      </form>
      <p class="mt-2 text-sm text-gray-500">
        支持搜索邮件主题、内容、发件人、OCR识别文字
      </p>
    </div>

    <!-- 搜索结果 -->
    <div v-if="hasSearched">
      <div class="flex items-center justify-between mb-4">
        <h2 class="text-lg font-semibold text-gray-800">
          搜索结果
          <span class="text-gray-500 font-normal">(共 {{ results.length }} 条)</span>
        </h2>
        <span v-if="searchKeyword" class="text-sm text-gray-500">
          关键词: "{{ searchKeyword }}"
        </span>
      </div>

      <!-- 结果列表 -->
      <div v-if="results.length > 0" class="bg-white rounded-lg shadow-md overflow-hidden">
        <div 
          v-for="email in results" 
          :key="email._id" 
          class="border-b last:border-b-0 hover:bg-gray-50 transition"
        >
          <router-link :to="`/emails/${email._id}`" class="block p-4">
            <div class="flex justify-between items-start">
              <div class="flex-1">
                <h3 
                  class="text-lg font-semibold text-gray-800 mb-1"
                  v-html="highlightKeyword(email.subject)"
                ></h3>
                <p class="text-sm text-gray-600 mb-2">
                  <span class="font-medium">发件人:</span> 
                  <span v-html="highlightKeyword(email.from)"></span>
                </p>
                <p 
                  class="text-sm text-gray-500 line-clamp-2"
                  v-html="highlightKeyword(email.content.substring(0, 200))"
                ></p>
              </div>
              <div class="text-right ml-4">
                <p class="text-sm text-gray-500">{{ formatDate(email.date) }}</p>
              </div>
            </div>
          </router-link>
        </div>
      </div>

      <!-- 无结果 -->
      <div v-else class="bg-white rounded-lg shadow-md p-8 text-center">
        <svg class="w-16 h-16 text-gray-400 mx-auto mb-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
        </svg>
        <p class="text-gray-600">未找到匹配的邮件</p>
        <p class="text-sm text-gray-500 mt-2">尝试使用其他关键词搜索</p>
      </div>
    </div>

    <!-- 搜索提示 -->
    <div v-else class="bg-white rounded-lg shadow-md p-8 text-center">
      <svg class="w-16 h-16 text-gray-400 mx-auto mb-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
      </svg>
      <p class="text-gray-600">输入关键词开始搜索</p>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue';
import { emailApi } from '../services/api';
import type { Email } from '../types';

const keyword = ref('');
const searchKeyword = ref('');
const results = ref<Email[]>([]);
const searching = ref(false);
const hasSearched = ref(false);

const formatDate = (dateStr: string) => {
  const date = new Date(dateStr);
  return date.toLocaleDateString('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
};

const highlightKeyword = (text: string) => {
  if (!searchKeyword.value || !text) return text;
  const regex = new RegExp(`(${searchKeyword.value})`, 'gi');
  return text.replace(regex, '<mark class="bg-yellow-200 px-1 rounded">$1</mark>');
};

const handleSearch = async () => {
  if (!keyword.value.trim()) return;
  
  searching.value = true;
  hasSearched.value = true;
  searchKeyword.value = keyword.value;
  
  try {
    const response = await emailApi.search(keyword.value);
    if (response.success) {
      results.value = response.data;
    }
  } catch (error) {
    console.error('搜索失败:', error);
    results.value = [];
  } finally {
    searching.value = false;
  }
};
</script>
