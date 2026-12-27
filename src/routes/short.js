import express from 'express';
import { query } from '../db.js';
import { isSafeHttpUrl } from '../lib/sanitize.js';
import { classifyDevice, extractReferrerHost } from '../lib/telemetry.js';

const router = express.Router();

router.get('/:code', async (req, res) => {
  try {
    const code = String(req.params.code || '').trim();
    if (!code || code.length > 80) {
      res.status(404).type('text/plain').send('Short link not found');
      return;
    }

    const rows = await query(
      `SELECT id, target_url, status, expires_at
       FROM short_links
       WHERE code = ?
       LIMIT 1`,
      [code]
    );

    if (!rows.length) {
      res.status(404).type('text/plain').send('Short link not found');
      return;
    }

    const link = rows[0];
    if (link.status !== 'active') {
      res.status(410).type('text/plain').send('This short link is paused.');
      return;
    }
    if (link.expires_at && new Date(link.expires_at).getTime() <= Date.now()) {
      res.status(410).type('text/plain').send('This short link has expired.');
      return;
    }
    if (!isSafeHttpUrl(link.target_url)) {
      res.status(400).type('text/plain').send('Invalid target URL');
      return;
    }

    await query(
      `UPDATE short_links SET clicks = clicks + 1, last_clicked_at = NOW() WHERE id = ?`,
      [link.id]
    );
    query(
      `INSERT INTO short_link_clicks (short_link_id, referrer_host, device_type) VALUES (?, ?, ?)`,
      [link.id, extractReferrerHost(req), classifyDevice(req)]
    ).catch(() => {});

    res.setHeader('Cache-Control', 'no-store');
    res.redirect(302, link.target_url);
  } catch (err) {
    console.error('[short-link] Redirect failed:', err);
    res.status(500).type('text/plain').send('Redirect failed');
  }
});

export default router;
