import puppeteer, { Browser, Page } from 'puppeteer';
import * as fs from 'fs';
import * as path from 'path';
import { CrawlerConfig, EmailData, AttachmentInfo } from './types';

export class EmailCrawler {
  private config: CrawlerConfig;
  private browser: Browser | null = null;
  private page: Page | null = null;
  private uploadDir: string;
  private sid: string | null = null;
  private isNewVersion: boolean = false; // 是否是新版Vue QQ邮箱

  constructor(config: CrawlerConfig) {
    this.config = {
      ...config,
      headless: config.headless ?? false, // QQ邮箱建议非无头模式调试
    };
    this.uploadDir = process.env.UPLOAD_DIR || './uploads';
    this.ensureUploadDirs();
  }

  // 确保上传目录存在
  private ensureUploadDirs(): void {
    const dirs = [
      this.uploadDir,
      path.join(this.uploadDir, 'images'),
      path.join(this.uploadDir, 'attachments'),
    ];
    dirs.forEach(dir => {
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
    });
  }

  // 初始化浏览器
  async init(): Promise<void> {
    console.log('初始化浏览器...');
    this.browser = await puppeteer.launch({
      headless: this.config.headless,
      args: [
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-blink-features=AutomationControlled',
      ],
      defaultViewport: null,
    });
    this.page = await this.browser.newPage();
    await this.page.setViewport({ width: 1920, height: 1080 });
    
    // 设置 User-Agent 避免被检测
    await this.page.setUserAgent(
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
    );
  }

  // QQ邮箱登录 (要求1: 用户名密码登录)
  async login(): Promise<boolean> {
    if (!this.page) throw new Error('浏览器未初始化');

    console.log(`正在登录QQ邮箱: ${this.config.emailUrl}`);
    
    try {
      // 访问QQ邮箱登录页
      await this.page.goto('https://wx.mail.qq.com/', { waitUntil: 'networkidle2', timeout: 30000 });
      
      // 等待页面加载
      await this.page.waitForTimeout(3000);
      
      // 检查是否已经登录
      const initialUrl = this.page.url();
      // 新版QQ邮箱登录后URL包含#/list或hash路由
      const isNewVersion = initialUrl.includes('#/') || initialUrl.includes('/#/');
      const isAlreadyLoggedIn = initialUrl.includes('sid=') || 
                                initialUrl.includes('mail_list') ||
                                initialUrl.includes('frame_html') ||
                                initialUrl.includes('/home/') ||
                                isNewVersion;
      
      // 保存版本信息
      this.isNewVersion = isNewVersion;
      
      if (isAlreadyLoggedIn) {
        console.log('检测到已登录状态，跳过登录步骤...');
        await this.navigateToInbox();
        return true;
      }
      
      // 检查页面是否有登录表单（包装在try-catch中防止导航导致上下文销毁）
      try {
        const hasLoginForm = await this.page.$('input[type="password"], .login-form, .login_form');
        if (!hasLoginForm) {
          // 可能已经登录或者页面结构不同
          console.log('未找到登录表单，检查是否已登录...');
          await this.page.waitForTimeout(2000);
          
          const urlAfterWait = this.page.url();
          if (urlAfterWait.includes('mail') && !urlAfterWait.includes('login')) {
            console.log('已登录，跳过登录步骤...');
            await this.navigateToInbox();
            return true;
          }
        }
      } catch (contextError: any) {
        // 如果上下文被销毁，说明发生了导航，检查新URL
        console.log('页面发生导航，检查当前状态...');
        await this.page.waitForTimeout(2000);
        const newUrl = this.page.url();
        if (newUrl.includes('sid=') || newUrl.includes('/home/') || newUrl.includes('mail_list')) {
          console.log('检测到已登录状态，继续...');
          await this.navigateToInbox();
          return true;
        }
      }
      
      // 点击"密码登录"标签
      console.log('切换到密码登录...');
      const passwordLoginTab = await this.page.$('text=密码登录');
      if (passwordLoginTab) {
        await passwordLoginTab.click();
        await this.page.waitForTimeout(1000);
      }

      // 等待账号输入框出现（增加超时时间，添加更多选择器）
      try {
        await this.page.waitForSelector('input[type="text"], input[name="u"], input[placeholder*="账号"], input[placeholder*="邮箱"]', { timeout: 15000 });
      } catch (e) {
        console.log('未找到登录输入框，可能已登录或页面结构变化');
        // 再次检查是否已登录
        const checkUrl = this.page.url();
        if (checkUrl.includes('mail') && !checkUrl.includes('login')) {
          console.log('确认已登录，继续...');
          await this.navigateToInbox();
          return true;
        }
        throw e;
      }
      
      // 输入QQ号/邮箱
      console.log('输入账号...');
      const usernameInput = await this.page.$('input[type="text"], input[name="u"]');
      if (usernameInput) {
        await usernameInput.click({ clickCount: 3 }); // 全选
        await usernameInput.type(this.config.username, { delay: 100 });
      }

      // 输入密码
      console.log('输入密码...');
      const passwordInput = await this.page.$('input[type="password"], input[name="p"]');
      if (passwordInput) {
        await passwordInput.click();
        await passwordInput.type(this.config.password, { delay: 100 });
      }

      // 点击登录按钮
      console.log('点击登录...');
      const loginButton = await this.page.$('button[type="submit"], .login_button, .btn-login');
      if (loginButton) {
        await loginButton.click();
      } else {
        // 尝试按回车登录
        await this.page.keyboard.press('Enter');
      }

      // 等待登录结果并处理可能的二次登录
      await this.page.waitForTimeout(3000);
      
      // 循环检查登录状态，最多等待2分钟
      console.log('等待登录完成，检查登录状态...');
      const maxWaitTime = 120000; // 2分钟
      const checkInterval = 3000;  // 每3秒检查一次
      let waitedTime = 0;
      let loginSuccess = false;
      
      while (waitedTime < maxWaitTime && !loginSuccess) {
        await this.page.waitForTimeout(checkInterval);
        waitedTime += checkInterval;
        
        const currentUrl = this.page.url();
        console.log(`检查登录状态 (${Math.round(waitedTime/1000)}s): ${currentUrl}`);
        
        // 检查是否成功进入邮箱
        if ((currentUrl.includes('mail.qq.com') || currentUrl.includes('wx.mail.qq.com')) && 
            !currentUrl.includes('login') && 
            (currentUrl.includes('sid=') || currentUrl.includes('#/') || currentUrl.includes('/home/'))) {
          console.log('登录成功，已进入邮箱!');
          loginSuccess = true;
          break;
        }
        
        // 检查是否需要二次登录（QQ邮箱安全验证）
        try {
          const needRelogin = await this.page.$('text=重新登录, text=再次登录, .relogin, input[type="password"]');
          if (needRelogin) {
            console.log('检测到需要二次登录，继续等待...');
            // 如果页面有登录按钮，尝试点击
            const reloginBtn = await this.page.$('button[type="submit"], .login_button, .btn-login');
            if (reloginBtn) {
              console.log('尝试点击重新登录...');
              await reloginBtn.click();
              await this.page.waitForTimeout(3000);
            }
          }
        } catch (e) {
          // 忽略检查错误，继续等待
        }
        
        // 检查是否有验证码或其他验证
        try {
          const hasVerification = await this.page.$('.verification, .captcha, iframe[src*="captcha"], iframe[src*="verify"]');
          if (hasVerification) {
            console.log('检测到验证码，请手动完成验证...');
          }
        } catch (e) {
          // 忽略检查错误
        }
      }
      
      if (loginSuccess) {
        // 登录成功，导航到收件箱
        await this.navigateToInbox();
        return true;
      } else if (waitedTime >= maxWaitTime) {
        console.log('登录等待超时，但尝试继续执行...');
        // 最后检查一次是否在邮箱页面
        const finalUrl = this.page.url();
        if (finalUrl.includes('mail') && !finalUrl.includes('login')) {
          console.log('最终检查：似乎已登录，尝试继续...');
          await this.navigateToInbox();
          return true;
        } else {
          console.log('登录失败或需要手动处理，请检查浏览器页面');
          return false;
        }
      }
    } catch (error) {
      console.error('登录失败:', error);
      return false;
    }
  }

  // 导航到收件箱页面
  private async navigateToInbox(): Promise<void> {
    if (!this.page) return;
    
    console.log('正在导航到收件箱...');
    await this.page.waitForTimeout(3000);
    
    try {
      const currentUrl = this.page.url();
      
      // 检测是否是新版QQ邮箱（Vue SPA）
      if (currentUrl.includes('#/') || currentUrl.includes('/#/')) {
        this.isNewVersion = true;
        console.log('检测到新版QQ邮箱（Vue SPA）');
        
        // 新版直接通过hash路由导航到收件箱
        if (!currentUrl.includes('#/list/1')) {
          await this.page.goto('https://wx.mail.qq.com/#/list/1', { waitUntil: 'networkidle2', timeout: 30000 });
        }
        await this.page.waitForTimeout(3000);
        console.log('已导航到收件箱');
        return;
      }
      
      // 旧版：获取当前URL中的sid
      const sidMatch = currentUrl.match(/sid=([^&]+)/);
      
      if (sidMatch) {
        this.sid = sidMatch[1];
        console.log('获取到SID:', this.sid);
        
        // 旧版QQ邮箱使用iframe结构，需要通过frame_html加载
        const frameUrl = `https://mail.qq.com/cgi-bin/frame_html?sid=${this.sid}&r=0`;
        console.log('访问主框架页面:', frameUrl);
        await this.page.goto(frameUrl, { waitUntil: 'networkidle2', timeout: 30000 });
        await this.page.waitForTimeout(5000);
        
        // 点击左侧菜单的收件箱链接
        console.log('尝试点击收件箱链接...');
        
        const frames = this.page.frames();
        console.log(`页面共有 ${frames.length} 个frame`);
        
        for (const frame of frames) {
          const frameName = frame.name();
          const frameUrl = frame.url();
          console.log(`Frame: ${frameName}, URL: ${frameUrl.substring(0, 80)}...`);
          
          try {
            const inboxLink = await frame.$('a[id="folder_1"], a[href*="folderid=1"]');
            if (inboxLink) {
              console.log(`在frame "${frameName}" 中找到收件箱链接`);
              await inboxLink.click();
              await this.page.waitForTimeout(3000);
              break;
            }
          } catch (e) {
            // 继续
          }
        }
        
        console.log('已点击收件箱，等待邮件列表加载...');
        await this.page.waitForTimeout(3000);
      } else {
        // 可能是新版，尝试hash导航
        this.isNewVersion = true;
        console.log('未找到SID，尝试新版导航...');
        await this.page.goto('https://wx.mail.qq.com/#/list/1', { waitUntil: 'networkidle2', timeout: 30000 });
        await this.page.waitForTimeout(3000);
      }
    } catch (error) {
      console.error('导航到收件箱失败:', error);
    }
  }
  
  // 获取mainFrame
  private async getMainFrame(): Promise<any> {
    if (!this.page) return null;
    
    const frames = this.page.frames();
    for (const frame of frames) {
      if (frame.name() === 'mainFrame') {
        return frame;
      }
    }
    return null;
  }

