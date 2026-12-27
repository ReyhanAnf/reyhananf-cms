import React, { useEffect, useRef, useState } from 'react';
import { FormGroup, Label } from '@adminjs/design-system';

const TinyMceEditor = (props) => {
  const { property, record, onChange } = props;
  const textareaRef = useRef(null);
  const editorRef = useRef(null);
  const [ready, setReady] = useState(false);
  const value = record?.params?.[property.path] ?? '';

  useEffect(() => {
    let mounted = true;

    const loadScript = () => {
      if (window.tinymce) return Promise.resolve();
      return new Promise((resolve, reject) => {
        const existing = document.querySelector('script[data-tinymce-selfhost]');
        if (existing) {
          existing.addEventListener('load', resolve);
          existing.addEventListener('error', reject);
          return;
        }
        const script = document.createElement('script');
        script.src = '/vendor/tinymce/tinymce.min.js';
        script.async = true;
        script.dataset.tinymceSelfhost = 'true';
        script.onload = resolve;
        script.onerror = reject;
        document.head.appendChild(script);
      });
    };

    loadScript()
      .then(() => {
        if (!mounted || !textareaRef.current || !window.tinymce) return;
        window.tinymce.init({
          target: textareaRef.current,
          base_url: '/vendor/tinymce',
          suffix: '.min',
          license_key: 'gpl',
          height: 460,
          menubar: false,
          branding: false,
          promotion: false,
          plugins: 'lists link image table code codesample blockquote wordcount autolink',
          toolbar:
            'undo redo | blocks | bold italic underline strikethrough | bullist numlist blockquote | link image table codesample code | removeformat',
          content_style:
            'body { font-family: "Plus Jakarta Sans", system-ui, sans-serif; font-size: 15px; line-height: 1.7; color: #10151e; padding: 12px; } img { max-width: 100%; height: auto; } pre { background: #10151e; color: #f5f7fa; padding: 14px; border-radius: 10px; overflow: auto; }',
          images_upload_handler: async (blobInfo) => {
            const formData = new FormData();
            formData.append('file', blobInfo.blob(), blobInfo.filename());
            const res = await fetch('/api/v1/admin/upload/image', {
              method: 'POST',
              credentials: 'include',
              body: formData,
            });
            if (!res.ok) {
              throw new Error('Image upload failed');
            }
            const data = await res.json();
            return data.location || data.url;
          },
          setup: (editor) => {
            editorRef.current = editor;
            editor.on('init', () => {
              setReady(true);
              if (value) editor.setContent(value);
            });
            editor.on('change keyup undo redo', () => {
              onChange(property.path, editor.getContent());
            });
          },
        });
      })
      .catch((err) => {
        console.error('[TinyMCE] Failed to initialize:', err);
      });

    return () => {
      mounted = false;
      if (editorRef.current) {
        editorRef.current.remove();
        editorRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [property.path]);

  return (
    <FormGroup>
      <Label>{property.label || 'Article Content (TinyMCE Self-Hosted)'}</Label>
      <textarea
        ref={textareaRef}
        defaultValue={value}
        style={{
          width: '100%',
          minHeight: '360px',
          display: ready ? 'none' : 'block',
          padding: '12px',
          borderRadius: '8px',
          border: '1px solid #d1d5db',
          fontFamily: 'inherit',
        }}
        onChange={(e) => onChange(property.path, e.target.value)}
      />
    </FormGroup>
  );
};

export default TinyMceEditor;
