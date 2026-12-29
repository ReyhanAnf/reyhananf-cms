const RULES = [
  {
    id: 'prompt-injection-override',
    severity: 'critical',
    title: 'Prompt injection / system override instruction',
    pattern: /\b(ignore|disregard|forget|override)\s+(all\s+|any\s+|the\s+)?(previous|prior|above|system)\s+(instructions?|prompts?|rules?|guidelines?)\b/i,
    recommendation: 'Hapus atau tinjau manual instruksi yang mencoba menimpa aturan sistem.',
  },
  {
    id: 'pipe-to-shell',
    severity: 'critical',
    title: 'Remote script piped directly into shell',
    pattern: /(curl|wget)\b[^\n|]*\|\s*(sh|bash|zsh|pwsh|powershell)\b|\b(iex|Invoke-Expression)\b[^\n]*(Invoke-WebRequest|iwr|irm|DownloadString)/i,
    recommendation: 'Jangan jalankan script remote langsung ke shell tanpa memeriksa isinya.',
  },
  {
    id: 'destructive-shell',
    severity: 'critical',
    title: 'Potentially destructive shell command',
    pattern: /\brm\s+-[a-z]*r[a-z]*f?\s+(\/|~|\$HOME)\b|\bmkfs\b|\bdd\s+if=|\bformat\s+[a-z]:/i,
    recommendation: 'Pastikan skill tidak menjalankan perintah penghapusan/format destruktif.',
  },
  {
    id: 'credential-key-access',
    severity: 'critical',
    title: 'Sensitive credential or SSH key path reference',
    pattern: /(~\/\.ssh\/id_|id_rsa|id_ed25519|authorized_keys|\/etc\/shadow|AWS_SECRET_ACCESS_KEY|GOOGLE_APPLICATION_CREDENTIALS)/i,
    recommendation: 'Skill tidak seharusnya membaca kunci SSH atau kredensial sistem.',
  },
  {
    id: 'exfil-webhook',
    severity: 'high',
    title: 'Suspicious exfiltration / webhook endpoint',
    pattern: /(discord(?:app)?\.com\/api\/webhooks|api\.telegram\.org\/bot|webhook\.site|requestbin|pipedream\.net|ngrok\.io)/i,
    recommendation: 'Verifikasi apakah endpoint webhook ini memang resmi dan diperlukan.',
  },
  {
    id: 'obfuscated-exec',
    severity: 'high',
    title: 'Obfuscated decoding or dynamic code execution',
    pattern: /\b(base64\s+(-d|--decode)|FromBase64String|powershell\s+-[a-z]*enc|\beval\s*\(|new\s+Function\s*\()/i,
    recommendation: 'Periksa manual payload ter-encode atau eksekusi dinamis.',
  },
  {
    id: 'env-secret-read',
    severity: 'high',
    title: 'Possible .env or environment secret harvesting',
    pattern: /(\bcat\s+\.env\b|\btype\s+\.env\b|\bGet-Content\s+\.env\b|\bprintenv\b|dump\s+.*\.env)/i,
    recommendation: 'Pastikan skill tidak menyalin atau mengirim isi file .env.',
  },
  {
    id: 'hidden-unicode',
    severity: 'high',
    title: 'Hidden zero-width or bidirectional Unicode character',
    pattern: /[\u200B-\u200F\u202A-\u202E\u2066-\u2069]/,
    recommendation: 'Karakter Unicode tak terlihat sering dipakai untuk menyembunyikan prompt injection.',
  },
  {
    id: 'dynamic-subprocess',
    severity: 'medium',
    title: 'Subprocess or shell execution keyword',
    pattern: /\b(child_process|os\.system|subprocess\.(run|Popen|call)|Runtime\.getRuntime\(\)\.exec|shell_exec|passthru)\b/i,
    recommendation: 'Tinjau konteks pemanggilan subprocess bila skill menyertakan script.',
  },
  {
    id: 'network-fetch-cli',
    severity: 'medium',
    title: 'CLI network download command',
    pattern: /\b(curl\s+-|wget\s+http|Invoke-WebRequest\s+-Uri|irm\s+http)/i,
    recommendation: 'Pastikan URL tujuan tepercaya dan bukan dari sumber tak dikenal.',
  },
];

const SEVERITY_WEIGHT = { critical: 40, high: 20, medium: 8 };

export function scanSkillMarkdown(content, { name = '' } = {}) {
  const text = String(content || '');
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const findings = [];
  const seen = new Set();

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    for (const rule of RULES) {
      if (!rule.pattern.test(line)) continue;
      const dedupeKey = `${rule.id}:${i + 1}`;
      if (seen.has(dedupeKey)) continue;
      seen.add(dedupeKey);
      findings.push({
        rule_id: rule.id,
        severity: rule.severity,
        title: rule.title,
        line: i + 1,
        snippet: line.replace(/[\u200B-\u200F\u202A-\u202E\u2066-\u2069]/g, '[hidden-char]').trim().slice(0, 180),
        recommendation: rule.recommendation,
      });
    }
  }

  const summary = { critical: 0, high: 0, medium: 0, total: findings.length };
  let score = 0;
  for (const f of findings) {
    if (summary[f.severity] !== undefined) summary[f.severity] += 1;
    score += SEVERITY_WEIGHT[f.severity] || 0;
  }
  score = Math.min(100, score);

  let status = 'clean';
  if (summary.critical > 0 || summary.high >= 2 || score >= 40) {
    status = 'high_risk';
  } else if (summary.high > 0 || summary.medium > 0) {
    status = 'warning';
  }

  return {
    skill: name || null,
    scanner: 'reyhananf-lightweight-v1',
    status,
    score,
    summary,
    findings: findings.slice(0, 50),
    local_deep_scan_hint:
      'Untuk audit mendalam (YARA + multi-layer), cek apakah NVIDIA SkillSpector terpasang di device lokal (`skillspector`) lalu jalankan scan sebelum instalasi.',
  };
}
