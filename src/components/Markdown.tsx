import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

/** Renders Markdown from capabilities and the model. Raw HTML is not rendered. */
export function Markdown({ children, className = "md" }: { children: string; className?: string }) {
  return (
    <div className={className}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{ a: ({ href, children: text }) => <a href={href} rel="noopener noreferrer nofollow" target="_blank">{text}</a> }}
      >
        {children}
      </ReactMarkdown>
    </div>
  );
}