  // 爬取邮件列表 (要求2: 爬取文本、图像、附件) - QQ邮箱适配
  async crawlEmails(limit: number = 10): Promise<EmailData[]> {
    if (!this.page) throw new Error('浏览器未初始化');

    const emails: EmailData[] = [];
    console.log(`开始爬取QQ邮箱邮件，限制: ${limit} 封`);

    try {
      // 等待页面加载
      console.log('等待页面加载...');
      await this.page.waitForTimeout(3000);
      
      // 检测是否是新版QQ邮箱
      const currentUrl = this.page.url();
      if (currentUrl.includes('#/') || this.isNewVersion) {
        this.isNewVersion = true;
        console.log('使用新版QQ邮箱爬取逻辑...');
        return await this.crawlNewVersionEmails(limit);
      }
      
      // 旧版：获取mainFrame - 邮件列表在这个iframe内
      const mainFrame = await this.getMainFrame();
      if (!mainFrame) {
        console.log('未找到mainFrame，尝试在主页面查找...');
      } else {
        console.log('成功获取mainFrame');
      }
      
      // 使用mainFrame或page
      const context = mainFrame || this.page;
      
      // 打印当前frame的URL
      try {
        const frameUrl = mainFrame ? mainFrame.url() : this.page.url();
        console.log('当前context URL:', frameUrl);
      } catch (e) {
        console.log('无法获取frame URL');
      }
      
      // 截图保存当前页面状态
      await this.page.screenshot({ path: './uploads/debug_screenshot.png', fullPage: true });
      console.log('已保存截图到 ./uploads/debug_screenshot.png');
      
      // QQ邮箱邮件列表选择器 - 旧版iframe结构
      const listSelectors = [
        'table tbody tr:has(input[type="checkbox"])',
        'table.tbl tbody tr',
        '#mailList tbody tr',
        '.ml tbody tr',
        'div[id^="m_"]',
        'div.m',
        'tr[mid]',
        'tr[mailid]',
      ];
      
      let emailElements: any[] = [];
      for (const selector of listSelectors) {
        try {
          emailElements = await context.$$(selector);
          if (emailElements.length > 0) {
            console.log(`找到元素，选择器: ${selector}，数量: ${emailElements.length}`);
            // 验证是否是邮件项（检查是否包含文本）
            try {
              const firstText = await context.evaluate((el: Element) => el.textContent, emailElements[0]);
              console.log(`第一项文本内容: "${firstText?.substring(0, 100)}..."`);
              console.log(`文本长度: ${firstText?.length || 0}`);
              
              // 降低验证门槛 - 只要有文本内容就认为是有效的
              if (firstText && firstText.trim().length > 0) {
                console.log(`确认为邮件列表，第一项内容: ${firstText.substring(0, 80)}...`);
                break;
              } else {
                console.log('文本验证失败，但元素存在，直接使用这些元素');
                // 如果找到了元素但文本为空，仍然使用这些元素
                break;
              }
            } catch (evalError) {
              console.log('文本提取失败，但元素存在，直接使用');
              // 如果无法提取文本但元素存在，就直接使用
              break;
            }
          }
        } catch (e) {
          // 忽略选择器错误
        }
      }

      if (emailElements.length === 0) {
        console.log('未找到邮件列表，尝试打印frame内容...');
        
        // 尝试打印mainFrame的HTML
        if (mainFrame) {
          try {
            const frameHTML = await mainFrame.evaluate(() => {
              return document.body ? document.body.innerHTML.substring(0, 3000) : 'No body';
            });
            console.log('mainFrame HTML片段:', frameHTML.substring(0, 800));
          } catch (e) {
            console.log('无法获取mainFrame内容');
          }
        }
        
        return [];
      }

      // 旧版第一行是表头，从索引1开始
      const startIndex = 1;
      const actualCount = emailElements.length - 1;
      
      console.log(`准备爬取 ${Math.min(actualCount, limit)} 封邮件`);
      
      const emails = [];
      const targetCount = Math.min(actualCount, limit);
      
      for (let i = startIndex; i < limit + startIndex && emails.length < targetCount; i++) {
        const emailNum = emails.length + 1;
        console.log(`正在爬取第 ${emailNum}/${targetCount} 封邮件...`);
        
        try {
          // 每次处理邮件前重新获取有效的frame上下文
          const currentFrame = await this.getMainFrame();
          const currentContext = currentFrame || this.page!;
          
          // 重新获取邮件元素列表
          const currentEmailElements = await currentContext.$$('table tbody tr:has(input[type="checkbox"])');
          
          if (i < currentEmailElements.length) {
            const email = await this.crawlSingleEmailWithDetails(currentEmailElements[i], currentContext, i);
            if (email) {
              emails.push(email);
              console.log(`成功爬取: ${email.subject}`);
            }
          } else {
            console.log(`已到达邮件列表末尾`);
            break;
          }
        } catch (error) {
          console.error(`爬取第 ${emailNum} 封邮件时出错:`, error);
          continue;
        }
      }

      return emails;
    } catch (error) {
      console.error('爬取邮件失败:', error);
      return [];
    }
  }

  // 解析QQ邮箱的日期格式
  private parseQQMailDate(dateStr: string): Date {
    const now = new Date();
    const currentYear = now.getFullYear();
    
    // 处理"昨天 HH:MM"格式
    if (dateStr.includes('昨天')) {
      const timeMatch = dateStr.match(/(\d{1,2}):(\d{2})/);
      if (timeMatch) {
        const yesterday = new Date(now);
        yesterday.setDate(yesterday.getDate() - 1);
        yesterday.setHours(parseInt(timeMatch[1]), parseInt(timeMatch[2]), 0, 0);
        return yesterday;
      }
    }
    
    // 处理"今天 HH:MM"格式
    if (dateStr.includes('今天')) {
      const timeMatch = dateStr.match(/(\d{1,2}):(\d{2})/);
      if (timeMatch) {
        const today = new Date(now);
        today.setHours(parseInt(timeMatch[1]), parseInt(timeMatch[2]), 0, 0);
        return today;
      }
    }
    
    // 处理"MM月DD日"格式
    const monthDayMatch = dateStr.match(/(\d{1,2})月(\d{1,2})日/);
    if (monthDayMatch) {
      const month = parseInt(monthDayMatch[1]) - 1; // JavaScript月份从0开始
      const day = parseInt(monthDayMatch[2]);
      return new Date(currentYear, month, day);
    }
    
    // 处理"HH:MM"格式（今天）
    const timeOnlyMatch = dateStr.match(/^(\d{1,2}):(\d{2})$/);
    if (timeOnlyMatch) {
      const today = new Date(now);
      today.setHours(parseInt(timeOnlyMatch[1]), parseInt(timeOnlyMatch[2]), 0, 0);
      return today;
    }
    
    // 处理标准日期格式
    const standardDate = new Date(dateStr);
    if (!isNaN(standardDate.getTime())) {
      return standardDate;
    }
    
    // 如果都无法解析，返回当前时间
    console.log(`无法解析日期格式: ${dateStr}，使用当前时间`);
    return now;
  }

