import axios from 'axios';
import type { Email, EmailFormData, PaginatedResponse, SearchResponse } from '../types';

const api = axios.create({
  baseURL: '/api',
  timeout: 10000,
});

// 邮件 API 服务
export const emailApi = {
  // 获取邮件列表 (要求4: 可视化展现)
  async getAll(page = 1, limit = 10, sortBy = 'crawledAt', sortOrder = 'desc'): Promise<PaginatedResponse<Email>> {
    const response = await api.get('/emails', { params: { page, limit, sortBy, sortOrder } });
    return response.data;
  },

  // 获取单个邮件
  async getById(id: string): Promise<{ success: boolean; data: Email }> {
    const response = await api.get(`/emails/${id}`);
    return response.data;
  },

  // 创建邮件 (要求5: 增)
  async create(data: EmailFormData): Promise<{ success: boolean; data: Email }> {
    const formData = new FormData();
    
    Object.entries(data).forEach(([key, value]) => {
      if (key === 'files' && value instanceof FileList) {
        Array.from(value).forEach(file => formData.append('files', file));
      } else if (value !== undefined && value !== null) {
        formData.append(key, String(value));
      }
    });

    const response = await api.post('/emails', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return response.data;
  },

  // 更新邮件 (要求5: 改)
  async update(id: string, data: Partial<EmailFormData>): Promise<{ success: boolean; data: Email }> {
    const formData = new FormData();
    
    Object.entries(data).forEach(([key, value]) => {
      if (key === 'files' && value instanceof FileList) {
        Array.from(value).forEach(file => formData.append('files', file));
      } else if (value !== undefined && value !== null) {
        formData.append(key, String(value));
      }
    });

    const response = await api.put(`/emails/${id}`, formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return response.data;
  },

  // 删除邮件 (要求5: 删)
  async delete(id: string): Promise<{ success: boolean; message: string }> {
    const response = await api.delete(`/emails/${id}`);
    return response.data;
  },

  // 搜索邮件 (要求6: 全文检索)
  async search(keyword: string): Promise<SearchResponse> {
    const response = await api.get('/emails/search', { params: { q: keyword } });
    return response.data;
  },

  // OCR 识别 (要求7: 图像文字识别)
  async ocr(id: string): Promise<{ success: boolean; data: { ocrText: string } }> {
    const response = await api.post(`/emails/ocr/${id}`);
    return response.data;
  },
};

export default api;
