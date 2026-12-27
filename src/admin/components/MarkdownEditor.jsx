import React from 'react';
import { FormGroup, Label, Text } from '@adminjs/design-system';

const MarkdownEditor = (props) => {
  const { property, record, onChange } = props;
  const value = record?.params?.[property.path] ?? '';
  const hasFrontmatter = value.trimStart().startsWith('---');
  const lineCount = value ? value.split('\n').length : 0;

  return (
    <FormGroup>
      <Label>{property.label || 'SKILL.md (Raw Markdown)'}</Label>
      <textarea
        value={value}
        onChange={(e) => onChange(property.path, e.target.value)}
        spellCheck={false}
        placeholder={'---\nname: my-skill\ndescription: Short purpose\n---\n\n# My Skill\n'}
        style={{
          width: '100%',
          minHeight: '420px',
          padding: '14px',
          borderRadius: '10px',
          border: '1px solid #cbd5e1',
          backgroundColor: '#0f172a',
          color: '#f1f5f9',
          fontFamily: '"JetBrains Mono", ui-monospace, SFMono-Regular, monospace',
          fontSize: '13px',
          lineHeight: '1.6',
          resize: 'vertical',
        }}
      />
      <Text variant="sm" mt="sm" color="grey60">
        {lineCount} lines · {hasFrontmatter ? 'YAML frontmatter detected' : 'Tip: start with --- YAML frontmatter ---'}
      </Text>
    </FormGroup>
  );
};

export default MarkdownEditor;
