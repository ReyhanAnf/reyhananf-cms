export function extractReferrerHost(req) {
  const ref = req.get?.('referer') || req.get?.('referrer') || '';
  if (!ref) return 'direct';
  try {
    return new URL(ref).hostname.toLowerCase().slice(0, 190) || 'direct';
  } catch {
    return 'direct';
  }
}

export function classifyDevice(req) {
  const ua = String(req.get?.('user-agent') || '').toLowerCase();
  if (!ua) return 'desktop';
  if (/(curl|wget|powershell|python-requests|go-http-client|httpie|node-fetch|axios)/.test(ua)) return 'cli';
  if (/(bot|crawl|spider|slurp|facebookexternalhit|whatsapp|telegrambot)/.test(ua)) return 'bot';
  if (/(android|iphone|ipad|ipod|mobile|opera mini|iemobile)/.test(ua)) return 'mobile';
  return 'desktop';
}
