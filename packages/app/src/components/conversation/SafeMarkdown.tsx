import Markdown from 'react-markdown';
import { safeMarkdownUrl } from './safeMarkdownUrl';

export function SafeMarkdown({ children }: { children: string }) {
  return <Markdown urlTransform={safeMarkdownUrl}>{children}</Markdown>;
}
