import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

/**
 * Renders document text. Raw HTML in documents is NOT rendered (react-markdown's default),
 * because documents are untrusted content written by other people.
 */
export function DocMarkdown({ children }: { children: string }) {
  return (
    <div className="doc-text">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          table: (props) => (
            <div className="table-wrap">
              <table {...props} />
            </div>
          ),
          a: ({ children, href }) => (
            <a href={href} target="_blank" rel="noopener noreferrer nofollow" className="text-accent underline">
              {children}
            </a>
          ),
          img: () => null,
        }}
      >
        {children}
      </ReactMarkdown>
    </div>
  );
}
