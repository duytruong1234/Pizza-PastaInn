/**
 * Làm sạch HTML phía Client (defense-in-depth) trước khi render nội dung chính sách.
 */
export function sanitizePolicyHtml(html: string): string {
  if (!html || typeof html !== 'string') return '';

  return html
    .replace(
      /<\s*(script|iframe|object|embed|style|svg|math|form|input|button|textarea|select|link|meta|base)\b[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi,
      ''
    )
    .replace(
      /<\s*\/?\s*(script|iframe|object|embed|style|svg|math|form|input|button|textarea|select|link|meta|base)\b[^>]*\/?>/gi,
      ''
    )
    .replace(/\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(
      /(href|src)\s*=\s*(["'])\s*(?:javascript|vbscript|data\s*:\s*text\/html)[^"']*\2/gi,
      '$1="#"'
    )
    .replace(
      /(href|src)\s*=\s*(?:javascript|vbscript|data\s*:\s*text\/html)[^\s>]*/gi,
      '$1="#"'
    );
}
