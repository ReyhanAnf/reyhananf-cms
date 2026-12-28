import React, { useEffect, useState } from 'react';
import { Icons } from './ui';

function isSafeUrl(url) {
  const trimmed = String(url || '').trim();
  return /^https?:\/\//i.test(trimmed);
}

function renderInline(text, keyPrefix = 'in') {
  const source = String(text || '');
  const tokens = [];
  const pattern = /(`[^`]+`|\*\*[^*]+\*\*|\*[^*]+\*|\[[^\]]+\]\([^)]+\))/g;
  let lastIndex = 0;
  let match;
  let idx = 0;

  while ((match = pattern.exec(source)) !== null) {
    if (match.index > lastIndex) {
      tokens.push(source.slice(lastIndex, match.index));
    }
    const raw = match[0];
    const k = `${keyPrefix}-${idx++}`;

    if (raw.startsWith('`') && raw.endsWith('`')) {
      tokens.push(<code key={k} className="rey-md-code">{raw.slice(1, -1)}</code>);
    } else if (raw.startsWith('**') && raw.endsWith('**')) {
      tokens.push(<strong key={k}>{raw.slice(2, -2)}</strong>);
    } else if (raw.startsWith('*') && raw.endsWith('*')) {
      tokens.push(<em key={k}>{raw.slice(1, -1)}</em>);
    } else if (raw.startsWith('[')) {
      const m = raw.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
      if (m && isSafeUrl(m[2])) {
        tokens.push(
          <a key={k} href={m[2]} target="_blank" rel="noopener noreferrer" className="rey-md-link">
            {m[1]}
          </a>
        );
      } else {
        tokens.push(m ? m[1] : raw);
      }
    } else {
      tokens.push(raw);
    }
    lastIndex = pattern.lastIndex;
  }

  if (lastIndex < source.length) {
    tokens.push(source.slice(lastIndex));
  }
  return tokens;
}

function parseTableRow(line) {
  return line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((cell) => cell.trim());
}

export const MarkdownPreview = ({ content, emptyText = 'Belum ada isi dokumen.' }) => {
  const raw = String(content || '');
  if (!raw.trim()) {
    return <div className="rey-spec-empty">{emptyText}</div>;
  }

  const lines = raw.replace(/\r\n/g, '\n').split('\n');
  const blocks = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    // Fenced code block
    const fence = line.match(/^```([\w-]*)\s*$/);
    if (fence) {
      const lang = (fence[1] || 'text').toLowerCase();
      const codeLines = [];
      i += 1;
      while (i < lines.length && !/^```\s*$/.test(lines[i])) {
        codeLines.push(lines[i]);
        i += 1;
      }
      i += 1; // skip closing fence
      const codeText = codeLines.join('\n');
      blocks.push(
        <div key={`code-${i}`} className="rey-md-pre-wrap">
          <div className="rey-md-pre-head">
            <span>{lang === 'mermaid' ? 'Mermaid Diagram Source' : lang}</span>
            <button
              type="button"
              onClick={() => navigator.clipboard?.writeText(codeText).catch(() => {})}
            >
              Copy
            </button>
          </div>
          <pre className="rey-md-pre"><code>{codeText}</code></pre>
        </div>
      );
      continue;
    }

    // Blank line
    if (!line.trim()) {
      i += 1;
      continue;
    }

    // Horizontal rule
    if (/^(-{3,}|\*{3,}|_{3,})\s*$/.test(line.trim())) {
      blocks.push(<hr key={`hr-${i}`} className="rey-md-hr" />);
      i += 1;
      continue;
    }

    // Heading
    const heading = line.match(/^(#{1,4})\s+(.+)$/);
    if (heading) {
      const level = heading[1].length;
      const text = heading[2];
      const Tag = level === 1 ? 'h1' : level === 2 ? 'h2' : level === 3 ? 'h3' : 'h4';
      blocks.push(<Tag key={`h-${i}`} className={`rey-md-h${level}`}>{renderInline(text, `h-${i}`)}</Tag>);
      i += 1;
      continue;
    }

    // Blockquote
    if (/^>\s?/.test(line)) {
      const qLines = [];
      while (i < lines.length && /^>\s?/.test(lines[i])) {
        qLines.push(lines[i].replace(/^>\s?/, ''));
        i += 1;
      }
      blocks.push(
        <blockquote key={`bq-${i}`} className="rey-md-quote">
          {qLines.map((ql, idx) => (
            <p key={idx}>{renderInline(ql, `bq-${i}-${idx}`)}</p>
          ))}
        </blockquote>
      );
      continue;
    }

    // Table
    if (
      line.includes('|') &&
      i + 1 < lines.length &&
      /^\s*\|?(\s*:?-{2,}:?\s*\|)+\s*:?-{2,}:?\s*\|?\s*$/.test(lines[i + 1])
    ) {
      const header = parseTableRow(line);
      i += 2; // skip header + divider
      const bodyRows = [];
      while (i < lines.length && lines[i].includes('|') && lines[i].trim()) {
        bodyRows.push(parseTableRow(lines[i]));
        i += 1;
      }
      blocks.push(
        <div key={`tbl-${i}`} className="rey-md-table-wrap">
          <table className="rey-md-table">
            <thead>
              <tr>
                {header.map((cell, ci) => (
                  <th key={ci}>{renderInline(cell, `th-${i}-${ci}`)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {bodyRows.map((row, ri) => (
                <tr key={ri}>
                  {header.map((_, ci) => (
                    <td key={ci}>{renderInline(row[ci] || '', `td-${i}-${ri}-${ci}`)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
      continue;
    }

    // Unordered / Checklist
    if (/^\s*[-*]\s+/.test(line)) {
      const listItems = [];
      while (i < lines.length && /^\s*[-*]\s+/.test(lines[i])) {
        const rawItem = lines[i].replace(/^\s*[-*]\s+/, '');
        const checkMatch = rawItem.match(/^\[(x|X| )\]\s+(.+)$/);
        if (checkMatch) {
          const checked = checkMatch[1].toLowerCase() === 'x';
          listItems.push(
            <li key={i} className={`rey-md-check ${checked ? 'is-done' : ''}`}>
              <span className="rey-md-check-box">{checked ? '✓' : ''}</span>
              <span>{renderInline(checkMatch[2], `li-${i}`)}</span>
            </li>
          );
        } else {
          listItems.push(<li key={i}>{renderInline(rawItem, `li-${i}`)}</li>);
        }
        i += 1;
      }
      blocks.push(<ul key={`ul-${i}`} className="rey-md-ul">{listItems}</ul>);
      continue;
    }

    // Ordered list
    if (/^\s*\d+\.\s+/.test(line)) {
      const listItems = [];
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
        const rawItem = lines[i].replace(/^\s*\d+\.\s+/, '');
        listItems.push(<li key={i}>{renderInline(rawItem, `ol-${i}`)}</li>);
        i += 1;
      }
      blocks.push(<ol key={`ol-${i}`} className="rey-md-ol">{listItems}</ol>);
      continue;
    }

    // Paragraph (collect consecutive plain lines)
    const pLines = [];
    while (
      i < lines.length &&
      lines[i].trim() &&
      !/^```/.test(lines[i]) &&
      !/^#{1,4}\s+/.test(lines[i]) &&
      !/^>\s?/.test(lines[i]) &&
      !/^\s*[-*]\s+/.test(lines[i]) &&
      !/^\s*\d+\.\s+/.test(lines[i])
    ) {
      pLines.push(lines[i]);
      i += 1;
    }
    blocks.push(
      <p key={`p-${i}`} className="rey-md-p">
        {renderInline(pLines.join(' '), `p-${i}`)}
      </p>
    );
  }

  return <article className="rey-md-body">{blocks}</article>;
};