  // 点击进入邮件详情页获取完整内容
  private async crawlSingleEmailWithDetails(emailElement: any, context: any, index: number): Promise<EmailData | null> {
    try {
      // 首先从列表行提取基本信息和邮件ID
      const basicInfo = await context.evaluate((el: Element, idx: number) => {
        const cells = el.querySelectorAll('td');
        let subject = '';
        let from = '';
        let date = '';
        let mailId = '';
        let attachments: any[] = [];
        
        // 提取邮件ID - 从checkbox的value属性获取
        const checkbox = el.querySelector('input[type="checkbox"][name="mailid"]');
        if (checkbox) {
          mailId = checkbox.getAttribute('value') || '';
        }
        
        if (cells.length >= 3) {
          for (let i = 0; i < cells.length; i++) {
            const cell = cells[i];
            const text = cell.textContent?.trim() || '';
            
            // 提取发件人 - 通常在第3或第4列
            if (i === 3 && text && text.length > 0 && text.length < 100) {
              from = text;
            }
            
            // 提取主题 - 通常在第5列，需要从链接或特定元素中提取真正的主题
            if (i === 5) {
              // 尝试从链接的title属性或其他属性获取纯净的主题
              const link = cell.querySelector('a');
              if (link) {
                const linkTitle = link.getAttribute('title') || '';
                const linkText = link.textContent?.trim() || '';
                
                // 如果title存在且较短，优先使用title
                if (linkTitle && linkTitle.length < 200 && linkTitle.length < linkText.length) {
                  subject = linkTitle;
                } else {
                  // 否则从链接文本中提取主题（通常是第一行或第一个短语）
                  const lines = linkText.split('\n').map(line => line.trim()).filter(line => line);
                  if (lines.length > 0) {
                    subject = lines[0];
                    // 如果第一行太长，尝试从中提取更短的主题
                    if (subject.length > 100 && subject.includes(' - ')) {
                      subject = subject.split(' - ')[0];
                    }
                  }
                }
              }
              
              // 如果没有找到合适的主题，使用单元格文本的第一部分
              if (!subject && text) {
                const lines = text.split('\n').map(line => line.trim()).filter(line => line);
                if (lines.length > 0) {
                  subject = lines[0];
                  if (subject.length > 100 && subject.includes(' - ')) {
                    subject = subject.split(' - ')[0];
                  }
                }
              }
            }
            
            // 提取日期 - 通常在第6列
            if (i === 6 && text && (text.includes('月') || text.includes(':') || /\d{2}:\d{2}/.test(text))) {
              date = text;
            }
            
            // 附件检测暂时禁用（从列表中难以准确识别）
            // 改为在保存时根据主题内容判断是否有附件
          }
        }
        
        return {
          subject: subject || `邮件${idx + 1}`,
          from: from || '未知发件人',
          date: date || new Date().toLocaleDateString(),
          mailId: mailId,
          attachments: attachments
        };
      }, emailElement, index);
      
      console.log(`基本信息: 主题="${basicInfo.subject.substring(0, 50)}${basicInfo.subject.length > 50 ? '...' : ''}", 发件人="${basicInfo.from}", 日期="${basicInfo.date}"`);
      
      let detailedAttachments: any[] = basicInfo.attachments || [];
      let images: any[] = [];
      
      // 图片爬取功能开关
      const ENABLE_IMAGE_CRAWLING = true;
      
      // 通过点击邮件进入详情页获取图片
      if (ENABLE_IMAGE_CRAWLING) {
        try {
          // 先打印邮件元素的HTML结构用于调试
          const elementInfo = await context.evaluate((el: Element) => {
            const html = el.innerHTML;
            const allLinks = Array.from(el.querySelectorAll('a')).map(a => ({
              href: a.getAttribute('href') || '',
              text: a.textContent?.substring(0, 30) || ''
            }));
            return { html: html.substring(0, 500), links: allLinks };
          }, emailElement);
          
          // 只在第一封邮件时打印调试信息
          if (index === 1) {
            console.log(`  邮件元素中的链接: ${JSON.stringify(elementInfo.links.slice(0, 3))}`);
          }
          
          // 直接点击邮件行的主题单元格进入详情页
          // QQ邮箱的邮件链接是javascript:;，需要点击单元格触发事件
          const canClick = await context.evaluate((el: Element) => {
            // 查找主题单元格（通常是第5或第6个td）
            const subjectTd = el.querySelector('td:nth-child(5), td:nth-child(6), td.tt');
            if (subjectTd) {
              return { exists: true, method: 'td' };
            }
            // 如果找不到特定单元格，尝试点击整行
            return { exists: true, method: 'row' };
          }, emailElement);
          
          if (canClick.exists) {
            console.log(`  点击邮件进入详情页 (${canClick.method})...`);
            
            // 点击主题单元格或整行
            await context.evaluate((el: Element, method: string) => {
              if (method === 'td') {
                const subjectTd = el.querySelector('td:nth-child(5), td:nth-child(6), td.tt') as HTMLElement;
                if (subjectTd) {
                  // 尝试双击或单击
                  subjectTd.click();
                }
              } else {
                // 点击整行
                (el as HTMLElement).click();
              }
            }, emailElement, canClick.method);
            
            // 等待详情页加载
            await this.page!.waitForTimeout(3000);
            
            // 获取当前frame - 邮件详情页在mainFrame内
            const frames = await this.page!.frames();
            let contentFrame = await this.getMainFrame() || this.page!.mainFrame();
            
            // 打印frame信息用于调试
            if (index === 1) {
              console.log(`  详情页frames数量: ${frames.length}`);
              for (const f of frames) {
                const url = f.url();
                if (url.includes('mail') || url.includes('read')) {
                  console.log(`  Frame: ${f.name()}, URL: ${url.substring(0, 80)}`);
                }
              }
            }
            
            // 查找包含邮件内容的frame
            for (const frame of frames) {
              const frameUrl = frame.url();
              if (frameUrl.includes('readmail') || frameUrl.includes('mail_body') || frameUrl.includes('mailbody')) {
                contentFrame = frame;
                if (index === 1) console.log(`  使用frame: ${frameUrl.substring(0, 60)}`);
                break;
              }
            }
            
            // 提取详情页中的图片
            const imageResult = await contentFrame.evaluate(() => {
              const images: any[] = [];
              const debugInfo: string[] = [];
              
              debugInfo.push(`当前URL: ${window.location.href}`);
              
              // 查找邮件正文区域的图片 - 使用QQ邮箱特定的选择器
              const imageSelectors = [
                // QQ邮箱邮件内嵌图片特有属性
                'img[image-inside-content="1"]',
                '#mailContentContainer img',
                '#qm_con_body img',
                // 通用选择器
                '.qm_con_body_content img',
                'img[src*="viewfile"]',
                'img[downloadurl]',
              ];
              
              const foundImages = new Set<string>();
              
              for (const selector of imageSelectors) {
                const imgs = document.querySelectorAll(selector);
                debugInfo.push(`选择器 "${selector}" 找到 ${imgs.length} 张图片`);
                
                imgs.forEach((img: any) => {
                  const src = img.getAttribute('src') || '';
                  const downloadUrl = img.getAttribute('downloadurl') || '';
                  const fileId = img.getAttribute('fileid') || '';
                  const mailId = img.getAttribute('mailid') || '';
                  const alt = img.getAttribute('alt') || '';
                  const title = img.getAttribute('title') || '';
                  const width = img.naturalWidth || img.width || 0;
                  const height = img.naturalHeight || img.height || 0;
                  
                  // 使用downloadUrl或src作为唯一标识
                  const uniqueKey = downloadUrl || src;
                  
                  if (uniqueKey && !foundImages.has(uniqueKey)) {
                    // 排除常见的图标和UI元素
                    if (!src.includes('spacer') && !src.includes('icon') && !src.includes('logo')) {
                      foundImages.add(uniqueKey);
                      
                      // 构建完整的图片URL
                      let fullSrc = src;
                      if (src.startsWith('/')) {
                        fullSrc = 'https://mail.qq.com' + src;
                      }
                      
                      images.push({
                        src: fullSrc,
                        downloadUrl: downloadUrl,
                        fileId: fileId,
                        mailId: mailId,
                        alt: alt || title || '邮件图片',
                        title: title,
                        width: width,
                        height: height,
                        type: 'image'
                      });
                      debugInfo.push(`找到图片: ${(downloadUrl || src).substring(0, 80)}`);
                    }
                  }
                });
              }
              
              // 查找base64内嵌图片
              const base64Images = document.querySelectorAll('img[src^="data:image"]');
              base64Images.forEach((img: any) => {
                const src = img.getAttribute('src') || '';
                const alt = img.getAttribute('alt') || '';
                
                if (src && !foundImages.has(src)) {
                  foundImages.add(src);
                  images.push({
                    src: src.substring(0, 100) + '...[base64]',
                    alt: alt || '内嵌图片',
                    type: 'base64_image'
                  });
                  debugInfo.push(`找到base64图片: ${alt || '内嵌图片'}`);
                }
              });
              
              debugInfo.push(`总共找到 ${images.length} 张图片`);
              
              return { images, debugInfo };
            });
            
            images = imageResult.images;
            
            // 输出调试信息（仅第一封邮件）
            if (index === 1) {
              console.log(`  图片提取调试: ${imageResult.debugInfo.join(' | ')}`);
            }
            
            if (images.length > 0) {
              console.log(`  找到 ${images.length} 张图片`);
            }
            
            // 返回邮件列表 - 使用点击收件箱链接的方式，比goBack更可靠
            console.log('  返回邮件列表...');
            try {
              // 尝试点击"收件箱"链接返回
              const frames = this.page!.frames();
              let clicked = false;
              for (const frame of frames) {
                try {
                  const inboxLink = await frame.$('a[href*="mail_list"], a#folder_1, a[id*="inbox"]');
                  if (inboxLink) {
                    await inboxLink.click();
                    clicked = true;
                    break;
                  }
                } catch (e) {
                  continue;
                }
              }
              
              if (!clicked) {
                // 如果找不到收件箱链接，用goBack
                await this.page!.goBack({ waitUntil: 'networkidle0', timeout: 10000 }).catch(() => {});
              }
            } catch (e) {
              await this.page!.goBack({ waitUntil: 'networkidle0', timeout: 10000 }).catch(() => {});
            }
            
            // 等待列表重新加载
            await this.page!.waitForTimeout(3000);
          }
        } catch (error: any) {
          console.log(`  获取图片失败: ${error.message}`);
        }
      }
      
      // 详情页URL访问功能（已禁用，因为经常超时）
      const ENABLE_DETAIL_PAGE_ACCESS = false;
      
      // 如果有邮件ID，尝试直接访问邮件内容URL
      if (ENABLE_DETAIL_PAGE_ACCESS && basicInfo.mailId) {
        try {
          // 尝试多种可能的邮件内容URL
          const possibleUrls = [
            `https://mail.qq.com/cgi-bin/readmail?sid=${this.sid}&mailid=${basicInfo.mailId}&folderid=1`,
            `https://mail.qq.com/cgi-bin/mail_content?sid=${this.sid}&mailid=${basicInfo.mailId}&folderid=1`,
            `https://mail.qq.com/cgi-bin/viewmail?sid=${this.sid}&mailid=${basicInfo.mailId}&folderid=1`
          ];

          let detailPage: any = null;
          let targetFrame: any = null;
          let successUrl = '';

          for (const testUrl of possibleUrls) {
            try {
              console.log(`尝试访问邮件URL: ${testUrl}`);
              
              detailPage = await this.browser.newPage();
              await detailPage.goto(testUrl, { waitUntil: 'networkidle0', timeout: 10000 });
              
              // 等待页面加载
              await detailPage.waitForTimeout(2000);
              
              // 检查页面内容，看是否包含邮件内容
              const pageContent = await detailPage.content();
              if (pageContent.includes('附件') || pageContent.includes('attachment') || pageContent.includes('mail_body')) {
                successUrl = testUrl;
                targetFrame = detailPage.mainFrame();
                console.log(`成功访问邮件内容: ${testUrl}`);
                break;
              } else {
                await detailPage.close();
                detailPage = null;
              }
            } catch (error) {
              console.log(`访问 ${testUrl} 失败: ${error.message}`);
              if (detailPage) {
                await detailPage.close();
                detailPage = null;
              }
            }
          }

          if (!detailPage || !targetFrame) {
            console.log('所有URL都无法访问，使用基本信息');
            throw new Error('无法访问邮件内容');
          }

          // 保存详情页截图用于调试
          const screenshotPath = `./uploads/detail_${basicInfo.mailId}.png`;
          await detailPage.screenshot({ path: screenshotPath, fullPage: true });
          console.log(`已保存详情页截图: ${screenshotPath}`);
          
          // 保存详情页HTML用于分析附件结构
          const detailHtmlPath = `./uploads/detail_${basicInfo.mailId}.html`;
          const detailHtml = await detailPage.content();
          fs.writeFileSync(detailHtmlPath, detailHtml, 'utf-8');
          console.log(`已保存详情页HTML: ${detailHtmlPath}`);
          
          // 提取附件信息
          const attachmentInfo = await targetFrame.evaluate(() => {
            const attachments: any[] = [];
            const images: any[] = [];
            const debugInfo: string[] = [];
            
            debugInfo.push('开始在详情页中查找附件和图片...');
            
            // 输出页面基本信息用于调试
            debugInfo.push(`页面标题: ${document.title}`);
            debugInfo.push(`页面URL: ${window.location.href}`);
            
            // 方法1：尝试从JavaScript变量中提取附件信息
            try {
              // 查找页面中的所有script标签，提取附件相关的JavaScript变量
              const scripts = document.querySelectorAll('script');
              scripts.forEach((script: any) => {
                const content = script.textContent || '';
                
                // 查找setOnlineAttachInfo调用
                if (content.includes('setOnlineAttachInfo')) {
                  debugInfo.push('找到setOnlineAttachInfo脚本');
                  
                  // 尝试提取附件信息
                  const attachMatch = content.match(/attachInfos\s*:\s*\[([\s\S]*?)\]/);
                  if (attachMatch) {
                    debugInfo.push(`找到attachInfos: ${attachMatch[1].substring(0, 200)}`);
                  }
                }
                
                // 查找附件列表数据
                if (content.includes('attachList') || content.includes('fileList')) {
                  debugInfo.push(`找到附件列表脚本: ${content.substring(0, 200)}`);
                }
                
                // 查找文件名相关的数据
                const fileNameMatch = content.match(/filename['"]\s*:\s*['"]([^'"]+)['"]/gi);
                if (fileNameMatch) {
                  fileNameMatch.forEach((match: string) => {
                    const nameMatch = match.match(/['"]([^'"]+)['"]$/);
                    if (nameMatch) {
                      debugInfo.push(`从JS中找到文件名: ${nameMatch[1]}`);
                      attachments.push({
                        name: nameMatch[1],
                        type: 'file',
                        hasAttachment: true,
                        source: 'javascript'
                      });
                    }
                  });
                }
              });
            } catch (error) {
              debugInfo.push(`提取JavaScript变量失败: ${error}`);
            }
            
            // 方法2：尝试访问全局变量
            try {
              const win = window as any;
              if (win.attachList) {
                debugInfo.push(`找到全局attachList: ${JSON.stringify(win.attachList).substring(0, 200)}`);
              }
              if (win.fileList) {
                debugInfo.push(`找到全局fileList: ${JSON.stringify(win.fileList).substring(0, 200)}`);
              }
              if (win.mailInfo) {
                debugInfo.push(`找到全局mailInfo: ${JSON.stringify(win.mailInfo).substring(0, 200)}`);
              }
            } catch (error) {
              debugInfo.push(`访问全局变量失败: ${error}`);
            }
            
            // 查找所有可能包含附件的元素
            const allElements = document.querySelectorAll('*');
            let attachmentRelatedElements = 0;
            const attachmentElements: any[] = [];
            
            allElements.forEach((el: any) => {
              const text = el.textContent || '';
              const className = el.className || '';
              const id = el.id || '';
              
              if (text.includes('附件') || text.includes('下载') || 
                  className.includes('attach') || id.includes('attach') ||
                  text.includes('attachment') || text.includes('download')) {
                attachmentRelatedElements++;
                if (attachmentRelatedElements <= 10) { // 只输出前10个
                  attachmentElements.push({
                    tagName: el.tagName,
                    className: className,
                    id: id,
                    text: text.substring(0, 100),
                    href: el.href || '',
                    onclick: el.onclick ? el.onclick.toString().substring(0, 100) : ''
                  });
                }
              }
            });
            
            debugInfo.push(`总共找到 ${attachmentRelatedElements} 个附件相关元素`);
            
            // 输出页面HTML结构的一部分用于调试
            const bodyHTML = document.body ? document.body.innerHTML.substring(0, 2000) : 'No body found';
            debugInfo.push(`页面HTML片段: ${bodyHTML}`);
            
            // QQ邮箱特定的附件选择器 - 基于实际HTML结构
            const attachmentSelectors = [
              // QQ邮箱常见的附件选择器
              'a[href*="downloadfile"]', 'a[href*="download"]', 'a[onclick*="downloadfile"]',
              'a[onclick*="download"]', 'a[href*="attachment"]', 'a[onclick*="attachment"]',
              // 附件区域
              '.attach_list a', '.attachment a', '[id*="attach"] a', '[class*="attach"] a',
              // 附件名称和链接
              '.attach_name', '.attachment_name', '[class*="attach_name"]',
              // 通用下载链接
              'a[title*="下载"]', 'a[title*="附件"]', 'a[title*="download"]',
              // 可能的附件容器
              '.mail_attach a', '.mailattach a', '#mailattach a',
              // 文件相关的链接
              'a[href*=".pdf"]', 'a[href*=".doc"]', 'a[href*=".zip"]', 'a[href*=".jpg"]'
            ];
            
            // 尝试多种选择器查找附件
            for (const selector of attachmentSelectors) {
              const elements = document.querySelectorAll(selector);
              debugInfo.push(`选择器 "${selector}" 找到 ${elements.length} 个元素`);
              
              elements.forEach((element: any) => {
                const href = element.getAttribute('href');
                const onclick = element.getAttribute('onclick');
                const text = element.textContent?.trim();
                const title = element.getAttribute('title');
                
                // 获取文件名
                let fileName = text || title || '';
                
                // 从href中提取文件名
                if (!fileName && href) {
                  const urlParams = new URLSearchParams(href.split('?')[1] || '');
                  fileName = urlParams.get('filename') || urlParams.get('name') || '';
                }
                
                // 从onclick中提取文件名
                if (!fileName && onclick) {
                  const match = onclick.match(/['"]([^'"]*\.[a-zA-Z0-9]+)['"]/);
                  if (match) fileName = match[1];
                }
                
                if (fileName && fileName.length > 0 && fileName !== '附件') {
                  debugInfo.push(`找到附件: ${fileName}`);
                  attachments.push({
                    name: fileName,
                    type: 'file',
                    downloadUrl: href,
                    onclick: onclick,
                    hasAttachment: true
                  });
                }
              });
            }
            
            // 查找附件区域的表格或列表
            const attachmentTables = document.querySelectorAll('table[class*="attach"], .attach_table, [id*="attach_table"]');
            attachmentTables.forEach((table: any) => {
              const rows = table.querySelectorAll('tr, .attach_item');
              rows.forEach((row: any) => {
                const nameCell = row.querySelector('td:first-child, .attach_name, .filename');
                const sizeCell = row.querySelector('td:nth-child(2), .attach_size, .filesize');
                const downloadLink = row.querySelector('a[href], a[onclick]');
                
                if (nameCell) {
                  const fileName = nameCell.textContent?.trim();
                  const fileSize = sizeCell ? sizeCell.textContent?.trim() : '';
                  
                  if (fileName && fileName.length > 0 && fileName !== '附件') {
                    debugInfo.push(`从表格找到附件: ${fileName} (${fileSize})`);
                    attachments.push({
                      name: fileName,
                      size: fileSize,
                      type: 'file',
                      downloadUrl: downloadLink ? downloadLink.getAttribute('href') : '',
                      onclick: downloadLink ? downloadLink.getAttribute('onclick') : '',
                      hasAttachment: true
                    });
                  }
                }
              });
            });
            
            // 提取邮件正文中的图片
            const contentImages = document.querySelectorAll('.mail_body img, .mailbody img, #mailbody img, .content img');
            contentImages.forEach((img: any) => {
              const src = img.getAttribute('src');
              const alt = img.getAttribute('alt') || '';
              const title = img.getAttribute('title') || '';
              
              if (src && (src.startsWith('http') || src.startsWith('cgi-bin') || src.startsWith('/'))) {
                debugInfo.push(`找到图片: ${alt || title || '未命名图片'}`);
                images.push({
                  src: src,
                  alt: alt,
                  title: title,
                  type: 'image'
                });
              }
            });
            
            // 查找内嵌的base64图片
            const base64Images = document.querySelectorAll('img[src^="data:image"]');
            base64Images.forEach((img: any) => {
              const src = img.getAttribute('src');
              const alt = img.getAttribute('alt') || '';
              
              debugInfo.push(`找到base64图片: ${alt || '内嵌图片'}`);
              images.push({
                src: src,
                alt: alt || '内嵌图片',
                title: '内嵌图片',
                type: 'base64_image'
              });
            });
            
            debugInfo.push(`总共找到 ${attachments.length} 个附件, ${images.length} 张图片`);
            
            // 添加附件元素的详细信息到调试信息
            attachmentElements.forEach((element, index) => {
              debugInfo.push(`附件相关元素 ${index + 1}: ${JSON.stringify(element)}`);
            });
            
            return { attachments, images, debugInfo };
          });
          
          detailedAttachments = attachmentInfo.attachments.length > 0 ? attachmentInfo.attachments : basicInfo.attachments;
          images = attachmentInfo.images;
          
          // 输出调试信息
          console.log('=== 详情页调试信息 ===');
          attachmentInfo.debugInfo.forEach(info => console.log(info));
          console.log('=== 调试信息结束 ===');
          
          console.log(`从详情页获取到 ${detailedAttachments.length} 个附件, ${images.length} 张图片`);
          
          // 关闭详情页
          await detailPage.close();
          
        } catch (error) {
          console.log('获取详情页信息失败，使用基本信息:', error.message);
          // 如果详情页访问失败，继续使用基本信息
        }
      }
      
      // 简洁输出附件信息
      if (detailedAttachments && detailedAttachments.length > 0) {
        const attachNames = detailedAttachments.map(att => att.name).join(', ');
        console.log(`  附件(${detailedAttachments.length}): ${attachNames}`);
      }
      
      if (images && images.length > 0) {
        console.log(`  图片: ${images.length} 张`);
      }
      
      // 提取邮件内容 - 保留完整主题，智能分离内容预览
      let actualContent = '';
      let cleanSubject = basicInfo.subject;
      
      // 如果主题包含内容预览（通过 " - " 分隔），分离主题和内容
      if (basicInfo.subject.includes(' - ')) {
        const parts = basicInfo.subject.split(' - ');
        // 第一部分作为主题（保持完整，不截断）
        cleanSubject = parts[0];
        // 其余部分作为内容预览
        actualContent = parts.slice(1).join(' - ');
      } else {
        // 没有分隔符，主题就是完整内容
        cleanSubject = basicInfo.subject;
        // 使用完整主题作为内容，而不是占位符
        actualContent = basicInfo.subject;
      }
      
      return {
        subject: cleanSubject,
        from: basicInfo.from,
        to: '我的邮箱',
        date: this.parseQQMailDate(basicInfo.date),
        content: actualContent,
        htmlContent: '',
        images: images,
        attachments: detailedAttachments,
        crawledAt: new Date(),
      };
      
    } catch (error) {
      console.error('爬取邮件详情失败:', error);
      return null;
    }
  }

  // 获取SID
  private async getSID(): Promise<string | null> {
    try {
      const currentUrl = await this.page!.url();
      const sidMatch = currentUrl.match(/sid=([^&]+)/);
      return sidMatch ? sidMatch[1] : null;
    } catch (error) {
      console.error('获取SID失败:', error);
      return null;
    }
  }

  // 下载附件
  private async downloadAttachment(attachmentUrl: string, filename: string): Promise<string | null> {
    try {
      if (!attachmentUrl || attachmentUrl === '' || attachmentUrl.startsWith('javascript:')) {
        return null;
      }

      // 创建下载目录
      const fs = require('fs');
      const path = require('path');
      const downloadDir = path.join(process.cwd(), 'downloads', 'attachments');
      
      if (!fs.existsSync(downloadDir)) {
        fs.mkdirSync(downloadDir, { recursive: true });
      }

      // 生成唯一文件名
      const timestamp = new Date().getTime();
      const safeFilename = filename.replace(/[^a-zA-Z0-9.-]/g, '_');
      const fullPath = path.join(downloadDir, `${timestamp}_${safeFilename}`);

      // 使用Puppeteer下载文件
      const response = await this.page!.goto(attachmentUrl, { waitUntil: 'networkidle0' });
      if (response && response.ok()) {
        const buffer = await response.buffer();
        fs.writeFileSync(fullPath, buffer);
        console.log(`附件下载成功: ${fullPath}`);
        return fullPath;
      }
      
      return null;
    } catch (error) {
      console.error('下载附件失败:', error);
      return null;
    }
  }

  // 从当前页面提取邮件详情内容（适用于点击后在同一页面显示详情的情况）
  private async extractEmailDetailsFromCurrentPage(context: any): Promise<any> {
    try {
      return await context.evaluate(() => {
        // 尝试查找邮件详情区域的选择器
        const detailSelectors = [
          '.mail_body',
          '.content',
          '.mail_content',
          '#mailContentContainer',
          '.message-body',
          '.detail-content',
          '.email-content',
          '[class*="content"]',
          '[id*="content"]'
        ];
        
        const result: any = {
          subject: '',
          from: '',
          to: '',
          date: '',
          content: '',
          htmlContent: '',
          images: [],
          attachments: []
        };
        
        // 查找邮件内容
        for (const selector of detailSelectors) {
          const el = document.querySelector(selector);
          if (el && el.textContent && el.textContent.trim().length > 20) {
            result.content = el.textContent.trim();
            result.htmlContent = el.innerHTML;
            break;
          }
        }
        
        // 如果没有找到专门的内容区域，尝试从页面中提取
        if (!result.content) {
          // 查找可能包含邮件内容的区域
          const contentAreas = document.querySelectorAll('div, td, p, span');
          for (let i = 0; i < contentAreas.length; i++) {
            const area = contentAreas[i];
            const text = area.textContent?.trim() || '';
            
            // 过滤条件：
            // 1. 长度合理（20-5000字符）
            // 2. 不包含导航菜单内容
            // 3. 不包含JavaScript代码特征
            // 4. 不包含HTML标签
            // 5. 包含常见邮件内容特征
            if (text.length > 20 && text.length < 5000) {
              // 过滤掉不需要的内容
              const excludePatterns = [
                '收件箱', '发件箱', '草稿箱', 'document.write', 'function', 'getTop()',
                'window)', 'cgi-bin', 'mail_list', 'folderid', 'typeof', 'undefined',
                'goMoveItems', 'MLJump', 'javascript:', 'onclick', 'onmousedown'
              ];
              
              const hasExcludePattern = excludePatterns.some(pattern => text.includes(pattern));
              
              if (!hasExcludePattern) {
                // 检查是否包含邮件内容特征
                const emailPatterns = [
                  '@', '邮件', '您好', '尊敬的', '亲爱的', '通知', '提醒', 
                  'email', 'mail', 'Dear', 'Hello', 'Hi', '收据', '账单'
                ];
                
                const hasEmailPattern = emailPatterns.some(pattern => text.toLowerCase().includes(pattern.toLowerCase()));
                
                if (hasEmailPattern || text.length > 50) {
                  result.content = text;
                  result.htmlContent = area.innerHTML;
                  break;
                }
              }
            }
          }
        }
        
        // 如果仍然没有找到合适的内容，使用主题作为内容
        if (!result.content || result.content.length < 10) {
          // 尝试从页面标题或明显的文本区域提取
          const titleElements = document.querySelectorAll('h1, h2, h3, .title, .subject');
          for (let i = 0; i < titleElements.length; i++) {
            const titleText = titleElements[i].textContent?.trim() || '';
            if (titleText.length > 5 && titleText.length < 500) {
              result.content = titleText;
              break;
            }
          }
        }
        
        // 提取图片
        const images = document.querySelectorAll('img');
        result.images = Array.from(images).map(img => ({
          src: img.src,
          alt: img.alt || '',
          width: img.width,
          height: img.height
        }));
        
        // 提取附件链接 - 改进QQ邮箱附件识别
        const attachmentSelectors = [
          'a[href*="attachment"]',
          'a[href*="download"]', 
          'a[href*="getfile"]',
          'a[href*="readfile"]',
          '.attachment',
          '.attach',
          'a[onclick*="download"]',
          'a[title*="附件"]',
          'a[title*="下载"]'
        ];
        
        const allAttachmentLinks: Element[] = [];
        attachmentSelectors.forEach(selector => {
          const links = document.querySelectorAll(selector);
          for (let i = 0; i < links.length; i++) {
            allAttachmentLinks.push(links[i]);
          }
        });
        
        result.attachments = allAttachmentLinks.map(link => {
          const name = link.textContent?.trim() || link.getAttribute('title') || 'attachment';
          const url = (link as HTMLAnchorElement).href || '';
          const onclick = link.getAttribute('onclick') || '';
          
          return {
            name: name,
            url: url,
            onclick: onclick,
            type: name.split('.').pop() || 'unknown'
          };
        });
        
        return result;
      });
    } catch (error) {
      console.error('从当前页面提取邮件详情失败:', error);
      return {
        subject: '',
        from: '',
        to: '',
        date: '',
        content: '',
        htmlContent: '',
        images: [],
        attachments: []
      };
    }
  }

  // 从邮件详情页提取完整内容
  private async extractEmailDetails(context: any): Promise<any> {
    try {
      return await context.evaluate(() => {
        // QQ邮箱详情页选择器
        const selectors = {
          subject: [
            '.subject',
            '#subject',
            '.mail_subject',
            'h1',
            '.title'
          ],
          from: [
            '.from',
            '.sender',
            '.mail_from',
            '[data-role="from"]'
          ],
          to: [
            '.to',
            '.recipient',
            '.mail_to',
            '[data-role="to"]'
          ],
          date: [
            '.date',
            '.time',
            '.mail_date',
            '[data-role="date"]'
          ],
          content: [
            '.mail_body',
            '.content',
            '.mail_content',
            '#mailContentContainer',
            '.message-body'
          ]
        };
        
        const result: any = {
          subject: '',
          from: '',
          to: '',
          date: '',
          content: '',
          htmlContent: '',
          images: [],
          attachments: []
        };
        
        // 提取主题
        for (const selector of selectors.subject) {
          const el = document.querySelector(selector);
          if (el && el.textContent?.trim()) {
            result.subject = el.textContent.trim();
            break;
          }
        }
        
        // 提取发件人
        for (const selector of selectors.from) {
          const el = document.querySelector(selector);
          if (el && el.textContent?.trim()) {
            result.from = el.textContent.trim();
            break;
          }
        }
        
        // 提取收件人
        for (const selector of selectors.to) {
          const el = document.querySelector(selector);
          if (el && el.textContent?.trim()) {
            result.to = el.textContent.trim();
            break;
          }
        }
        
        // 提取日期
        for (const selector of selectors.date) {
          const el = document.querySelector(selector);
          if (el && el.textContent?.trim()) {
            result.date = el.textContent.trim();
            break;
          }
        }
        
        // 提取邮件内容
        for (const selector of selectors.content) {
          const el = document.querySelector(selector);
          if (el) {
            result.content = el.textContent?.trim() || '';
            result.htmlContent = el.innerHTML || '';
            if (result.content) break;
          }
        }
        
        // 提取图片
        const images = document.querySelectorAll('img');
        result.images = Array.from(images).map(img => ({
          src: img.src,
          alt: img.alt || '',
          width: img.width,
          height: img.height
        }));
        
        // 提取附件链接 - 改进QQ邮箱附件识别
        const attachmentSelectors = [
          'a[href*="attachment"]',
          'a[href*="download"]', 
          'a[href*="getfile"]',
          'a[href*="readfile"]',
          '.attachment',
          '.attach',
          'a[onclick*="download"]',
          'a[title*="附件"]',
          'a[title*="下载"]'
        ];
        
        const allAttachmentLinks: Element[] = [];
        attachmentSelectors.forEach(selector => {
          const links = document.querySelectorAll(selector);
          for (let i = 0; i < links.length; i++) {
            allAttachmentLinks.push(links[i]);
          }
        });
        
        result.attachments = allAttachmentLinks.map(link => {
          const name = link.textContent?.trim() || link.getAttribute('title') || 'attachment';
          const url = (link as HTMLAnchorElement).href || '';
          const onclick = link.getAttribute('onclick') || '';
          
          return {
            name: name,
            url: url,
            onclick: onclick,
            type: name.split('.').pop() || 'unknown'
          };
        });
        
        return result;
      });
    } catch (error) {
      console.error('提取邮件详情失败:', error);
      return {
        subject: '',
        from: '',
        to: '',
        date: '',
        content: '',
        htmlContent: '',
        images: [],
        attachments: []
      };
    }
  }

  // 返回邮件列表
  private async returnToEmailList(context: any): Promise<void> {
    try {
      // 尝试点击返回按钮
      const returned = await context.evaluate(() => {
        const backSelectors = [
          '.back',
          '.return',
          '[title="返回"]',
          '[title="返回列表"]',
          'a[href*="mail_list"]',
          '.btn-back'
        ];
        
        for (const selector of backSelectors) {
          const el = document.querySelector(selector);
          if (el) {
            (el as HTMLElement).click();
            return true;
          }
        }
        return false;
      });
      
      if (returned) {
        await this.page!.waitForTimeout(1000);
      } else {
        // 如果没有找到返回按钮，尝试浏览器后退
        await this.page!.goBack();
        await this.page!.waitForTimeout(1000);
      }
    } catch (error) {
      console.error('返回邮件列表失败:', error);
    }
  }

  // 直接从邮件列表行提取邮件信息
  private async extractEmailFromList(emailElement: any, context: any, index: number): Promise<EmailData | null> {
    try {
      // 从邮件行中提取信息
      const emailInfo = await context.evaluate((el: Element, idx: number) => {
        // 尝试从表格行中提取信息
        const cells = el.querySelectorAll('td');
        let subject = '';
        let from = '';
        let date = '';
        
        // QQ邮箱表格结构分析
        if (cells.length >= 3) {
          // 通常第一列是checkbox，第二列是发件人，第三列是主题，最后一列是日期
          for (let i = 0; i < cells.length; i++) {
            const cell = cells[i];
            const text = cell.textContent?.trim() || '';
            
            // 查找主题 - 通常包含链接
            if (cell.querySelector('a') && text.length > 5) {
              subject = text;
            }
            
            // 查找发件人 - 通常在前面的列
            if (i === 1 || i === 2) {
              if (text && !text.includes('：') && !text.includes('月') && text.length > 1 && text.length < 50) {
                from = text;
              }
            }
            
            // 查找日期 - 通常包含月日或时间格式
            if (text.includes('月') || text.includes(':') || /\d{2}:\d{2}/.test(text)) {
              date = text;
            }
          }
        }
        
        // 如果没有找到，尝试其他方式
        if (!subject) {
          const linkEl = el.querySelector('a');
          if (linkEl) {
            subject = linkEl.textContent?.trim() || '';
          }
        }
        
        return {
          subject: subject || `邮件${idx + 1}`,
          from: from || '未知发件人',
          date: date || new Date().toLocaleDateString(),
          fullText: el.textContent?.trim() || ''
        };
      }, emailElement, index);
      
      console.log(`提取邮件信息: 主题="${emailInfo.subject}", 发件人="${emailInfo.from}", 日期="${emailInfo.date}"`);
      
      const emailData: EmailData = {
        subject: emailInfo.subject,
        from: emailInfo.from,
        to: '我的邮箱',
        date: this.parseQQMailDate(emailInfo.date),
        content: `邮件内容预览: ${emailInfo.fullText.substring(0, 200)}`,
        htmlContent: '',
        images: [],
        attachments: [],
        crawledAt: new Date(),
      };
      
      return emailData;
    } catch (error) {
      console.error('提取邮件信息失败:', error);
      return null;
    }
  }

  // 爬取单封邮件详情 - QQ邮箱适配
  private async crawlSingleEmail(index: number): Promise<EmailData | null> {
    if (!this.page) return null;

    // 获取mainFrame
    const mainFrame = await this.getMainFrame();
    const context = mainFrame || this.page;

    // 重新获取邮件列表元素
    const listSelectors = [
      'table tbody tr:has(input[type="checkbox"])',
      'table.tbl tbody tr',
      'div[id^="m_"]',
      'tr[mid]',
    ];
    let emailElements: any[] = [];
    for (const selector of listSelectors) {
      try {
        emailElements = await context.$$(selector);
        if (emailElements.length > 0) {
          // 验证是否包含文本
          const text = await context.evaluate((el: Element) => el.textContent, emailElements[0]);
          if (text && text.length > 10) break;
        }
      } catch (e) {
        // 继续
      }
    }
    
    if (index >= emailElements.length) return null;

    // 点击邮件进入详情（点击邮件主题链接）
    try {
      const row = emailElements[index];
      // 尝试点击邮件行中的主题链接
      const link = await row.$('a[href*="mailid"], a[href*="readmail"], td.gt a, .sub a');
      if (link) {
        await link.click();
      } else {
        await row.click();
      }
    } catch (e) {
      try {
        await emailElements[index].click();
      } catch (e2) {
        console.log('点击邮件失败');
        return null;
      }
    }
    await this.page.waitForTimeout(3000);

    // 等待详情页加载
    await this.page.waitForTimeout(2000);
    
    // 重新获取mainFrame（详情页也在mainFrame中）
    const detailFrame = await this.getMainFrame();
    const detailContext = detailFrame || this.page;
    
    // 从详情页提取邮件信息
    let subject = '';
    let from = '';
    let to = '';
    let dateStr = '';
    let content = '';
    
    try {
      // 尝试从详情页提取信息
      const info = await detailContext.evaluate(() => {
        // 主题
        const subjectEl = document.querySelector('#subject, .subjecttext, h2, .title, [class*="subject"]');
        // 发件人
        const fromEl = document.querySelector('#from, .fromtext, [class*="from"], .sender');
        // 收件人
        const toEl = document.querySelector('#to, .totext, [class*="to"]');
        // 日期
        const dateEl = document.querySelector('#date, .datetext, [class*="date"], .time');
        // 内容
        const contentEl = document.querySelector('#contentDiv, .mailcontent, .content, .qmbox');
        
        return {
          subject: subjectEl?.textContent?.trim() || '',
          from: fromEl?.textContent?.trim() || '',
          to: toEl?.textContent?.trim() || '',
          date: dateEl?.textContent?.trim() || '',
          content: contentEl?.textContent?.trim() || '',
          html: contentEl?.innerHTML || '',
        };
      });
      
      subject = info.subject;
      from = info.from;
      to = info.to;
      dateStr = info.date;
      content = info.content;
      
    } catch (e) {
      console.log('提取详情失败，使用默认值');
    }

    const emailData: EmailData = {
      subject: subject || '无主题',
      from: from || '未知发件人',
      to: to || '未知收件人',
      date: new Date(dateStr || Date.now()),
      content: content || '',
      htmlContent: '',
      images: [],
      attachments: [],
      crawledAt: new Date(),
    };

    // 返回邮件列表 - 点击收件箱链接
    try {
      const frames = this.page.frames();
      for (const frame of frames) {
        const inboxLink = await frame.$('a[id="folder_1"], a[href*="folderid=1"]');
        if (inboxLink) {
          await inboxLink.click();
          break;
        }
      }
    } catch (e) {
      // 使用goBack
      await this.page.goBack({ waitUntil: 'networkidle2' });
    }
    await this.page.waitForTimeout(2000);

    return emailData;
  }

  // 从多个选择器中提取文本
  private async extractTextMultiple(selectors: string[]): Promise<string> {
    for (const selector of selectors) {
      const text = await this.extractText(selector);
      if (text) return text;
    }
    return '';
  }

  // 从多个选择器中提取HTML
  private async extractHtmlMultiple(selectors: string[]): Promise<string> {
    for (const selector of selectors) {
      const html = await this.extractHtml(selector);
      if (html) return html;
    }
    return '';
  }

  // 提取文本内容
  private async extractText(selector: string): Promise<string> {
    if (!this.page) return '';
    try {
      const element = await this.page.$(selector);
      if (element) {
        return await this.page.evaluate(el => el.textContent?.trim() || '', element);
      }
    } catch (error) {
      // 忽略选择器未找到的错误
    }
    return '';
  }

  // 提取HTML内容
  private async extractHtml(selector: string): Promise<string> {
    if (!this.page) return '';
    try {
      const element = await this.page.$(selector);
      if (element) {
        return await this.page.evaluate(el => el.innerHTML || '', element);
      }
    } catch (error) {
      // 忽略选择器未找到的错误
    }
    return '';
  }

  // 下载邮件中的图片 (要求2: 图像)
  private async downloadImages(): Promise<string[]> {
    if (!this.page) return [];
    const imagePaths: string[] = [];

    try {
      const images = await this.page.$$('.mail-content img, .message-body img, .content img');
      
      for (let i = 0; i < images.length; i++) {
        const src = await this.page.evaluate(img => img.src, images[i]);
        if (src && src.startsWith('http')) {
          const fileName = `image_${Date.now()}_${i}.png`;
          const filePath = path.join(this.uploadDir, 'images', fileName);
          
          // 下载图片
          const viewSource = await this.page.goto(src);
          if (viewSource) {
            const buffer = await viewSource.buffer();
            fs.writeFileSync(filePath, buffer);
            imagePaths.push(filePath);
          }
          
          await this.page.goBack();
        }
      }
    } catch (error) {
      console.error('下载图片失败:', error);
    }

    return imagePaths;
  }

  // 下载附件 (要求2: 附件)
  private async downloadAttachments(): Promise<AttachmentInfo[]> {
    if (!this.page) return [];
    const attachments: AttachmentInfo[] = [];

    try {
      // 查找附件链接 - 根据实际邮箱调整选择器
      const attachmentLinks = await this.page.$$('.attachment a, .attachments a, [data-attachment]');
      
      for (const link of attachmentLinks) {
        const name = await this.page.evaluate(el => el.textContent?.trim() || 'attachment', link);
        const href = await this.page.evaluate(el => el.getAttribute('href') || '', link);
        
        if (href) {
          const fileName = `${Date.now()}_${name}`;
          const filePath = path.join(this.uploadDir, 'attachments', fileName);
          
          // 这里简化处理，实际需要处理下载逻辑
          attachments.push({
            name: name,
            path: filePath,
            size: 0,
            mimeType: 'application/octet-stream',
          });
        }
      }
    } catch (error) {
      console.error('下载附件失败:', error);
    }

    return attachments;
  }

  // 新版QQ邮箱（Vue SPA）爬取邮件列表
  private async crawlNewVersionEmails(limit: number): Promise<EmailData[]> {
    if (!this.page) return [];
    
    const emails: EmailData[] = [];
    
    try {
      // 等待邮件列表加载
      await this.page.waitForTimeout(3000);
      
      // 截图保存当前页面状态
      await this.page.screenshot({ path: './uploads/debug_screenshot.png', fullPage: true });
      console.log('已保存截图到 ./uploads/debug_screenshot.png');
      
      // 新版QQ邮箱邮件列表选择器
      const listSelectors = [
        '.mail-list-item',
        '.mail_list_item',
        '[class*="mail-item"]',
        '[class*="mailItem"]',
        '.list-item',
        'div[data-mailid]',
        'div[data-id]',
      ];
      
      let emailElements: any[] = [];
      let workingSelector = '';
      for (const selector of listSelectors) {
        emailElements = await this.page.$$(selector);
        if (emailElements.length > 0) {
          workingSelector = selector;
          console.log(`找到邮件元素，选择器: ${selector}，数量: ${emailElements.length}`);
          break;
        }
      }
      
      if (emailElements.length === 0) {
        console.log('未找到邮件列表元素，尝试打印页面结构...');
        const html = await this.page.evaluate(() => document.body.innerHTML.substring(0, 3000));
        console.log('页面HTML片段:', html.substring(0, 1000));
        return [];
      }
      
      const targetCount = Math.min(emailElements.length, limit);
      console.log(`准备爬取 ${targetCount} 封邮件`);
      
      for (let i = 0; i < targetCount; i++) {
        console.log(`正在爬取第 ${i + 1}/${targetCount} 封邮件...`);
        
        try {
          // 重新获取邮件元素（因为DOM可能变化）
          const currentElements = await this.page.$$(workingSelector);
          if (i >= currentElements.length) {
            console.log('已到达邮件列表末尾');
            break;
          }
          
          const emailElement = currentElements[i];
          
          // 从列表提取基本信息
          const basicInfo = await this.page.evaluate((el: Element) => {
            const subject = el.querySelector('[class*="subject"], [class*="title"], .mail-subject')?.textContent?.trim() || 
                           el.textContent?.substring(0, 100).trim() || '无主题';
            const sender = el.querySelector('[class*="sender"], [class*="from"], .mail-from')?.textContent?.trim() || '未知发件人';
            const date = el.querySelector('[class*="date"], [class*="time"], .mail-time')?.textContent?.trim() || new Date().toLocaleDateString();
            const mailId = el.getAttribute('data-mailid') || el.getAttribute('data-id') || '';
            
            return { subject, sender, date, mailId };
          }, emailElement);
          
          console.log(`基本信息: 主题="${basicInfo.subject.substring(0, 50)}", 发件人="${basicInfo.sender}"`);
          
          // 点击邮件进入详情页
          let images: any[] = [];
          let content = basicInfo.subject;
          let detailInfo: any = { images: [], attachments: [], debugInfo: [] };
          
          try {
            console.log('  点击邮件进入详情页...');
            await emailElement.click();
            await this.page.waitForTimeout(3000);
            
            // 保存详情页截图（仅第一封邮件用于调试）
            if (i === 0) {
              await this.page.screenshot({ path: './uploads/debug_detail_page.png', fullPage: true });
              console.log('  已保存详情页截图到 ./uploads/debug_detail_page.png');
              
              // 打印页面主要class和iframe用于调试
              const debugStructure = await this.page.evaluate(() => {
                const result: any = { classes: [], iframes: [], bodyContent: '' };
                
                // 查找相关class
                const elements = document.querySelectorAll('[class]');
                const classSet = new Set<string>();
                elements.forEach(el => {
                  const cls = el.className;
                  if (typeof cls === 'string' && (cls.includes('mail') || cls.includes('content') || cls.includes('body') || cls.includes('read'))) {
                    classSet.add(cls.substring(0, 60));
                  }
                });
                result.classes = Array.from(classSet).slice(0, 10);
                
                // 查找iframe
                const iframes = document.querySelectorAll('iframe');
                iframes.forEach((iframe, idx) => {
                  result.iframes.push({
                    index: idx,
                    src: iframe.src?.substring(0, 80) || 'no src',
                    id: iframe.id || 'no id',
                    name: iframe.name || 'no name'
                  });
                });
                
                // 尝试获取iframe内容
                if (iframes.length > 0) {
                  try {
                    const mainIframe = iframes[0];
                    const iframeDoc = mainIframe.contentDocument || mainIframe.contentWindow?.document;
                    if (iframeDoc && iframeDoc.body) {
                      result.bodyContent = iframeDoc.body.textContent?.substring(0, 200) || '';
                    }
                  } catch (e) {
                    result.bodyContent = 'iframe访问受限';
                  }
                }
                
                return result;
              });
              
              console.log('  详情页iframes:', JSON.stringify(debugStructure.iframes));
              if (debugStructure.bodyContent) {
                console.log('  iframe内容预览:', debugStructure.bodyContent.substring(0, 100));
              }
              
              // 打印页面主要HTML结构用于找到正确的内容选择器
              const htmlSnippet = await this.page.evaluate(() => {
                // 查找可能包含邮件正文的元素
                const possibleContainers = document.querySelectorAll('[class*="detail"], [class*="read"], [class*="content"], [class*="body"]');
                const snippets: string[] = [];
                possibleContainers.forEach((el, idx) => {
                  if (idx < 5) {
                    const className = el.className?.toString?.() || '';
                    const text = el.textContent?.substring(0, 50) || '';
                    if (className.length < 100 && text.length > 10) {
                      snippets.push(`[${className.substring(0, 40)}]: ${text.substring(0, 30)}`);
                    }
                  }
                });
                return snippets.join(' | ');
              });
              console.log('  可能的内容容器:', htmlSnippet.substring(0, 200));
            }
            
            // 等待邮件内容加载完成（Vue SPA动态渲染）
            await this.page.waitForTimeout(1000);
            
            // 提取详情页内容和图片
            detailInfo = await this.page.evaluate(() => {
              const images: any[] = [];
              const debugInfo: string[] = [];
              
              // 辅助函数：从元素中提取纯文本，过滤不需要的内容
              const extractPureText = (element: Element): string => {
                const clone = element.cloneNode(true) as Element;
                
                // 移除不需要的标签
                clone.querySelectorAll('style, script, head, noscript').forEach(el => el.remove());
                
                let text = clone.textContent?.trim() || '';
                
                // 过滤CSS样式代码
                text = text.replace(/\.[a-zA-Z_-]+[^{]*\{[^}]*\}/g, '');
                text = text.replace(/@media[^{]*\{[\s\S]*?\}\s*\}/g, '');
                text = text.replace(/@font-face[^{]*\{[^}]*\}/g, '');
                
                // 清理多余空白，保留换行
                text = text.replace(/[ \t]+/g, ' ');
                text = text.replace(/\n\s*\n/g, '\n');
                
                return text.trim();
              };
              
              let content = '';
              
              // 新版QQ邮箱：查找邮件正文容器
              // 1. 首先尝试从iframe获取（某些邮件内容在iframe中）
              const iframes = Array.from(document.querySelectorAll('iframe'));
              for (let idx = 0; idx < iframes.length; idx++) {
                const iframe = iframes[idx] as HTMLIFrameElement;
                try {
                  const iframeDoc = iframe.contentDocument;
                  if (iframeDoc && iframeDoc.body) {
                    const bodyContainer = iframeDoc.querySelector('.qmbox') || iframeDoc.body;
                    if (bodyContainer) {
                      content = extractPureText(bodyContainer);
                      if (content.length > 30) {
                        debugInfo.push(`从iframe获取内容(${content.length}字符)`);
                        break;
                      }
                    }
                  }
                } catch (e) {
                  // 跨域iframe无法访问
                }
              }
              
              // 2. 如果iframe中没找到，从主页面查找邮件正文区域
              if (!content || content.length < 30) {
                // 新版QQ邮箱邮件正文在特定容器中
                // 排除UI元素的关键词
                const excludeKeywords = ['返回', '删除', '回复', '转发', '举报', '标记', '移动', '更多', 
                                         '上一封', '下一封', '收件箱', '已发送', 'VIP', '开通'];
                
                // 查找包含邮件正文的元素
                const mainApp = document.querySelector('#mailMainApp');
                if (mainApp) {
                  // 查找所有div元素
                  const allDivs = mainApp.querySelectorAll('div');
                  let bestContent = '';
                  
                  allDivs.forEach(el => {
                    const className = el.className?.toString?.() || '';
                    // 跳过明显的UI元素
                    if (className.includes('toolbar') || className.includes('nav') || 
                        className.includes('button') || className.includes('menu') ||
                        className.includes('header') || className.includes('sidebar') ||
                        className.includes('float') || className.includes('popup')) {
                      return;
                    }
                    
                    // 获取直接文本内容（不包含子元素）
                    let directText = '';
                    el.childNodes.forEach(node => {
                      if (node.nodeType === Node.TEXT_NODE) {
                        directText += node.textContent || '';
                      }
                    });
                    directText = directText.trim();
                    
                    // 如果有直接文本且不包含UI关键词
                    if (directText.length > 20) {
                      const hasExcludeKeyword = excludeKeywords.some(kw => directText.includes(kw));
                      if (!hasExcludeKeyword && directText.length > bestContent.length) {
                        bestContent = directText;
                      }
                    }
                    
                    // 也检查完整文本（用于简单邮件）
                    const fullText = el.textContent?.trim() || '';
                    if (fullText.length > 30 && fullText.length < 2000) {
                      const hasExcludeKeyword = excludeKeywords.some(kw => fullText.startsWith(kw) || 
                                                                          fullText.includes('返回删除'));
                      if (!hasExcludeKeyword && fullText.length > bestContent.length) {
                        // 检查是否主要是邮件内容（不是工具栏）
                        const toolbarRatio = excludeKeywords.filter(kw => fullText.includes(kw)).length;
                        if (toolbarRatio < 3) {
                          bestContent = fullText;
                        }
                      }
                    }
                  });
                  
                  if (bestContent.length > 30) {
                    content = bestContent;
                    debugInfo.push(`从主页面找到内容(${content.length}字符)`);
                  }
                }
              }
              
              // 提取图片 - 更全面的选择器
              const imgSelectors = [
                'iframe',
                '[class*="mail-content"] img',
                '[class*="mailContent"] img',
                '[class*="readmail"] img',
                '.mail-body img',
                'img[src*="viewfile"]',
                'img[src*="cgi-bin"]',
                'img[downloadurl]',
                'img[src*="read"]',
              ];
              
              const foundSrcs = new Set<string>();
              for (const selector of imgSelectors) {
                // 处理iframe中的图片
                if (selector === 'iframe') {
                  document.querySelectorAll('iframe').forEach((iframe: HTMLIFrameElement) => {
                    try {
                      const iframeDoc = iframe.contentDocument;
                      if (iframeDoc) {
                        iframeDoc.querySelectorAll('img').forEach((img: any) => {
                          const src = img.getAttribute('src') || '';
                          if (src && !foundSrcs.has(src) && !src.includes('icon') && !src.includes('logo')) {
                            foundSrcs.add(src);
                            let fullSrc = src;
                            if (src.startsWith('/')) {
                              fullSrc = 'https://wx.mail.qq.com' + src;
                            }
                            images.push({
                              src: fullSrc,
                              downloadUrl: img.getAttribute('downloadurl') || '',
                              alt: img.getAttribute('alt') || '邮件图片',
                              type: 'image'
                            });
                            debugInfo.push(`从iframe找到图片: ${src.substring(0, 50)}`);
                          }
                        });
                      }
                    } catch (e) {}
                  });
                  continue;
                }
                
                document.querySelectorAll(selector).forEach((img: any) => {
                  const src = img.getAttribute('src') || '';
                  const downloadUrl = img.getAttribute('downloadurl') || '';
                  
                  if ((src || downloadUrl) && !foundSrcs.has(src + downloadUrl)) {
                    foundSrcs.add(src + downloadUrl);
                    
                    // 排除小图标
                    if (!src.includes('icon') && !src.includes('logo') && !src.includes('spacer')) {
                      let fullSrc = src;
                      if (src.startsWith('/')) {
                        fullSrc = 'https://wx.mail.qq.com' + src;
                      }
                      
                      images.push({
                        src: fullSrc,
                        downloadUrl: downloadUrl,
                        alt: img.getAttribute('alt') || '邮件图片',
                        type: 'image'
                      });
                      debugInfo.push(`找到图片: ${src.substring(0, 50)}`);
                    }
                  }
                });
              }
              
              // 提取附件信息 - 新版QQ邮箱Vue SPA
              const attachments: any[] = [];
              const foundAttachments = new Set<string>();
              
              // 检测是否有附件标题
              const allText = document.body.innerText;
              const attachmentMatch = allText.match(/(\d+)\s*个附件/);
              if (attachmentMatch) {
                debugInfo.push(`检测到附件标题: ${attachmentMatch[0]}`);
              }
              
              // UI资源文件过滤列表（这些是网页资源，不是邮件附件）
              const uiResourcePatterns = [
                /\.[a-f0-9]{6,8}\.(png|jpg|gif|svg|ico)$/i,  // 带hash的资源文件
                /^(logo|icon|banner|bg|theme|sidebar|user_panel|VIP)/i,  // UI元素
                /^[a-z]=[a-z]\./i,  // JS变量赋值误匹配（如 i=n.exe）
                /^[a-z]=window\./i,  // JS代码误匹配
                /^(个附件|附件|详细信息附件|\d+:\d+详细信息)/,  // 带前缀的重复匹配
              ];
              
              // 检查是否是UI资源文件
              const isUIResource = (fileName: string): boolean => {
                return uiResourcePatterns.some(pattern => pattern.test(fileName));
              };
              
              // 只在检测到"个附件"时才进行附件提取
              if (attachmentMatch) {
                // 方法1: 通过DOM结构查找附件元素
                // 新版QQ邮箱附件通常在特定容器中
                const attachmentSelectors = [
                  '[class*="attach"] [class*="name"]',
                  '[class*="attach"] [class*="file"]',
                  '[class*="file-item"]',
                  '[class*="attachment-item"]',
                  'a[download]',
                  'a[href*="download"]',
                ];
                
                // 查找包含"个附件"文字的元素及其兄弟/子元素
                const allElements = document.querySelectorAll('*');
                let attachmentContainer: Element | null = null;
                
                allElements.forEach(el => {
                  const text = el.textContent?.trim() || '';
                  if (text.match(/^\d+\s*个附件$/) && !attachmentContainer) {
                    // 找到附件标题，获取其父容器
                    attachmentContainer = el.parentElement;
                    debugInfo.push(`找到附件容器: ${el.tagName}.${el.className}`);
                  }
                });
                
                // 在附件容器中查找文件名
                if (attachmentContainer) {
                  // 查找所有链接和文本节点
                  const links = attachmentContainer.querySelectorAll('a, span, div');
                  links.forEach((link: any) => {
                    const text = link.textContent?.trim() || '';
                    const title = link.getAttribute('title') || '';
                    const href = link.getAttribute('href') || '';
                    
                    // 检查是否是文件名（包含扩展名）
                    const fileMatch = (text || title).match(/([\u4e00-\u9fa5a-zA-Z0-9_\-\(\)（）《》\[\]【】\s]+\.(pdf|zip|rar|7z|doc|docx|xls|xlsx|ppt|pptx|txt|csv))/i);
                    if (fileMatch) {
                      const fileName = fileMatch[1].trim();
                      if (!isUIResource(fileName) && !foundAttachments.has(fileName) && fileName.length > 5) {
                        foundAttachments.add(fileName);
                        
                        // 尝试获取文件大小（通常在附近的元素中）
                        let fileSize = '';
                        const sizeMatch = attachmentContainer?.textContent?.match(new RegExp(fileName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*[\\(（]([\\d.]+\\s*[KMG]?B)[\\)）]', 'i'));
                        if (sizeMatch) {
                          fileSize = sizeMatch[1];
                        }
                        
                        // 查找下载链接 - 在附件容器中查找"下载"按钮
                        let downloadUrl = href;
                        if (!downloadUrl) {
                          const downloadBtn = attachmentContainer?.querySelector('a[href*="download"], a[title*="下载"], button[title*="下载"]');
                          if (downloadBtn) {
                            downloadUrl = downloadBtn.getAttribute('href') || '';
                          }
                        }
                        
                        attachments.push({
                          name: fileName,
                          size: fileSize,
                          downloadUrl: downloadUrl,
                          hasAttachment: true,
                          type: 'file'
                        });
                        debugInfo.push(`找到附件: ${fileName} ${fileSize ? '(' + fileSize + ')' : ''} ${downloadUrl ? '[有下载链接]' : ''}`);
                      }
                    }
                  });
                }
                
                // 方法2: 如果DOM方式没找到，尝试全局文本搜索
                if (attachments.length === 0) {
                  // 查找所有包含文件扩展名的文本
                  const textNodes: string[] = [];
                  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, null);
                  let node;
                  while (node = walker.nextNode()) {
                    const text = node.textContent?.trim();
                    if (text && text.match(/\.(pdf|zip|rar|7z|doc|docx|xls|xlsx|ppt|pptx|txt|csv)/i)) {
                      textNodes.push(text);
                    }
                  }
                  
                  debugInfo.push(`找到 ${textNodes.length} 个包含扩展名的文本节点`);
                  
                  for (const text of textNodes) {
                    const fileMatch = text.match(/([\u4e00-\u9fa5a-zA-Z0-9_\-\(\)（）《》\[\]【】]+\.(pdf|zip|rar|7z|doc|docx|xls|xlsx|ppt|pptx|txt|csv))/i);
                    if (fileMatch) {
                      const fileName = fileMatch[1].trim();
                      if (!isUIResource(fileName) && !foundAttachments.has(fileName) && fileName.length > 5 && fileName.length < 150) {
                        foundAttachments.add(fileName);
                        attachments.push({
                          name: fileName,
                          hasAttachment: true,
                          type: 'file'
                        });
                        debugInfo.push(`从文本节点找到: ${fileName}`);
                      }
                    }
                  }
                }
              }
              
              debugInfo.push(`总共找到 ${attachments.length} 个附件`);
              
              return { content: content.substring(0, 5000), images, attachments, debugInfo };
            });
            
            // 输出调试信息（仅前两封邮件）
            if (i < 2 && detailInfo.debugInfo) {
              console.log(`  详情页调试: ${detailInfo.debugInfo.slice(0, 3).join(' | ')}`);
            }
            
            content = detailInfo.content || basicInfo.subject;
            
            // 输出附件信息
            if (detailInfo.attachments && detailInfo.attachments.length > 0) {
              console.log(`  找到 ${detailInfo.attachments.length} 个附件:`);
              detailInfo.attachments.forEach((att: any) => {
                console.log(`    - ${att.name} ${att.size ? '(' + att.size + ')' : ''}`);
              });
            }
            
            // 下载图片到本地（使用元素截图方式）
            if (detailInfo.images.length > 0) {
              console.log(`  找到 ${detailInfo.images.length} 张图片，尝试截图保存...`);
              const fs = require('fs');
              const path = require('path');
              
              // 确保目录存在
              const imgDir = './uploads/images';
              if (!fs.existsSync(imgDir)) {
                fs.mkdirSync(imgDir, { recursive: true });
              }
              
              // 查找页面中的图片元素并截图
              const imgElements = await this.page!.$$('img[src*="viewfile"], img[src*="cgi-bin"], img[downloadurl]');
              
              for (let imgIdx = 0; imgIdx < imgElements.length; imgIdx++) {
                try {
                  const timestamp = Date.now();
                  const filename = `email_${i}_img_${imgIdx}_${timestamp}.png`;
                  const localPath = `${imgDir}/${filename}`;
                  
                  // 直接对图片元素截图
                  await imgElements[imgIdx].screenshot({ path: localPath });
                  console.log(`    已截图保存: ${filename}`);
                  
                  images.push({
                    src: `/uploads/images/${filename}`,
                    alt: detailInfo.images[imgIdx]?.alt || '邮件图片',
                    type: 'image'
                  });
                } catch (imgError: any) {
                  console.log(`    截图失败: ${imgError.message}`);
                  // 保留原始URL
                  if (detailInfo.images[imgIdx]) {
                    images.push(detailInfo.images[imgIdx]);
                  }
                }
              }
              
              // 如果没有找到可截图的元素，保留原始URL
              if (imgElements.length === 0 && detailInfo.images.length > 0) {
                console.log(`    未找到可截图的图片元素，保留原始URL`);
                images.push(...detailInfo.images);
              }
            }
            
            // 在返回列表前下载附件（此时还在详情页）
            if (detailInfo.attachments && detailInfo.attachments.length > 0) {
              console.log(`  开始下载 ${detailInfo.attachments.length} 个附件...`);
              
              // 确保附件目录存在
              const attachDir = './uploads/attachments';
              if (!fs.existsSync(attachDir)) {
                fs.mkdirSync(attachDir, { recursive: true });
              }
              
              for (let attIdx = 0; attIdx < detailInfo.attachments.length; attIdx++) {
                const att = detailInfo.attachments[attIdx];
                try {
                  // 生成本地文件名
                  const timestamp = Date.now();
                  const safeFileName = att.name.replace(/[<>:"/\\|?*]/g, '_');
                  const localFileName = `${timestamp}_${safeFileName}`;
                  const localPath = `${attachDir}/${localFileName}`;
                  
                  // 尝试通过点击下载按钮下载附件
                  const downloaded = await this.downloadAttachmentByClick(att.name, localPath);
                  
                  if (downloaded) {
                    console.log(`    已下载: ${att.name} -> ${localFileName}`);
                    att.path = `/uploads/attachments/${localFileName}`;
                  } else {
                    console.log(`    下载失败，保留附件信息: ${att.name}`);
                  }
                } catch (downloadError: any) {
                  console.log(`    下载附件失败: ${att.name} - ${downloadError.message}`);
                }
              }
            }
            
            // 返回邮件列表
            console.log('  返回邮件列表...');
            await this.page.goto('https://wx.mail.qq.com/#/list/1', { waitUntil: 'networkidle2', timeout: 15000 });
            await this.page.waitForTimeout(2000);
            
          } catch (detailError: any) {
            console.log(`  获取详情失败: ${detailError.message}`);
          }
          
          // 收集附件信息
          let attachments: any[] = [];
          try {
            if (detailInfo && detailInfo.attachments && detailInfo.attachments.length > 0) {
              attachments = detailInfo.attachments;
            }
          } catch (e) {
            // detailInfo可能未定义
          }
          
          const emailData: EmailData = {
            subject: basicInfo.subject,
            from: basicInfo.sender,
            to: '我的邮箱',
            date: this.parseQQMailDate(basicInfo.date),
            content: content,
            htmlContent: '',
            images: images,
            attachments: attachments,
            crawledAt: new Date(),
          };
          
          emails.push(emailData);
          console.log(`成功爬取: ${basicInfo.subject.substring(0, 50)}`);
          
        } catch (error: any) {
          console.error(`爬取第 ${i + 1} 封邮件时出错:`, error.message);
        }
      }
      
    } catch (error) {
      console.error('新版爬取失败:', error);
    }
    
    return emails;
  }

  // 通过点击下载按钮下载附件
  async downloadAttachmentByClick(fileName: string, localPath: string): Promise<boolean> {
    if (!this.page || !this.browser) return false;
    
    try {
      // 设置下载路径
      const client = await this.page.target().createCDPSession();
      const downloadPath = path.dirname(localPath);
      await client.send('Page.setDownloadBehavior', {
        behavior: 'allow',
        downloadPath: path.resolve(downloadPath),
      });
      
      // 在页面中查找并点击下载按钮
      const result = await this.page.evaluate((targetFileName: string) => {
        const debugInfo: string[] = [];
        
        // 查找附件区域 - 基于之前找到的 attaches-header
        const attachHeader = document.querySelector('.attaches-header');
        if (attachHeader) {
          debugInfo.push('找到attaches-header');
          // 附件列表应该在header的兄弟元素中
          const attachContainer = attachHeader.parentElement;
          if (attachContainer) {
            debugInfo.push(`附件容器: ${attachContainer.className}`);
            
            // 查找所有可能的下载按钮
            const allButtons = attachContainer.querySelectorAll('a, button, span, div');
            allButtons.forEach((btn: any, idx) => {
              const text = btn.textContent?.trim() || '';
              const title = btn.getAttribute('title') || '';
              const className = btn.className || '';
              if (text === '下载' || title.includes('下载') || className.includes('download')) {
                debugInfo.push(`找到下载按钮[${idx}]: text="${text}", title="${title}", class="${className}"`);
              }
            });
            
            // 尝试点击"下载"文字的元素
            const downloadBtns = attachContainer.querySelectorAll('span, a, div');
            for (let i = 0; i < downloadBtns.length; i++) {
              const btn = downloadBtns[i] as HTMLElement;
              const text = btn.textContent?.trim();
              if (text === '下载') {
                debugInfo.push(`点击下载按钮: ${btn.tagName}`);
                btn.click();
                return { clicked: true, debug: debugInfo };
              }
            }
          }
        }
        
        // 备用方法：查找页面上所有"下载"文字
        const allElements = document.querySelectorAll('*');
        for (let i = 0; i < allElements.length; i++) {
          const el = allElements[i] as HTMLElement;
          const text = el.textContent?.trim();
          const childCount = el.children.length;
          // 只点击叶子节点的"下载"
          if (text === '下载' && childCount === 0) {
            debugInfo.push(`备用方法点击: ${el.tagName}.${el.className}`);
            el.click();
            return { clicked: true, debug: debugInfo };
          }
        }
        
        debugInfo.push('未找到下载按钮');
        return { clicked: false, debug: debugInfo };
      }, fileName);
      
      // 输出调试信息
      if (result.debug && result.debug.length > 0) {
        console.log(`    调试: ${result.debug.join(' | ')}`);
      }
      
      const clicked = result.clicked;
      
      if (clicked) {
        // 等待下载完成
        await this.page.waitForTimeout(3000);
        
        // 检查文件是否下载成功
        const files = fs.readdirSync(downloadPath);
        const downloadedFile = files.find(f => f.includes(fileName.split('.')[0]) || f.endsWith(fileName.split('.').pop() || ''));
        
        if (downloadedFile) {
          // 重命名为目标文件名
          const oldPath = path.join(downloadPath, downloadedFile);
          const newPath = localPath;
          if (oldPath !== newPath && fs.existsSync(oldPath)) {
            fs.renameSync(oldPath, newPath);
          }
          return true;
        }
      }
      
      return false;
    } catch (error: any) {
      console.log(`    下载出错: ${error.message}`);
      return false;
    }
  }

  // 关闭浏览器
  async close(): Promise<void> {
    if (this.browser) {
      await this.browser.close();
      this.browser = null;
      this.page = null;
      console.log('浏览器已关闭');
    }
  }
}
