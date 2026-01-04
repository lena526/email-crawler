<template>
  <div class="space-y-6">
    <div class="flex justify-between items-center">
      <h1 class="text-2xl font-bold text-gray-800">邮件列表</h1>
      <div class="flex space-x-3">
        <button
          v-if="selectedEmails.length > 0"
          @click="batchDelete"
          class="px-4 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 transition"
        >
          批量删除 ({{ selectedEmails.length }})
        </button>
        <router-link 
          to="/emails/create" 
          class="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition"
        >
          新建邮件
        </router-link>
      </div>
    </div>

    <!-- 加载状态 -->
    <div v-if="loading" class="text-center py-8">
      <div class="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mx-auto"></div>
      <p class="mt-4 text-gray-600">加载中...</p>
    </div>

    <!-- 邮件列表 -->
    <div v-else-if="emails.length > 0" class="bg-white rounded-lg shadow-md overflow-hidden">
      <div 
        v-for="email in emails" 
        :key="email._id" 
        class="border-b last:border-b-0 hover:bg-gray-50 transition"
      >
        <div class="p-4 flex items-start space-x-3">
          <!-- 复选框 -->
          <input
            type="checkbox"
            :value="email._id"
            v-model="selectedEmails"
            class="mt-1 h-4 w-4 text-blue-600 focus:ring-blue-500 border-gray-300 rounded"
          />
          
          <!-- 邮件内容 -->
          <router-link :to="`/emails/${email._id}`" class="flex-1 block">
            <div class="flex justify-between items-start">
              <div class="flex-1">
                <h3 class="text-lg font-semibold text-gray-800 mb-1">{{ email.subject }}</h3>
                <p class="text-sm text-gray-600 mb-2">
                  <span class="font-medium">发件人:</span> {{ email.from }}
                </p>
                <p class="text-sm text-gray-500 line-clamp-2">{{ email.content }}</p>
                <p class="text-xs text-gray-400 mt-1">
                  爬取时间: {{ formatDate(email.crawledAt) }}
                </p>
              </div>
              <div class="text-right ml-4">
                <p class="text-sm text-gray-500">{{ formatDate(email.date) }}</p>
                <div class="flex items-center space-x-2 mt-2">
                  <span v-if="email.images.length > 0" class="text-xs bg-green-100 text-green-800 px-2 py-1 rounded">
                    {{ email.images.length }} 图片
                  </span>
                  <span v-if="email.attachments.length > 0" class="text-xs bg-blue-100 text-blue-800 px-2 py-1 rounded">
                    {{ email.attachments.length }} 附件
                  </span>
                </div>
              </div>
            </div>
          </router-link>
          
          <!-- 操作按钮 -->
          <div class="flex flex-col space-y-1">
            <router-link
              :to="`/emails/edit/${email._id}`"
              class="px-2 py-1 text-xs bg-blue-100 text-blue-700 rounded hover:bg-blue-200 transition"
            >
              编辑
            </router-link>
            <button
              @click="deleteEmail(email._id)"
              class="px-2 py-1 text-xs bg-red-100 text-red-700 rounded hover:bg-red-200 transition"
            >
              删除
            </button>
          </div>
        </div>
      </div>
    </div>

    <!-- 空状态 -->
    <div v-else class="bg-white rounded-lg shadow-md p-8 text-center">
      <svg class="w-16 h-16 text-gray-400 mx-auto mb-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
      </svg>
      <p class="text-gray-600">暂无邮件数据</p>
      <router-link 
        to="/emails/create" 
        class="inline-block mt-4 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700"
      >
        创建第一封邮件
      </router-link>
    </div>

    <!-- 分页 -->
    <div v-if="pagination.totalPages > 1" class="flex justify-center space-x-2">
      <button 
        @click="loadEmails(pagination.page - 1)"
        :disabled="pagination.page <= 1"
        class="px-4 py-2 bg-white border rounded-lg disabled:opacity-50 disabled:cursor-not-allowed hover:bg-gray-50"
      >
        上一页
      </button>
      <span class="px-4 py-2 text-gray-600">
        {{ pagination.page }} / {{ pagination.totalPages }}
      </span>
      <button 
        @click="loadEmails(pagination.page + 1)"
        :disabled="pagination.page >= pagination.totalPages"
        class="px-4 py-2 bg-white border rounded-lg disabled:opacity-50 disabled:cursor-not-allowed hover:bg-gray-50"
      >
        下一页
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted } from 'vue';
import { emailApi } from '../services/api';
import type { Email } from '../types';

const emails = ref<Email[]>([]);
const loading = ref(true);
const selectedEmails = ref<string[]>([]);
const pagination = ref({
  page: 1,
  limit: 10,
  total: 0,
  totalPages: 0,
});

const formatDate = (dateStr: string) => {
  const date = new Date(dateStr);
  return date.toLocaleDateString('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
};

const loadEmails = async (page = 1) => {
  loading.value = true;
  try {
    // 按爬取时间倒序排列
    const response = await emailApi.getAll(page, pagination.value.limit, 'crawledAt', 'desc');
    if (response.success) {
      emails.value = response.data;
      pagination.value = response.pagination;
    }
  } catch (error) {
    console.error('加载邮件失败:', error);
  } finally {
    loading.value = false;
  }
};

// 删除单个邮件
const deleteEmail = async (emailId: string) => {
  if (!confirm('确定要删除这封邮件吗？')) {
    return;
  }
  
  try {
    const response = await emailApi.delete(emailId);
    if (response.success) {
      // 从列表中移除已删除的邮件
      emails.value = emails.value.filter(email => email._id !== emailId);
      // 如果选中列表中有这个邮件，也要移除
      selectedEmails.value = selectedEmails.value.filter(id => id !== emailId);
    } else {
      alert('删除失败: ' + response.message);
    }
  } catch (error) {
    console.error('删除邮件失败:', error);
    alert('删除失败，请重试');
  }
};

// 批量删除邮件
const batchDelete = async () => {
  if (selectedEmails.value.length === 0) {
    return;
  }
  
  if (!confirm(`确定要删除选中的 ${selectedEmails.value.length} 封邮件吗？`)) {
    return;
  }
  
  try {
    const deletePromises = selectedEmails.value.map(emailId => emailApi.delete(emailId));
    await Promise.all(deletePromises);
    
    // 从列表中移除已删除的邮件
    emails.value = emails.value.filter(email => !selectedEmails.value.includes(email._id));
    selectedEmails.value = [];
    
    alert('批量删除成功');
  } catch (error) {
    console.error('批量删除失败:', error);
    alert('批量删除失败，请重试');
  }
};

onMounted(() => {
  loadEmails();
});
</script>
