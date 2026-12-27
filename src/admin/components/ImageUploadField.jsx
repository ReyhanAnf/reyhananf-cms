import React, { useState } from 'react';
import { Box, Button, FormGroup, Label, Text } from '@adminjs/design-system';

const ImageUploadField = (props) => {
  const { property, record, onChange } = props;
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const current = record?.params?.[property.path] ?? '';

  const handleFileChange = async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setError('');
    setUploading(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      const res = await fetch('/api/v1/admin/upload/image', {
        method: 'POST',
        credentials: 'include',
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Upload failed');
      onChange(property.path, data.filename);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed');
    } finally {
      setUploading(false);
    }
  };

  const previewUrl =
    current && (current.startsWith('http://') || current.startsWith('https://') || current.startsWith('/'))
      ? current
      : current
      ? `/uploads/${current}`
      : null;

  return (
    <FormGroup>
      <Label>{property.label || 'Image'}</Label>
      <Box flex flexDirection="column" gap="default">
        <input
          type="text"
          value={current}
          onChange={(e) => onChange(property.path, e.target.value)}
          placeholder="Upload below or paste full https:// URL"
          style={{
            width: '100%',
            height: '44px',
            padding: '0 12px',
            borderRadius: '8px',
            border: '1px solid #cbd5e1',
          }}
        />
        <Box flex flexDirection="row" alignItems="center" gap="default">
          <input type="file" accept="image/jpeg,image/png,image/webp" onChange={handleFileChange} disabled={uploading} />
          {current && (
            <Button type="button" size="sm" variant="text" onClick={() => onChange(property.path, '')}>
              Clear
            </Button>
          )}
        </Box>
        {uploading && <Text variant="sm">Uploading image...</Text>}
        {error && <Text variant="sm" color="error">{error}</Text>}
        {previewUrl && (
          <img
            src={previewUrl}
            alt="Preview"
            style={{
              maxWidth: '320px',
              maxHeight: '180px',
              objectFit: 'cover',
              borderRadius: '10px',
              border: '1px solid #e2e8f0',
            }}
          />
        )}
      </Box>
    </FormGroup>
  );
};

export default ImageUploadField;
