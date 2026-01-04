<template>
  <div class="space-y-6">
    <!-- 返回按钮 -->
    <router-link to="/emails" class="inline-flex items-center text-blue-600 hover:text-blue-800">
      <svg class="w-5 h-5 mr-1" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 19l-7-7 7-7" />
      </svg>
      返回列表
    </router-link>

    <!-- 加载状态 -->
    <div v-if="loading" class="text-center py-8">
      <div class="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mx-auto"></div>
    </div>

    <!-- 邮件详情 -->
    <div v-else-if="email" class="bg-white rounded-lg shadow-md">
      <!-- 邮件头部 -->
      <div class="p-6 border-b">
        <div class="flex justify-between items-start">
          <h1 class="text-2xl font-bold text-gray-800">{{ email.subject }}</h1>
          <div class="flex space-x-2">
            <router-link 
              :to="`/emails/edit/${email._id}`"
              class="px-3 py-1 bg-blue-100 text-blue-800 rounded hover:bg-blue-200"
            >
              编辑
            </router-link>
            <button 
              @click="handleDelete"
              class="px-3 py-1 bg-red-100 text-red-800 rounded hover:bg-red-200"
            >
              删除
            </button>
          </div>
        </div>
        
        <div class="mt-4 space-y-2 text-sm text-gray-600">
          <p><span class="font-medium">发件人:</span> {{ email.from }}</p>
          <p><span class="font-medium">收件人:</span> {{ email.to }}</p>
          <p><span class="font-medium">日期:</span> {{ formatDate(email.date) }}</p>
        </div>
      </div>

      <!-- 邮件内容 -->
      <div class="p-6 border-b">
        <h2 class="text-lg font-semibold text-gray-800 mb-3">邮件内容</h2>
        <div class="prose max-w-none text-gray-700 whitespace-pre-wrap">{{ email.content }}</div>
      </div>

      <!-- 图片 -->
      <div v-if="email.images.length > 0" class="p-6 border-b">
        <div class="flex justify-between items-center mb-3">
          <h2 class="text-lg font-semibold text-gray-800">图片 ({{ email.images.length }})</h2>
          <button 
            @click="handleOcr"
            :disabled="ocrLoading"
            class="px-3 py-1 bg-purple-100 text-purple-800 rounded hover:bg-purple-200 disabled:opacity-50"
          >
            {{ ocrLoading ? 'OCR识别中...' : 'OCR识别' }}
          </button>
        </div>
        <div class="space-y-4">
          <div v-for="(image, index) in email.images" :key="index" class="relative">
            <img 
              :src="getImageUrl(image)" 
              :alt="typeof image === 'object' ? (image.alt || `图片 ${index + 1}`) : `图片 ${index + 1}`"
              class="max-w-full h-auto rounded-lg border shadow-sm"
              @error="(e: Event) => { console.error('图片加载失败:', (e.target as HTMLImageElement).src); (e.target as HTMLImageElement).style.display = 'none'; }"
              @load="(e: Event) => console.log('图片加载成功:', (e.target as HTMLImageElement).src)"
            />
          </div>
        </div>
      </div>

      <!-- OCR 结果 -->
      <div v-if="email.ocrText" class="p-6 border-b bg-purple-50">
        <h2 class="text-lg font-semibold text-gray-800 mb-3">OCR 识别结果</h2>
        <div class="bg-white p-4 rounded-lg border whitespace-pre-wrap text-gray-700">
          {{ email.ocrText }}
        </div>
      </div>

      <!-- 附件 -->
      <div v-if="email.attachments && email.attachments.length > 0" class="p-6 border-t">
        <h2 class="text-lg font-semibold text-gray-800 mb-3 flex items-center">
          <svg class="w-5 h-5 mr-2 text-gray-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15.172 7l-6.586 6.586a2 2 0 102.828 2.828l6.414-6.586a4 4 0 00-5.656-5.656l-6.415 6.585a6 6 0 108.486 8.486L20.5 13" />
          </svg>
          附件 ({{ email.attachments.length }})
        </h2>
        <div class="space-y-2">
          <div 
            v-for="(attachment, index) in email.attachments" 
            :key="index"
            class="flex items-center justify-between p-4 bg-gray-50 rounded-lg hover:bg-gray-100 transition-colors"
          >
            <div class="flex items-center flex-1 min-w-0">
              <div class="w-10 h-10 rounded-lg flex items-center justify-center mr-3" :class="getFileIconClass(attachment.name)">
                <span class="text-xs font-bold text-white uppercase">{{ getFileExtension(attachment.name) }}</span>
              </div>
              <div class="flex-1 min-w-0">
                <p class="text-gray-800 font-medium truncate">{{ attachment.name }}</p>
                <p class="text-sm text-gray-500">{{ attachment.size || '未知大小' }}</p>
              </div>
            </div>
            <div class="flex items-center space-x-2 ml-4">
              <a 
                v-if="attachment.path"
                :href="attachment.path"
                :download="attachment.name"
                class="px-3 py-1.5 bg-blue-500 text-white text-sm rounded-lg hover:bg-blue-600 transition-colors flex items-center"
              >
                <svg class="w-4 h-4 mr-1" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                </svg>
                下载
              </a>
              <span v-else class="px-3 py-1.5 bg-gray-300 text-gray-600 text-sm rounded-lg">
                未下载
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- 未找到 -->
    <div v-else class="bg-white rounded-lg shadow-md p-8 text-center">
      <p class="text-gray-600">邮件不存在</p>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { emailApi } from '../services/api';
