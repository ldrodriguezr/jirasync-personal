// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { renderMarkdown, safeHref } from '../markdown';

describe('renderMarkdown', () => {
  it('renders markdown', () => {
    expect(renderMarkdown('**hi**')).toContain('<strong>hi</strong>');
  });

  it('strips scripts and event handlers', () => {
    const html = renderMarkdown('<img src=x onerror="alert(1)"><script>alert(2)</script>[x](javascript:alert(3))');
    expect(html).not.toMatch(/onerror|<script|javascript:/i);
  });

  it('makes links open safely in a new tab', () => {
    expect(renderMarkdown('[a](https://example.com)')).toMatch(/rel="noopener noreferrer"/);
  });
});

describe('safeHref', () => {
  it('keeps web links and neutralises everything else', () => {
    expect(safeHref('https://example.com/a')).toBe('https://example.com/a');
    expect(safeHref('javascript:alert(1)')).toBe('#');
  });
});
