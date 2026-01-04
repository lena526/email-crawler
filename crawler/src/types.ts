// 爬虫配置接口
export interface CrawlerConfig {
  emailUrl: string;
  username: string;
  password: string;
  headless?: boolean;
}

// 附件信息接口
export interface AttachmentInfo {
  name: string;
  path: string;
  size: number;
  mimeType?: string;
}

// 邮件数据接口
export interface EmailData {
  subject: string;
  from: string;
  to: string;
  date: Date;
  content: string;
  htmlContent?: string;
  images: string[];
  attachments: AttachmentInfo[];
  ocrText?: string;
  crawledAt: Date;
}

// 爬取结果接口
export interface CrawlResult {
  success: boolean;
  emails: EmailData[];
  errors: string[];
}
