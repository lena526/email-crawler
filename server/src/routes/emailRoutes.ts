import { Router } from 'express';
import {
  getAllEmails,
  getEmailById,
  createEmail,
  updateEmail,
  deleteEmail,
  searchEmails,
  ocrImage,
} from '../controllers/emailController';
import multer from 'multer';
import path from 'path';

const router = Router();

// 文件上传配置
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    const uploadDir = file.mimetype.startsWith('image/')
      ? path.join(__dirname, '../../../uploads/images')
      : path.join(__dirname, '../../../uploads/attachments');
    cb(null, uploadDir);
  },
  filename: (req, file, cb) => {
    const uniqueName = `${Date.now()}-${file.originalname}`;
    cb(null, uniqueName);
  },
});

const upload = multer({ storage });

// 邮件 CRUD 路由 
router.get('/', getAllEmails);           // 获取所有邮件
router.get('/search', searchEmails);     // 搜索邮件 (要求6: 全文检索)
router.get('/:id', getEmailById);        // 获取单个邮件
router.post('/', upload.array('files'), createEmail);  // 创建邮件
router.put('/:id', upload.array('files'), updateEmail); // 更新邮件
router.delete('/:id', deleteEmail);      // 删除邮件

// OCR 路由 
router.post('/ocr/:id', ocrImage);

export default router;
