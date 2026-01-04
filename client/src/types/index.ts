// 附件类型
export interface Attachment {
  name: string;
  path: string;
  size: number;
  mimeType?: string;
}

// 邮件类型
export interface Email {
  _id: string;
  subject: string;
  from: string;
  to: string;
  date: string;
  content: string;
  htmlContent?: string;
  images: string[];
  attachments: Attachment[];
  ocrText?: string;
  crawledAt: string;
  createdAt: string;
  updatedAt: string;
}

// 邮件表单数据
export interface EmailFormData {
  subject: string;
  from: string;
  to: string;
  date: string;
  content: string;
  files?: FileList;
}

// 分页响应
export interface PaginatedResponse<T> {
  success: boolean;
  data: T[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

// 搜索响应
export interface SearchResponse {
  success: boolean;
  data: Email[];
  keyword: string;
}
