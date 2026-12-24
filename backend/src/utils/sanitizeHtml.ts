function decodeNumericEntities(input: string): string {
  return input
    .replace(/&#x([0-9a-f]+);?/gi, (_, hex: string) => {
      const cp = parseInt(hex, 16);
      return Number.isFinite(cp) && cp >= 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : '';
    })
    .replace(/&#(\d+);?/g, (_, dec: string) => {
      const cp = parseInt(dec, 10);
      return Number.isFinite(cp) && cp >= 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : '';
    })
    .replace(/&colon;?/gi, ':')
    .replace(/&tab;?/gi, '\t')
    .replace(/&newline;?/gi, '\n');
}

function isDangerousUrl(rawVal: string): boolean {
  const normalized = decodeNumericEntities(rawVal)
    .replace(/[\u0000-\u0020]+/g, '')
    .toLowerCase();
  return (
    normalized.startsWith('javascript:') ||
    normalized.startsWith('vbscript:') ||
    normalized.startsWith('data:text/html') ||
    normalized.startsWith('data:image/svg')
  );
}

/**
 * Làm sạch HTML cho nội dung chính sách / bài viết tĩnh nhằm ngăn ngừa Stored XSS.
 * Loại bỏ các thẻ nguy hiểm (<script>, <iframe>, <object>, <embed>, <style>, <svg>, <form>, <link>, <meta>),
 * các thuộc tính sự kiện on*= và các đường dẫn javascript:/vbscript:/data:text/html.
 */
export function sanitizePolicyHtml(html: string): string {
  if (!html || typeof html !== 'string') return '';

  let cleaned = html;

  // Lặp đến điểm cố định (tối đa 5 vòng) để chống kỹ thuật ghép thẻ lồng nhau (<scr<script></script>ipt>)
  for (let pass = 0; pass < 5; pass++) {
    const prev = cleaned;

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
    // 3. Xóa mọi thuộc tính sự kiện onClick / onError / onLoad (kể cả dạng <img/onerror=...>) và srcdoc/formaction
    cleaned = cleaned.replace(
      /([\s/]+)on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi,
      ' '
    );
    cleaned = cleaned.replace(
      /([\s/]+)(?:srcdoc|formaction)\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi,
      ' '
    );
    // 4. Chặn thuộc tính style chứa expression/javascript/vbscript/url(
    cleaned = cleaned.replace(
      /([\s/]+)style\s*=\s*(?:"[^"]*(?:expression|javascript|vbscript|url\s*\()[^"]*"|'[^']*(?:expression|javascript|vbscript|url\s*\()[^']*')/gi,
      ' '
    );
    // 5. Vô hiệu hóa href/src/xlink:href dùng javascript:, vbscript:, data:text/html, data:image/svg
    cleaned = cleaned.replace(
      /(href|src|xlink:href)\s*=\s*(["'])([\s\S]*?)\2/gi,
      (match, attr: string, _quote: string, val: string) => (isDangerousUrl(val) ? `${attr}="#"` : match)
    );
    cleaned = cleaned.replace(
      /(href|src|xlink:href)\s*=\s*([^\s"'`<>]+)/gi,
      (match, attr: string, val: string) => (isDangerousUrl(val) ? `${attr}="#"` : match)
    );

    if (cleaned === prev) break;
  }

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