import type { Email } from '../types';

const route = useRoute();
const router = useRouter();
const email = ref<Email | null>(null);
const loading = ref(true);
const ocrLoading = ref(false);

const formatDate = (dateStr: string) => {
  const date = new Date(dateStr);
  return date.toLocaleDateString('zh-CN', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
};

const formatSize = (size: number | string | undefined) => {
  if (!size) return '';
  if (typeof size === 'string') return size; // 已经是格式化的字符串如 "1.3MB"
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  return `${(size / 1024 / 1024).toFixed(1)} MB`;
};

// 获取文件扩展名
const getFileExtension = (fileName: string) => {
  const ext = fileName.split('.').pop()?.toLowerCase() || '';
  return ext.length <= 4 ? ext : ext.substring(0, 4);
};

// 根据文件类型获取图标背景色
const getFileIconClass = (fileName: string) => {
  const ext = fileName.split('.').pop()?.toLowerCase() || '';
  const colorMap: Record<string, string> = {
    pdf: 'bg-red-500',
    doc: 'bg-blue-500',
    docx: 'bg-blue-500',
    xls: 'bg-green-500',
    xlsx: 'bg-green-500',
    ppt: 'bg-orange-500',
    pptx: 'bg-orange-500',
    zip: 'bg-yellow-600',
    rar: 'bg-yellow-600',
    '7z': 'bg-yellow-600',
    txt: 'bg-gray-500',
    csv: 'bg-green-600',
  };
  return colorMap[ext] || 'bg-gray-500';
};

const getImageUrl = (image: any) => {
  // 调试：打印图片数据
  console.log('图片数据:', image, '类型:', typeof image);
  
  // 支持图片对象或字符串
  const path = typeof image === 'string' ? image : (image?.src || image?.downloadUrl || '');
  console.log('提取的路径:', path);
  
  if (!path) {
    console.log('路径为空，返回空字符串');
    return '';
  }
  
  let finalUrl = '';
  
  // 如果已经是完整路径（以/uploads开头），直接返回
  if (path.startsWith('/uploads')) {
    finalUrl = path;
  }
  // 如果是http链接，直接返回
  else if (path.startsWith('http')) {
    finalUrl = path;
  }
  // 否则拼接路径
  else {
    finalUrl = `/uploads/images/${path.split('/').pop()}`;
  }
  
  console.log('最终图片URL:', finalUrl);
  return finalUrl;
};

const loadEmail = async () => {
  loading.value = true;
  try {
    const id = route.params.id as string;
    const response = await emailApi.getById(id);
    if (response.success) {
      email.value = response.data;
    }
  } catch (error) {
    console.error('加载邮件失败:', error);
  } finally {
    loading.value = false;
  }
};

const handleDelete = async () => {
  if (!email.value || !confirm('确定要删除这封邮件吗？')) return;
  
  try {
    await emailApi.delete(email.value._id);
    router.push('/emails');
  } catch (error) {
    console.error('删除失败:', error);
    alert('删除失败');
  }
};

const handleOcr = async () => {
  if (!email.value) return;
  
  ocrLoading.value = true;
  try {
    const response = await emailApi.ocr(email.value._id);
    if (response.success) {
      email.value.ocrText = response.data.ocrText;
      alert('OCR 识别完成');
    }
  } catch (error) {
    console.error('OCR 失败:', error);
    alert('OCR 识别失败');
  } finally {
    ocrLoading.value = false;
  }
};

onMounted(() => {
  loadEmail();
});
</script>
