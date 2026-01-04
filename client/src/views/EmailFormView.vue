<template>
  <div class="space-y-6">
    <!-- 返回按钮 -->
    <router-link to="/emails" class="inline-flex items-center text-blue-600 hover:text-blue-800">
      <svg class="w-5 h-5 mr-1" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 19l-7-7 7-7" />
      </svg>
      返回列表
    </router-link>

    <div class="bg-white rounded-lg shadow-md p-6">
      <h1 class="text-2xl font-bold text-gray-800 mb-6">
        {{ isEdit ? '编辑邮件' : '新建邮件' }}
      </h1>

      <form @submit.prevent="handleSubmit" class="space-y-6">
        <!-- 主题 -->
        <div>
          <label class="block text-sm font-medium text-gray-700 mb-1">主题</label>
          <input 
            v-model="form.subject"
            type="text"
            required
            class="w-full px-4 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
            placeholder="请输入邮件主题"
          />
        </div>

        <!-- 发件人 -->
        <div>
          <label class="block text-sm font-medium text-gray-700 mb-1">发件人</label>
          <input 
            v-model="form.from"
            type="email"
            required
            class="w-full px-4 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
            placeholder="sender@example.com"
          />
        </div>

        <!-- 收件人 -->
        <div>
          <label class="block text-sm font-medium text-gray-700 mb-1">收件人</label>
          <input 
            v-model="form.to"
            type="email"
            required
            class="w-full px-4 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
            placeholder="receiver@example.com"
          />
        </div>

        <!-- 日期 -->
        <div>
          <label class="block text-sm font-medium text-gray-700 mb-1">日期</label>
          <input 
            v-model="form.date"
            type="datetime-local"
            required
            class="w-full px-4 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
          />
        </div>

        <!-- 内容 -->
        <div>
          <label class="block text-sm font-medium text-gray-700 mb-1">邮件内容</label>
          <textarea 
            v-model="form.content"
            rows="6"
            class="w-full px-4 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
            placeholder="请输入邮件内容..."
          ></textarea>
        </div>

        <!-- 文件上传 -->
        <div>
          <label class="block text-sm font-medium text-gray-700 mb-1">上传文件（图片/附件）</label>
          <input 
            type="file"
            multiple
            @change="handleFileChange"
            class="w-full px-4 py-2 border rounded-lg"
          />
          <p class="mt-1 text-sm text-gray-500">支持图片和附件，可多选</p>
        </div>

        <!-- 已选文件预览 -->
        <div v-if="selectedFiles.length > 0">
          <label class="block text-sm font-medium text-gray-700 mb-2">已选文件</label>
          <div class="flex flex-wrap gap-2">
            <span 
              v-for="(file, index) in selectedFiles" 
              :key="index"
              class="px-3 py-1 bg-gray-100 rounded-full text-sm flex items-center"
            >
              {{ file.name }}
              <button 
                type="button"
                @click="removeFile(index)"
                class="ml-2 text-red-500 hover:text-red-700"
              >
                ×
              </button>
            </span>
          </div>
        </div>

        <!-- 提交按钮 -->
        <div class="flex space-x-4">
          <button 
            type="submit"
            :disabled="submitting"
            class="px-6 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {{ submitting ? '提交中...' : (isEdit ? '保存修改' : '创建邮件') }}
          </button>
          <router-link 
            to="/emails"
            class="px-6 py-2 bg-gray-200 text-gray-700 rounded-lg hover:bg-gray-300"
          >
            取消
          </router-link>
        </div>
      </form>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { emailApi } from '../services/api';

const route = useRoute();
const router = useRouter();

const isEdit = computed(() => !!route.params.id);
const submitting = ref(false);
const selectedFiles = ref<File[]>([]);

const form = ref({
  subject: '',
  from: '',
  to: '',
  date: new Date().toISOString().slice(0, 16),
  content: '',
});

const handleFileChange = (event: Event) => {
  const target = event.target as HTMLInputElement;
  if (target.files) {
    selectedFiles.value = [...selectedFiles.value, ...Array.from(target.files)];
  }
};

const removeFile = (index: number) => {
  selectedFiles.value.splice(index, 1);
};

const handleSubmit = async () => {
  submitting.value = true;
  
  try {
    const formData: any = { ...form.value };
    
    if (selectedFiles.value.length > 0) {
      const dataTransfer = new DataTransfer();
      selectedFiles.value.forEach(file => dataTransfer.items.add(file));
      formData.files = dataTransfer.files;
    }

    if (isEdit.value) {
      await emailApi.update(route.params.id as string, formData);
    } else {
      await emailApi.create(formData);
    }
    
    router.push('/emails');
  } catch (error) {
    console.error('提交失败:', error);
    alert('提交失败，请重试');
  } finally {
    submitting.value = false;
  }
};

const loadEmail = async () => {
  if (!isEdit.value) return;
  
  try {
    const response = await emailApi.getById(route.params.id as string);
    if (response.success) {
      const email = response.data;
      form.value = {
        subject: email.subject,
        from: email.from,
        to: email.to,
        date: new Date(email.date).toISOString().slice(0, 16),
        content: email.content,
      };
    }
  } catch (error) {
    console.error('加载邮件失败:', error);
  }
};

onMounted(() => {
  loadEmail();
});
</script>
