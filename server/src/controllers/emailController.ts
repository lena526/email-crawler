import { Request, Response } from 'express';
import { Email, IEmail } from '../models/Email';
import { OcrService } from '../services/ocrService';
import fs from 'fs';

// 获取所有邮件
export const getAllEmails = async (req: Request, res: Response): Promise<void> => {
  try {
    const page = parseInt(req.query.page as string) || 1;
    const limit = parseInt(req.query.limit as string) || 10;
    const sortBy = req.query.sortBy as string || 'crawledAt';
    const sortOrder = req.query.sortOrder as string || 'desc';
    const skip = (page - 1) * limit;

    // 构建排序对象
    const sortObj: any = {};
    sortObj[sortBy] = sortOrder === 'desc' ? -1 : 1;

    const emails = await Email.find()
      .sort(sortObj)
      .skip(skip)
      .limit(limit);

    const total = await Email.countDocuments();

    res.json({
      success: true,
      data: emails,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    res.status(500).json({ success: false, error: '获取邮件列表失败' });
  }
};

// 获取单个邮件
export const getEmailById = async (req: Request, res: Response): Promise<void> => {
  try {
    const email = await Email.findById(req.params.id);
    if (!email) {
      res.status(404).json({ success: false, error: '邮件不存在' });
      return;
    }
    res.json({ success: true, data: email });
  } catch (error) {
    res.status(500).json({ success: false, error: '获取邮件失败' });
  }
};

// 创建邮件 
export const createEmail = async (req: Request, res: Response): Promise<void> => {
  try {
    const emailData = req.body;
    const files = req.files as Express.Multer.File[];

    // 处理上传的文件
    if (files && files.length > 0) {
      const images: string[] = [];
      const attachments: { name: string; path: string; size: number; mimeType: string }[] = [];

      files.forEach(file => {
        if (file.mimetype.startsWith('image/')) {
          images.push(file.path);
        } else {
          attachments.push({
            name: file.originalname,
            path: file.path,
            size: file.size,
            mimeType: file.mimetype,
          });
        }
      });

      emailData.images = [...(emailData.images || []), ...images];
      emailData.attachments = [...(emailData.attachments || []), ...attachments];
    }

    const email = new Email(emailData);
    await email.save();

    res.status(201).json({ success: true, data: email });
  } catch (error) {
    res.status(500).json({ success: false, error: '创建邮件失败' });
  }
};

// 更新邮件 
export const updateEmail = async (req: Request, res: Response): Promise<void> => {
  try {
    const emailData = req.body;
    const files = req.files as Express.Multer.File[];

    // 处理新上传的文件
    if (files && files.length > 0) {
      const images: string[] = [];
      const attachments: { name: string; path: string; size: number; mimeType: string }[] = [];

      files.forEach(file => {
        if (file.mimetype.startsWith('image/')) {
          images.push(file.path);
        } else {
          attachments.push({
            name: file.originalname,
            path: file.path,
            size: file.size,
            mimeType: file.mimetype,
          });
        }
      });

      // 追加新文件到现有列表
      if (images.length > 0) {
        emailData.$push = { ...emailData.$push, images: { $each: images } };
      }
      if (attachments.length > 0) {
        emailData.$push = { ...emailData.$push, attachments: { $each: attachments } };
      }
    }

    const email = await Email.findByIdAndUpdate(req.params.id, emailData, { new: true });

    if (!email) {
      res.status(404).json({ success: false, error: '邮件不存在' });
      return;
    }

    res.json({ success: true, data: email });
  } catch (error) {
    res.status(500).json({ success: false, error: '更新邮件失败' });
  }
};

// 删除邮件 
export const deleteEmail = async (req: Request, res: Response): Promise<void> => {
  try {
    const email = await Email.findById(req.params.id);

    if (!email) {
      res.status(404).json({ success: false, error: '邮件不存在' });
      return;
    }

    // 删除关联的图片文件
    email.images.forEach(image => {
      const imagePath = image.src;
      if (imagePath && !imagePath.startsWith('http') && fs.existsSync(imagePath)) {
        fs.unlinkSync(imagePath);
      }
    });

    // 删除关联的附件文件
    email.attachments.forEach(attachment => {
      if (fs.existsSync(attachment.path)) {
        fs.unlinkSync(attachment.path);
      }
    });

    await Email.findByIdAndDelete(req.params.id);

    res.json({ success: true, message: '邮件已删除' });
  } catch (error) {
    res.status(500).json({ success: false, error: '删除邮件失败' });
  }
};

// 搜索邮件 - 使用正则表达式支持中文搜索
export const searchEmails = async (req: Request, res: Response): Promise<void> => {
  try {
    const keyword = req.query.q as string;

    if (!keyword) {
      res.status(400).json({ success: false, error: '请提供搜索关键词' });
      return;
    }

    // 使用正则表达式进行模糊搜索，支持中文
    const regex = new RegExp(keyword, 'i');
    const emails = await Email.find({
      $or: [
        { subject: regex },
        { content: regex },
        { from: regex },
        { ocrText: regex },
      ]
    }).sort({ crawledAt: -1 });

    res.json({ success: true, data: emails, keyword });
  } catch (error) {
    console.error('搜索失败:', error);
    res.status(500).json({ success: false, error: '搜索失败' });
  }
};

// OCR 图像识别 
export const ocrImage = async (req: Request, res: Response): Promise<void> => {
  try {
    const email = await Email.findById(req.params.id);

    if (!email) {
      res.status(404).json({ success: false, error: '邮件不存在' });
      return;
    }

    if (email.images.length === 0) {
      res.status(400).json({ success: false, error: '该邮件没有图片' });
      return;
    }

    // 对所有图片进行 OCR
    const ocrResults: string[] = [];
    for (const image of email.images) {
      const imagePath = image.src;
      if (imagePath && !imagePath.startsWith('http') && fs.existsSync(imagePath)) {
        const text = await OcrService.recognize(imagePath);
        ocrResults.push(text);
      }
    }

    // 更新邮件的 OCR 文本
    const ocrText = ocrResults.join('\n\n');
    email.ocrText = ocrText;
    await email.save();

    res.json({ success: true, data: { ocrText }, message: 'OCR 识别完成' });
  } catch (error) {
    res.status(500).json({ success: false, error: 'OCR 识别失败' });
  }
};
