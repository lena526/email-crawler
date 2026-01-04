import mongoose, { Document, Schema } from 'mongoose';

// 图片接口
export interface IImage {
  src: string;
  alt?: string;
  title?: string;
  width?: number;
  height?: number;
  type?: string;
}

// 附件接口
export interface IAttachment {
  name: string;
  path?: string;
  size?: string;  // 改为string类型，如 "1.3MB"
  mimeType?: string;
  downloadUrl?: string;
  hasAttachment?: boolean;
}

// 邮件接口
export interface IEmail extends Document {
  subject: string;
  from: string;
  to: string;
  date: Date;
  content: string;
  htmlContent?: string;
  images: IImage[];
  attachments: IAttachment[];
  ocrText?: string;
  crawledAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

// 图片 Schema
const ImageSchema = new Schema<IImage>({
  src: { type: String, required: true },
  alt: { type: String },
  title: { type: String },
  width: { type: Number },
  height: { type: Number },
  type: { type: String },
});

// 附件 Schema
const AttachmentSchema = new Schema<IAttachment>({
  name: { type: String, required: true },
  path: { type: String },
  size: { type: String },  // 改为String类型，存储如 "1.3MB" 格式
  mimeType: { type: String },
  downloadUrl: { type: String },
  hasAttachment: { type: Boolean },
});

// 邮件 Schema
const EmailSchema = new Schema<IEmail>(
  {
    subject: { type: String, required: true, index: true },
    from: { type: String, required: true, index: true },
    to: { type: String, required: true },
    date: { type: Date, required: true },
    content: { type: String, default: '' },
    htmlContent: { type: String },
    images: [ImageSchema],
    attachments: [AttachmentSchema],
    ocrText: { type: String },
    crawledAt: { type: Date, default: Date.now },
  },
  {
    timestamps: true,
  }
);

// 创建全文索引 (要求6: 全文检索)
EmailSchema.index({
  subject: 'text',
  content: 'text',
  from: 'text',
  ocrText: 'text',
});

export const Email = mongoose.model<IEmail>('Email', EmailSchema);
