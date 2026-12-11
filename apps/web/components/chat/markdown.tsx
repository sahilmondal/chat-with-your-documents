"use client";

import { isValidElement, type ReactNode } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import type { Citation } from "@repo/ui-clients";
import { cn } from "cn";
import { Badge } from "@/components/ui/badge";
import {
  CodeBlock,
  CodeBlockActions,
  CodeBlockContent,
  CodeBlockCopyButton,
  CodeBlockHeader,
  CodeBlockTitle,
} from "@/components/ui/code-block";

const CITE_HREF_PREFIX = "#doclens-cite-";

/**
 * Converts valid `[n]` citation markers outside code fences and inline code into
 * markdown links (`[n](#doclens-cite-n)`), preserving full GFM block structure
 * (tables, lists, headings) across the whole response.
 */
function injectCitationLinks(markdown: string, citations: Citation[]): string {
  if (citations.length === 0) return markdown;
  const validIndices = new Set(citations.map((c) => c.index));

  // Split by fenced code blocks and inline code spans so code samples stay untouched.
  const segments = markdown.split(/(```[\s\S]*?```|`[^`\n]+`)/g);
  return segments
    .map((segment, idx) => {
      if (idx % 2 === 1) return segment;
      return segment.replace(/\[(\d+)\](?!\()/g, (full, numStr: string) => {
        const num = Number(numStr);
        return validIndices.has(num) ? `[${num}](${CITE_HREF_PREFIX}${num})` : full;
      });
    })
    .join("");
}

function extractCodeText(children: ReactNode): { code: string; language?: string } {
  if (isValidElement<{ className?: string; children?: ReactNode }>(children)) {
    const className = children.props.className ?? "";
    const langMatch = /language-([^\s]+)/.exec(className);
    const raw = children.props.children;
    const text = Array.isArray(raw) ? raw.join("") : typeof raw === "string" ? raw : "";
    return { code: text.replace(/\n$/, ""), language: langMatch?.[1] };
  }
  const text = typeof children === "string" ? children : "";
  return { code: text.replace(/\n$/, "") };
}

/**
 * Renders assistant Markdown with GFM tables, shadcn CodeBlock for fenced code,
 * and interactive inline `[n]` citation badges.
 */
export function Markdown({
  text,
  citations = [],
  onCite,
  inline = false,
  streaming = false,
  className,
}: {
  text: string;
  citations?: Citation[];
  onCite?: (citation: Citation) => void;
  inline?: boolean;
  streaming?: boolean;
  className?: string;
}) {
  const prepared = citations.length > 0 && onCite ? injectCitationLinks(text, citations) : text;

  return (
    <div
      className={cn(
        "min-w-0 text-[15px] leading-relaxed wrap-break-word",
        inline ? "[&_p]:inline" : "[&_p]:my-2.5 [&_p:first-child]:mt-0 [&_p:last-child]:mb-0",
        "[&_ul]:my-2.5 [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:my-2.5 [&_ol]:list-decimal [&_ol]:pl-5 [&_li]:my-1",
        "[&_h1]:mt-4 [&_h1]:mb-1.5 [&_h1]:text-base [&_h1]:font-semibold",
        "[&_h2]:mt-3.5 [&_h2]:mb-1.5 [&_h2]:text-[15px] [&_h2]:font-semibold",
        "[&_h3]:mt-3 [&_h3]:mb-1 [&_h3]:text-sm [&_h3]:font-semibold",
        "[&_h4]:mt-2.5 [&_h4]:mb-1 [&_h4]:text-sm [&_h4]:font-medium",
        "[&_blockquote]:my-3 [&_blockquote]:border-l-2 [&_blockquote]:border-primary/40 [&_blockquote]:pl-3.5 [&_blockquote]:text-muted-foreground",
        "[&_:not(pre)>code]:rounded-md [&_:not(pre)>code]:bg-muted [&_:not(pre)>code]:px-1.5 [&_:not(pre)>code]:py-0.5 [&_:not(pre)>code]:font-mono [&_:not(pre)>code]:text-[0.82em]",
        "[&_hr]:my-4 [&_hr]:border-border",
        className,
      )}
    >
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          ...(inline ? { p: ({ children }) => <>{children}</> } : {}),
          pre: ({ children }) => {
            const { code, language } = extractCodeText(children);
            return (
              <CodeBlock className="my-3">
                {language ? (
                  <CodeBlockHeader>
                    <CodeBlockTitle className="font-mono text-xs uppercase text-muted-foreground">
                      {language}
                    </CodeBlockTitle>
                    <CodeBlockActions>
                      <CodeBlockCopyButton value={code} />
                    </CodeBlockActions>
                  </CodeBlockHeader>
                ) : (
                  <CodeBlockActions>
                    <CodeBlockCopyButton value={code} />
                  </CodeBlockActions>
                )}
                <CodeBlockContent wrap className="max-h-96">
                  {code}
                </CodeBlockContent>
              </CodeBlock>
            );
          },
          table: ({ children }) => (
            <div className="my-3 overflow-x-auto rounded-xl border border-border bg-card">
              <table className="w-full border-collapse text-sm">{children}</table>
            </div>
          ),
          thead: ({ children }) => <thead className="bg-muted/60">{children}</thead>,
          th: ({ children }) => (
            <th className="border-b border-border px-3 py-2 text-left text-xs font-semibold text-foreground">
              {children}
            </th>
          ),
          td: ({ children }) => (
            <td className="border-b border-border/70 px-3 py-2 align-top last:border-b-0">{children}</td>
          ),
          a: ({ children, href }) => {
            if (href?.startsWith(CITE_HREF_PREFIX) && onCite) {
              const num = Number(href.slice(CITE_HREF_PREFIX.length));
              const citation = citations.find((item) => item.index === num);
              if (citation) {
                return (
                  <Badge
                    variant="secondary"
                    render={
                      <button
                        type="button"
                        onClick={() => onCite(citation)}
                        aria-label={`Open source ${citation.index}${citation.pageNumber ? `, page ${citation.pageNumber}` : ""}`}
                      />
                    }
                    className="mx-0.5 cursor-pointer align-baseline font-mono text-[11px] font-medium transition-colors hover:bg-primary hover:text-primary-foreground"
                  >
                    [{citation.index}]
                  </Badge>
                );
              }
            }
            const isSafeExternal = Boolean(href && /^(https?:|mailto:)/i.test(href));
            if (!isSafeExternal) {
              return <span>{children}</span>;
            }
            return (
              <a
                href={href}
                target="_blank"
                rel="noopener noreferrer"
                className="text-primary underline underline-offset-4 hover:opacity-80"
              >
                {children}
              </a>
            );
          },
        }}
      >
        {prepared}
      </ReactMarkdown>
      {streaming && text.length > 0 ? (
        <span
          aria-hidden="true"
          className="ml-1 inline-block h-4 w-1.5 translate-y-0.5 animate-pulse rounded-full bg-primary align-baseline"
        />
      ) : null}
    </div>
  );
}
