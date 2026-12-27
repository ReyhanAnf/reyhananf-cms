import QRCode from 'qrcode';

export const QR_THEMES = {
  cobalt: {
    label: 'Cobalt (Site)',
    bg: '#fdfeff',
    border: '#dde2ea',
    fg: '#10151e',
    eyeOuter: '#10151e',
    eyeInner: '#155eef',
  },
  obsidian: {
    label: 'Obsidian',
    bg: '#fdfeff',
    border: '#dde2ea',
    fg: '#10151e',
    eyeOuter: '#10151e',
    eyeInner: '#10151e',
  },
  dark: {
    label: 'Dark',
    bg: '#10151e',
    border: '#243044',
    fg: '#f5f7fa',
    eyeOuter: '#f5f7fa',
    eyeInner: '#60a5fa',
  },
};

function isInFinder(r, c, size) {
  const inTL = r < 7 && c < 7;
  const inTR = r < 7 && c >= size - 7;
  const inBL = r >= size - 7 && c < 7;
  return inTL || inTR || inBL;
}

function renderFinderSvg(x, y, theme) {
  // Smooth rounded finder eye matching reyhananf.web.id geometry (no logo)
  return [
    `<rect x="${x}" y="${y}" width="7" height="7" rx="1.6" fill="${theme.eyeOuter}"/>`,
    `<rect x="${x + 1}" y="${y + 1}" width="5" height="5" rx="1.05" fill="${theme.bg}"/>`,
    `<rect x="${x + 2}" y="${y + 2}" width="3" height="3" rx="0.72" fill="${theme.eyeInner}"/>`,
  ].join('');
}

/**
 * Generates a clean, scannable, logo-free SVG QR code styled to match reyhananf.web.id.
 */
export function buildStyledQrSvg(text, themeKey = 'cobalt') {
  const theme = QR_THEMES[themeKey] || QR_THEMES.cobalt;
  const qr = QRCode.create(String(text || ''), { errorCorrectionLevel: 'M' });
  const size = qr.modules.size;
  const data = qr.modules.data;
  const quiet = 4;
  const viewSize = size + quiet * 2;

  const modulePaths = [];
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (isInFinder(r, c, size)) continue;
      if (!data[r * size + c]) continue;
      const x = c + quiet;
      const y = r + quiet;
      modulePaths.push(`<rect x="${x + 0.06}" y="${y + 0.06}" width="0.88" height="0.88" rx="0.28"/>`);
    }
  }

  const finders = [
    renderFinderSvg(quiet, quiet, theme),
    renderFinderSvg(quiet + size - 7, quiet, theme),
    renderFinderSvg(quiet, quiet + size - 7, theme),
  ].join('');

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${viewSize} ${viewSize}" width="1024" height="1024" role="img" aria-label="QR Code">`,
    `<rect x="0.35" y="0.35" width="${viewSize - 0.7}" height="${viewSize - 0.7}" rx="2.4" fill="${theme.bg}" stroke="${theme.border}" stroke-width="0.32"/>`,
    `<g fill="${theme.fg}">${modulePaths.join('')}</g>`,
    finders,
    `</svg>`,
  ].join('');
}
