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
 * Làm sạch HTML phía Client (defense-in-depth) trước khi render nội dung chính sách.
 */
export function sanitizePolicyHtml(html: string): string {
  if (!html || typeof html !== 'string') return '';

  let cleaned = html;

  for (let pass = 0; pass < 5; pass++) {
    const prev = cleaned;

    cleaned = cleaned
      .replace(
        /<\s*(script|iframe|object|embed|style|svg|math|form|input|button|textarea|select|link|meta|base)\b[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi,
        ''
      )
      .replace(
        /<\s*\/?\s*(script|iframe|object|embed|style|svg|math|form|input|button|textarea|select|link|meta|base)\b[^>]*\/?>/gi,
        ''
      )
      .replace(/([\s/]+)on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, ' ')
      .replace(/([\s/]+)(?:srcdoc|formaction)\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, ' ')
      .replace(
        /([\s/]+)style\s*=\s*(?:"[^"]*(?:expression|javascript|vbscript|url\s*\()[^"]*"|'[^']*(?:expression|javascript|vbscript|url\s*\()[^']*')/gi,
        ' '
      )
      .replace(
        /(href|src|xlink:href)\s*=\s*(["'])([\s\S]*?)\2/gi,
        (match, attr: string, _quote: string, val: string) => (isDangerousUrl(val) ? `${attr}="#"` : match)
      )
      .replace(
        /(href|src|xlink:href)\s*=\s*([^\s"'`<>]+)/gi,
        (match, attr: string, val: string) => (isDangerousUrl(val) ? `${attr}="#"` : match)
      );

    if (cleaned === prev) break;
  }

  return cleaned;
}
