import Tesseract from 'tesseract.js';

// OCR 服务类 
export class OcrService {
  /**
   * 识别图片中的文字
   * @param imagePath 图片路径
   * @returns 识别出的文字
   */
  static async recognize(imagePath: string): Promise<string> {
    try {
      console.log(`开始 OCR 识别: ${imagePath}`);

      const result = await Tesseract.recognize(imagePath, 'chi_sim+eng', {
        logger: (m) => {
          if (m.status === 'recognizing text') {
            console.log(`OCR 进度: ${Math.round(m.progress * 100)}%`);
          }
        },
      });

      console.log('OCR 识别完成');
      return result.data.text.trim();
    } catch (error) {
      console.error('OCR 识别失败:', error);
      throw new Error('OCR 识别失败');
    }
  }

  /**
   * 批量识别多张图片
   * @param imagePaths 图片路径数组
   * @returns 识别结果数组
   */
  static async recognizeBatch(imagePaths: string[]): Promise<string[]> {
    const results: string[] = [];

    for (const imagePath of imagePaths) {
      try {
        const text = await this.recognize(imagePath);
        results.push(text);
      } catch (error) {
        results.push('');
      }
    }

    return results;
  }
}
