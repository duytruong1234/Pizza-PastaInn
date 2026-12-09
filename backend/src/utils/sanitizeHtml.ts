/**
 * Làm sạch HTML cho nội dung chính sách / bài viết tĩnh nhằm ngăn ngừa Stored XSS.
 * Loại bỏ các thẻ nguy hiểm (<script>, <iframe>, <object>, <embed>, <style>, <svg>, <form>, <link>, <meta>),
 * các thuộc tính sự kiện on*= và các đường dẫn javascript:/vbscript:/data:text/html.
 */
export function sanitizePolicyHtml(html: string): string {
  if (!html || typeof html !== 'string') return '';

  let cleaned = html;

  // 1. Xóa hoàn toàn các cặp thẻ nguy hiểm kèm nội dung bên trong
  cleaned = cleaned.replace(
    /<\s*(script|iframe|object|embed|style|svg|math|form|input|button|textarea|select|link|meta|base)\b[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi,
    ''
  );
  // 2. Xóa thẻ tự đóng hoặc thẻ mở lẻ của các thẻ nguy hiểm
  cleaned = cleaned.replace(
    /<\s*\/?\s*(script|iframe|object|embed|style|svg|math|form|input|button|textarea|select|link|meta|base)\b[^>]*\/?>/gi,
    ''
  );
  // 3. Xóa mọi thuộc tính sự kiện onClick / onError / onLoad ...
  cleaned = cleaned.replace(/\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');
  // 4. Vô hiệu hóa href/src dùng javascript:, vbscript:, data:text/html
  cleaned = cleaned.replace(
    /(href|src)\s*=\s*(["'])\s*(?:javascript|vbscript|data\s*:\s*text\/html)[^"']*\2/gi,
    '$1="#"'
  );
  cleaned = cleaned.replace(
    /(href|src)\s*=\s*(?:javascript|vbscript|data\s*:\s*text\/html)[^\s>]*/gi,
    '$1="#"'
  );

  return cleaned;
}

/**
 * Kiểm tra magic bytes thực tế của file ảnh đã tải lên (JPEG, PNG, GIF, WebP)
 */
export function isValidImageBuffer(buf: Buffer): boolean {
  if (!buf || buf.length < 12) return false;
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return true;
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return true;
  }
  // GIF87a / GIF89a
  const header6 = buf.subarray(0, 6).toString('ascii');
  if (header6 === 'GIF87a' || header6 === 'GIF89a') return true;
  // WebP: RIFF....WEBP
  const riff = buf.subarray(0, 4).toString('ascii');
  const webp = buf.subarray(8, 12).toString('ascii');
  if (riff === 'RIFF' && webp === 'WEBP') return true;

  return false;
}
