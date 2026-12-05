import { useMemo } from 'react';
import { renderMathAndRichHtml } from '../utils/format.ts';

interface MathContentProps {
  content: string;
  className?: string;
}

export function MathContent({ content, className = '' }: MathContentProps) {
  const html = useMemo(() => renderMathAndRichHtml(content), [content]);
  return (
    <div
      dir="auto"
      className={`math-render-content ${className}`}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
