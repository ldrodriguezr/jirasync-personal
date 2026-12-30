import DOMPurify from 'dompurify';
import { marked } from 'marked';

/**
 * Markdown → HTML that is safe to inject. Descriptions can contain text
 * imported from GitHub issues/PRs, so the output must always be sanitized.
 */
export function renderMarkdown(source: string): string {
  const html = marked.parse(source) as string;
  return DOMPurify.sanitize(html, { USE_PROFILES: { html: true } });
}

// Links open in a new tab without giving the target access to this window.
DOMPurify.addHook('afterSanitizeAttributes', (node) => {
  if (node.tagName === 'A') {
    node.setAttribute('target', '_blank');
    node.setAttribute('rel', 'noopener noreferrer');
  }
});

/** Only http(s) and mailto links are clickable; anything else (e.g. javascript:) is neutralised. */
export function safeHref(url: string): string {
  try {
    const parsed = new URL(url, window.location.origin);
    return ['http:', 'https:', 'mailto:'].includes(parsed.protocol) ? parsed.href : '#';
  } catch {
    return '#';
  }
}