const SpecMarkdownView = ({
  title,
  value,
  onChange,
  placeholder,
  extraActions,
  onSave,
  saving,
  dirty,
}) => {
  const [viewMode, setViewMode] = useState('preview');
  const [fullPage, setFullPage] = useState(false);

  useEffect(() => {
    if (!fullPage) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') setFullPage(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [fullPage]);

  const containerClass = fullPage ? 'rey-md-fullscreen' : 'rey-md-workspace';

  return (
    <div className={containerClass}>
      <div className="rey-md-toolbar">
        <div className="rey-md-toolbar-left">
          {fullPage && title && <strong className="rey-md-fs-title">{title}</strong>}
          <div className="rey-sub-switch" role="tablist" aria-label="Markdown view mode">
            {[
              { k: 'preview', l: 'Preview' },
              { k: 'split', l: 'Split' },
              { k: 'raw', l: 'Raw' },
            ].map((m) => (
              <button
                key={m.k}
                type="button"
                role="tab"
                aria-selected={viewMode === m.k}
                className={`rey-sub-switch-btn ${viewMode === m.k ? 'is-active' : ''}`}
                onClick={() => setViewMode(m.k)}
              >
                {m.l}
              </button>
            ))}
          </div>
        </div>
        <div className="rey-md-toolbar-right">
          {extraActions}
          {fullPage && onSave && (
            <button
              type="button"
              className="rey-pill-btn rey-pill-primary rey-btn-sm"
              disabled={saving}
              onClick={onSave}
            >
              {saving ? 'Saving...' : dirty ? 'Save*' : 'Save'}
            </button>
          )}
          <button
            type="button"
            className="rey-pill-btn rey-pill-secondary rey-btn-sm"
            onClick={() => setFullPage((v) => !v)}
          >
            {fullPage ? Icons.x : Icons.arrowUpRight}
            <span>{fullPage ? 'Exit Full Page' : 'Full Page'}</span>
          </button>
        </div>
      </div>

      <div className={`rey-md-stage is-${viewMode}`}>
        {(viewMode === 'raw' || viewMode === 'split') && (
          <textarea
            rows={fullPage ? 28 : 18}
            spellCheck={false}
            className="rey-mono-textarea rey-spec-editor rey-md-editor"
            value={value || ''}
            onChange={(e) => onChange(e.target.value)}
            placeholder={placeholder}
          />
        )}
        {(viewMode === 'preview' || viewMode === 'split') && (
          <div className="rey-md-preview-card">
            <MarkdownPreview content={value} />
          </div>
        )}
      </div>
    </div>
  );
};

export default SpecMarkdownView;
