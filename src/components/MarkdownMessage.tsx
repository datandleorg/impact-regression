import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'

type Props = {
  content: string
  className?: string
}

export function MarkdownMessage({ content, className = '' }: Props) {
  if (!content.trim()) return null
  return (
    <div
      className={`prose prose-sm prose-slate max-w-none dark:prose-invert ${className}`.trim()}
    >
      <ReactMarkdown remarkPlugins={[remarkGfm]}>{content}</ReactMarkdown>
    </div>
  )
}
