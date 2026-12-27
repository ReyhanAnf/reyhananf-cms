import React, { useState } from 'react';
import { ApiClient } from 'adminjs';
import { useNavigate } from 'react-router-dom';
import {
  ConfirmModal,
  Icons,
  LightboxModal,
  TextPreviewModal,
  ToastStack,
  extractFlatArray,
  extractFlatAttachments,
  formatBytes,
  formatRelativeDate,
  getImageUrl,
  useToast,
} from './ui';

const LABELS = {
  projects: { singular: 'Project', plural: 'Projects' },
  articles: { singular: 'Article', plural: 'Articles' },
  design_refs: { singular: 'Design Reference', plural: 'Design References' },
  skills: { singular: 'Skill', plural: 'Skills' },
};

const SmartShow = (props) => {
  const { resource, record } = props;
  const navigate = useNavigate();
  const { toasts, push, dismiss } = useToast();
  const resourceId = resource.id;
  const labelMeta = LABELS[resourceId] || { singular: resourceId, plural: resourceId };
  const p = record?.params || {};

  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [lightbox, setLightbox] = useState(null);
  const [aiPreview, setAiPreview] = useState(null);

  const title = p.title || p.name || `#${record?.id}`;
  const tags =
    resourceId === 'projects'
      ? extractFlatArray(p, 'tech_tags')
      : extractFlatArray(p, 'tags');
  const attachments = resourceId === 'design_refs' ? extractFlatAttachments(p, 'attachments') : [];
  const gallery = resourceId === 'projects' ? extractFlatAttachments(p, 'gallery') : [];
  const coverUrl =
    resourceId === 'design_refs'
      ? getImageUrl(p.screenshot_image)
      : getImageUrl(p.cover_image);

  const editUrl = `/admin/resources/${resourceId}/records/${record?.id}/edit`;
  const listUrl = `/admin/resources/${resourceId}`;

  const handleDelete = async () => {
    setDeleting(true);
    try {
      const api = new ApiClient();
      await api.recordAction({ resourceId, recordId: record.id, actionName: 'delete' });
      push(`Deleted "${title}".`, 'success', 'Removed');
      window.setTimeout(() => navigate(listUrl), 350);
    } catch (err) {
      push(err instanceof Error ? err.message : 'Failed to delete record', 'error');
      setDeleting(false);
    }
  };

  const handleCopyAi = async () => {
    try {
      if (resourceId === 'design_refs') {
        const res = await fetch(`/api/v1/admin/design-refs/${record.id}/ai-bundle`, {
          credentials: 'include',
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to build AI brief');
        setAiPreview({
          title: `AI Design Brief: ${title}`,
          subtitle: 'Includes notes, tags, cover URL, asset list, and inline text files.',
          text: data.markdown,
          downloadHref: `/api/v1/admin/design-refs/${record.id}/download`,
        });
        return;
      }

      const clean = { ...p };
      if (resourceId === 'projects') clean.tech_tags = tags;
      if (resourceId === 'articles') clean.tags = tags;
      delete clean.id;
      delete clean.created_at;
      delete clean.updated_at;
      await navigator.clipboard.writeText(JSON.stringify(clean, null, 2));
      push('Record JSON copied to clipboard.', 'success', 'Copied');
    } catch (err) {
      push(err instanceof Error ? err.message : 'Could not copy AI data', 'error');
    }
  };

  const handleCopyPreviewText = async () => {
    if (!aiPreview?.text) return;
    try {
      await navigator.clipboard.writeText(aiPreview.text);
      push('AI brief copied. Ready to paste.', 'success', 'Copied for AI');
    } catch {
      push('Clipboard blocked. Select text manually.', 'error');
    }
  };

  return (
    <div className="rey-dash">
      <div className="rey-dash-inner">
        <header className="rey-dash-header">
          <div>
            <a href={listUrl} className="rey-back-link">
              {Icons.arrowLeft}
              <span>Back to {labelMeta.plural}</span>
            </a>
            <p className="rey-eyebrow">
              <span className="rey-eyebrow-num">VIEW</span> / {resourceId} #{record?.id}
            </p>
            <h1 className="rey-title">{title}</h1>
            <p className="rey-subtitle">
              {p.summary || p.excerpt || p.source_url || p.slug || ''}
            </p>
          </div>

          <div className="rey-header-actions">
            {resourceId === 'projects' && gallery.length > 0 && (
              <>
                <div className="rey-divider" />
                <div className="rey-field">
                  <span className="rey-label">Project Gallery ({gallery.length})</span>
                  <div className="rey-gallery-grid">
                    {gallery.map((img, idx) => {
                      const imgUrl = img.url || getImageUrl(img.filename, 'uploads');
                      return (
                        <div key={`${img.filename}-${idx}`} className="rey-att-card">
                          <button
                            type="button"
                            className="rey-att-thumb"
                            onClick={() =>
                              setLightbox({
                                src: imgUrl,
                                alt: img.original_name || img.filename,
                                caption: img.caption || img.original_name || '',
                              })
                            }
                          >
                            <img src={imgUrl} alt={img.original_name || ''} />
                          </button>
                          <div className="rey-att-info">
                            <strong title={img.original_name || img.filename}>
                              {img.caption || img.original_name || img.filename}
                            </strong>
                            <span>{formatBytes(img.size)}</span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </>
            )}

            {resourceId === 'design_refs' && (
              <a
                href={`/api/v1/admin/design-refs/${record?.id}/download`}
                className="rey-pill-btn rey-pill-secondary"
              >
                {Icons.download}
                <span>Download ZIP</span>
              </a>
            )}
            <button type="button" className="rey-pill-btn rey-pill-secondary" onClick={handleCopyAi}>
              {Icons.copy}
              <span>{resourceId === 'design_refs' ? 'Copy for AI' : 'Copy JSON'}</span>
            </button>
            <a href={editUrl} className="rey-pill-btn rey-pill-primary">
              {Icons.edit}
              <span>Edit</span>
            </a>
            <button
              type="button"
              className="rey-pill-btn rey-pill-danger-outline"
              onClick={() => setConfirmDelete(true)}
            >
              {Icons.trash}
              <span>Delete</span>
            </button>
          </div>
        </header>

        <div className="rey-form-grid">
          <div className="rey-panel rey-form-card">
            <div className="rey-card-head">
              <h2 className="rey-card-title">Overview</h2>
              <span className={`rey-status ${p.status === 'published' ? 'is-live' : 'is-draft'}`}>
                <span className="rey-status-dot" />
                <span>{p.status === 'published' ? 'Published' : 'Draft'}</span>
              </span>
            </div>

            {coverUrl && (
              <button
                type="button"
                className="rey-show-cover"
                onClick={() => setLightbox({ src: coverUrl, alt: title, caption: title })}
              >
                <img src={coverUrl} alt={title} />
              </button>
            )}

            {(p.summary || p.excerpt || p.notes) && (
              <div className="rey-field">
                <span className="rey-label">
                  {resourceId === 'design_refs' ? 'Design Notes' : resourceId === 'articles' ? 'Excerpt' : 'Summary'}
                </span>
                <p className="rey-show-prose">{p.summary || p.excerpt || p.notes}</p>
              </div>
            )}

            {resourceId === 'articles' && p.content_html && (
              <>
                <div className="rey-divider" />
                <div className="rey-field">
                  <span className="rey-label">Article Content Preview</span>
                  <div
                    className="rey-show-html"
                    dangerouslySetInnerHTML={{ __html: p.content_html }}
                  />
                </div>
              </>
            )}

            {resourceId === 'skills' && (
              <>
                <div className="rey-divider" />
                <div className="rey-field">
                  <span className="rey-label">SKILL.md</span>
                  <pre className="rey-modal-code" style={{ maxHeight: '460px' }}>
                    {p.skill_md || '(Empty)'}
                  </pre>
                </div>
              </>
            )}

            {resourceId === 'projects' && gallery.length > 0 && (
              <>
                <div className="rey-divider" />
                <div className="rey-field">
                  <span className="rey-label">Project Gallery ({gallery.length})</span>
                  <div className="rey-gallery-grid">
                    {gallery.map((img, idx) => {
                      const imgUrl = img.url || getImageUrl(img.filename, 'uploads');
                      return (
                        <div key={`${img.filename}-${idx}`} className="rey-att-card">
                          <button
                            type="button"
                            className="rey-att-thumb"
                            onClick={() =>
                              setLightbox({
                                src: imgUrl,
                                alt: img.original_name || img.filename,
                                caption: img.caption || img.original_name || '',
                              })
                            }
                          >
                            <img src={imgUrl} alt={img.original_name || ''} />
                          </button>
                          <div className="rey-att-info">
                            <strong title={img.original_name || img.filename}>
                              {img.caption || img.original_name || img.filename}
                            </strong>
                            <span>{formatBytes(img.size)}</span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </>
            )}

            {resourceId === 'design_refs' && (
              <>
                <div className="rey-divider" />
                <div className="rey-field">
                  <div className="rey-card-head" style={{ paddingBottom: '10px', borderBottom: 'none' }}>
                    <span className="rey-label">Attached Images &amp; Files ({attachments.length})</span>
                    <a href={editUrl} className="rey-inline-link">Manage files</a>
                  </div>

                  {attachments.length === 0 ? (
                    <p className="rey-hint">
                      No extra attachments yet. Edit this reference to upload multiple screenshots, PDFs, notes, or ZIP assets.
                    </p>
                  ) : (
                    <div className="rey-gallery-grid">
                      {attachments.map((att, idx) => {
                        const attUrl = att.url || getImageUrl(att.filename, 'design-assets');
                        const isImg = att.kind === 'image' || /\.(jpe?g|png|webp|gif)$/i.test(att.original_name || att.filename || '');
                        return (
                          <div key={`${att.filename}-${idx}`} className="rey-att-card">
                            {isImg ? (
                              <button
                                type="button"
                                className="rey-att-thumb"
                                onClick={() =>
                                  setLightbox({
                                    src: attUrl,
                                    alt: att.original_name || att.filename,
                                    caption: att.caption || att.original_name || att.filename,
                                  })
                                }
                              >
                                <img src={attUrl} alt={att.original_name || ''} />
                              </button>
                            ) : (
                              <a href={attUrl} className="rey-att-file-box" download>
                                {Icons.paperclip}
                                <span>{(att.original_name || att.filename || 'file').split('.').pop()?.toUpperCase()}</span>
                              </a>
                            )}
                            <div className="rey-att-info">
                              <strong title={att.original_name || att.filename}>
                                {att.original_name || att.filename}
                              </strong>
                              <span>{formatBytes(att.size)}{att.caption ? ` - ${att.caption}` : ''}</span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </>
            )}

            {tags.length > 0 && (
              <>
                <div className="rey-divider" />
                <div className="rey-field">
                  <span className="rey-label">{resourceId === 'projects' ? 'Tech Stack' : 'Tags'}</span>
                  <div className="rey-chip-row">
                    {tags.map((tag) => (
                      <span key={tag} className="rey-tag-chip" style={{ paddingRight: '10px' }}>
                        {tag}
                      </span>
                    ))}
                  </div>
                </div>
              </>
            )}
          </div>

          <div className="rey-form-side">
            <div className="rey-panel rey-form-card">
              <div className="rey-card-head">
                <h2 className="rey-card-title">Metadata</h2>
                <span className="rey-card-meta">ID #{record?.id}</span>
              </div>

              <dl className="rey-meta-list">
                {p.slug && (
                  <div>
                    <dt>Slug</dt>
                    <dd className="rey-mono-text">{p.slug}</dd>
                  </div>
                )}
                {resourceId === 'projects' && (
                  <div>
                    <dt>Type</dt>
                    <dd>{p.kind === 'playground' ? 'Playground' : 'Selected Work'}</dd>
                  </div>
                )}
                {p.category && (
                  <div>
                    <dt>Category</dt>
                    <dd>{p.category}</dd>
                  </div>
                )}
                {resourceId === 'projects' && (
                  <div>
                    <dt>Featured</dt>
                    <dd>{p.is_featured === true || p.is_featured === 1 || p.is_featured === '1' ? 'Yes' : 'No'}</dd>
                  </div>
                )}
                {resourceId === 'skills' && (
                  <>
                    <div>
                      <dt>Version</dt>
                      <dd className="rey-mono-text">v{p.version || '1.0.0'}</dd>
                    </div>
                    <div>
                      <dt>Downloads</dt>
                      <dd className="rey-mono-text">{p.download_count ?? 0}</dd>
                    </div>
                    {p.checksum_sha256 && (
                      <div>
                        <dt>SHA-256</dt>
                        <dd className="rey-mono-text" style={{ wordBreak: 'break-all' }}>{p.checksum_sha256}</dd>
                      </div>
                    )}
                  </>
                )}
                {p.sort_order !== undefined && (
                  <div>
                    <dt>Sort Order</dt>
                    <dd className="rey-mono-text">{p.sort_order}</dd>
                  </div>
                )}
                <div>
                  <dt>Updated</dt>
                  <dd>{formatRelativeDate(p.updated_at)}</dd>
                </div>
              </dl>
            </div>

            {(p.live_url || p.repo_url || p.source_url) && (
              <div className="rey-panel rey-form-card">
                <div className="rey-card-head">
                  <h2 className="rey-card-title">Links</h2>
                </div>
                <div className="rey-link-stack">
                  {p.source_url && (
                    <a href={p.source_url} target="_blank" rel="noopener noreferrer" className="rey-ext-link">
                      <span>Open Source URL</span>
                      {Icons.arrowUpRight}
                    </a>
                  )}
                  {p.live_url && (
                    <a href={p.live_url} target="_blank" rel="noopener noreferrer" className="rey-ext-link">
                      <span>Open Live Site</span>
                      {Icons.arrowUpRight}
                    </a>
                  )}
                  {p.repo_url && (
                    <a href={p.repo_url} target="_blank" rel="noopener noreferrer" className="rey-ext-link">
                      <span>Open Repository</span>
                      {Icons.arrowUpRight}
                    </a>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      <ConfirmModal
        open={confirmDelete}
        danger
        loading={deleting}
        title={`Delete "${title}"?`}
        description="This action permanently removes the record from MySQL."
        confirmLabel="Delete record"
        onConfirm={handleDelete}
        onCancel={() => setConfirmDelete(false)}
      />

      <LightboxModal
        src={lightbox?.src}
        alt={lightbox?.alt}
        caption={lightbox?.caption}
        onClose={() => setLightbox(null)}
      />

      <TextPreviewModal
        open={Boolean(aiPreview)}
        title={aiPreview?.title || ''}
        subtitle={aiPreview?.subtitle}
        text={aiPreview?.text || ''}
        downloadHref={aiPreview?.downloadHref}
        onCopy={handleCopyPreviewText}
        onClose={() => setAiPreview(null)}
      />

      <ToastStack toasts={toasts} onDismiss={dismiss} />
    </div>
  );
};

export default SmartShow;
