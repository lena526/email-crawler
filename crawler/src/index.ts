import { EmailCrawler } from './emailCrawler';
import { config } from 'dotenv';
import mongoose from 'mongoose';

config();

// 解析命令行参数
function parseArgs() {
  const args = process.argv.slice(2);
  const options = {
    limit: 10,        // 默认爬取10封
    all: false,       // 是否爬取全部
    incremental: true // 默认开启增量爬取
  };
  
  for (const arg of args) {
    if (arg.startsWith('--limit=')) {
      options.limit = parseInt(arg.split('=')[1]) || 10;
    } else if (arg === '--all') {
      options.all = true;
      options.limit = 999; // 爬取大量邮件
    } else if (arg === '--no-incremental') {
      options.incremental = false;
    }
  }
  
  return options;
}

// MongoDB Email Schema - 与server端保持一致
const imageSchema = new mongoose.Schema({
  src: { type: String, required: true },
  alt: String,
  title: String,
  width: Number,
  height: Number,
  type: String,
  downloadUrl: String,
  fileId: String,
  mailId: String,
});

const attachmentSchema = new mongoose.Schema({
  name: String,
  path: String,
  size: String,  // 改为String类型，存储如 "1.3MB" 格式
  mimeType: String,
  downloadUrl: String,
  hasAttachment: Boolean,
});

const emailSchema = new mongoose.Schema({
  subject: { type: String, required: true },
  from: { type: String, required: true },
  to: { type: String, required: true },
  date: { type: Date, default: Date.now },
  content: { type: String, default: '' },
  htmlContent: { type: String, default: '' },
  images: [imageSchema],
  attachments: [attachmentSchema],
  ocrText: { type: String, default: '' },
  crawledAt: { type: Date, default: Date.now },
}, { timestamps: true });

const Email = mongoose.model('Email', emailSchema);

async function main() {
  const options = parseArgs();
  
  console.log('邮件爬虫启动...');
  console.log(`配置: 爬取数量=${options.all ? '全部' : options.limit}, 增量模式=${options.incremental ? '开启' : '关闭'}`);
  
  // 连接MongoDB
  const mongoUri = process.env.MONGODB_URI || 'mongodb://localhost:27017/email_crawler';
  try {
    await mongoose.connect(mongoUri);
    console.log('MongoDB 连接成功');
  } catch (error) {
    console.error('MongoDB 连接失败:', error);
    process.exit(1);
  }
  
  const crawler = new EmailCrawler({
    emailUrl: process.env.EMAIL_URL || '',
    username: process.env.EMAIL_USERNAME || '',
    password: process.env.EMAIL_PASSWORD || '',
  });

  try {
    await crawler.init();
    const loginSuccess = await crawler.login();
    
    if (!loginSuccess) {
      console.error('登录失败，退出爬虫');
      await crawler.close();
      await mongoose.disconnect();
      process.exit(1);
    }
    
    const emails = await crawler.crawlEmails(options.limit);
    console.log(`成功爬取 ${emails.length} 封邮件`);
    
    // 保存到MongoDB（支持增量爬取）
    if (emails.length > 0) {
      console.log('正在保存邮件到数据库...');
      let savedCount = 0;
      let skippedCount = 0;
      
      for (const emailData of emails) {
        try {
          // 增量爬取：检查邮件是否已存在（根据主题+发件人+日期判断）
          if (options.incremental) {
            const exists = await Email.findOne({
              subject: emailData.subject,
              from: emailData.from,
              date: emailData.date
            });
            
            if (exists) {
              console.log(`跳过已存在: ${emailData.subject}`);
              skippedCount++;
              continue;
            }
          }
          
          // 调试：检查图片数据格式
          if (emailData.images && emailData.images.length > 0) {
            console.log(`调试 - 图片数据类型: ${typeof emailData.images}, 长度: ${emailData.images.length}`);
            console.log(`调试 - 第一个图片: ${JSON.stringify(emailData.images[0])}`);
          }
          
          // 确保 images 是数组格式
          if (typeof emailData.images === 'string') {
            try {
              emailData.images = JSON.parse(emailData.images);
              console.log(`已修复图片数据格式`);
            } catch (parseError) {
              console.log(`图片数据格式异常，重置为空数组`);
              emailData.images = [];
            }
          }
          
          const email = new Email(emailData);
          await email.save();
          console.log(`已保存: ${emailData.subject}`);
          savedCount++;
        } catch (saveError) {
          console.error(`保存邮件失败: ${emailData.subject}`, saveError);
        }
      }
      
      console.log(`\n保存完成: 新增 ${savedCount} 封, 跳过 ${skippedCount} 封已存在邮件`);
    }
    
    await crawler.close();
    await mongoose.disconnect();
    console.log('爬虫任务完成');
  } catch (error) {
    console.error('爬虫执行失败:', error);
    await crawler.close();
    await mongoose.disconnect();
    process.exit(1);
  }
}

main();
