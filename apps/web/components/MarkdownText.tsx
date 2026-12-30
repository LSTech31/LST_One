"use client";

import React from "react";

interface MarkdownTextProps {
  content: string;
}

function renderInline(text: string, keyPrefix: string): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  const pattern = /(\*\*[^*]+\*\*|`[^`]+`|\*[^*\n]+\*)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let idx = 0;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (token.startsWith("**") && token.endsWith("**")) {
      nodes.push(
        <strong key={`${keyPrefix}-b-${idx}`} style={{ fontWeight: 700, color: "inherit" }}>
          {token.slice(2, -2)}
        </strong>
      );
    } else if (token.startsWith("`") && token.endsWith("`")) {
      nodes.push(
        <code
          key={`${keyPrefix}-c-${idx}`}
          style={{
            fontFamily: "var(--font-mono, ui-monospace, SFMono-Regular, Menlo, monospace)",
            fontSize: "0.84em",
            padding: "1px 6px",
            borderRadius: 5,
            background: "rgba(15, 23, 42, 0.08)",
            border: "1px solid var(--border-subtle)",
          }}
        >
          {token.slice(1, -1)}
        </code>
      );
    } else if (token.startsWith("*") && token.endsWith("*")) {
      nodes.push(
        <em key={`${keyPrefix}-i-${idx}`} style={{ fontStyle: "italic" }}>
          {token.slice(1, -1)}
        </em>
      );
    }
    lastIndex = pattern.lastIndex;
    idx += 1;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }
  return nodes;
}

function isTableSeparator(line: string): boolean {
  return /^\s*\|?[\s:|-]+\|[\s:|-]*$/.test(line) && line.includes("-");
}

function parseTableRow(line: string): string[] {
  const trimmed = line.trim().replace(/^\|/, "").replace(/\|$/, "");
  return trimmed.split("|").map((cell) => cell.trim());
}

export function MarkdownText({ content }: MarkdownTextProps) {
  const lines = content.replace(/\r\n/g, "\n").split("\n");
  const blocks: React.ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    // Fenced code block
    if (trimmed.startsWith("```")) {
      const lang = trimmed.slice(3).trim();
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length && !lines[i].trim().startsWith("```")) {
        codeLines.push(lines[i]);
        i += 1;
      }
      i += 1;
      blocks.push(
        <div
          key={`code-${i}`}
          style={{
            borderRadius: 10,
            background: "#0f172a",
            color: "#e2e8f0",
            overflow: "hidden",
            border: "1px solid rgba(148,163,184,0.2)",
          }}
        >
          {lang && (
            <div
              style={{
                fontSize: "0.69rem",
                textTransform: "uppercase",
                letterSpacing: "0.05em",
                color: "#94a3b8",
                padding: "0.35rem 0.8rem",
                borderBottom: "1px solid rgba(148,163,184,0.16)",
              }}
            >
              {lang}
            </div>
          )}
          <pre
            style={{
              margin: 0,
              padding: "0.8rem 0.9rem",
              overflowX: "auto",
              fontSize: "0.81rem",
              lineHeight: 1.55,
              fontFamily: "var(--font-mono, ui-monospace, SFMono-Regular, Menlo, monospace)",
            }}
          >
            <code>{codeLines.join("\n")}</code>
          </pre>
        </div>
      );
      continue;
    }

    // Markdown table
    if (
      trimmed.includes("|") &&
      i + 1 < lines.length &&
      isTableSeparator(lines[i + 1])
    ) {
      const headers = parseTableRow(trimmed);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim().includes("|") && lines[i].trim() !== "") {
        rows.push(parseTableRow(lines[i]));
        i += 1;
      }
      blocks.push(
        <div
          key={`tbl-${i}`}
          className="table-wrap"
          style={{
            borderRadius: 10,
            background: "var(--bg-surface)",
            border: "1px solid var(--border-subtle)",
            padding: "0.45rem 0.65rem",
          }}
        >
          <table className="table" style={{ fontSize: "0.83rem" }}>
            <thead>
              <tr>
                {headers.map((h, hi) => (
                  <th key={hi}>{renderInline(h, `th-${i}-${hi}`)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r, ri) => (
                <tr key={ri}>
                  {headers.map((_, ci) => (
                    <td key={ci}>{renderInline(r[ci] ?? "", `td-${i}-${ri}-${ci}`)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
      continue;
    }

    // Heading
    const headingMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const text = headingMatch[2];
      const size = level === 1 ? "1.12rem" : level === 2 ? "1.02rem" : "0.94rem";
      blocks.push(
        <div
          key={`h-${i}`}
          style={{
            fontWeight: 700,
            fontSize: size,
            lineHeight: 1.35,
            marginTop: blocks.length > 0 ? 4 : 0,
            color: "inherit",
          }}
        >
          {renderInline(text, `h-${i}`)}
        </div>
      );
      i += 1;
      continue;
    }

    // Horizontal rule
    if (/^[-*_]{3,}$/.test(trimmed)) {
      blocks.push(
        <hr
          key={`hr-${i}`}
          style={{
            border: "none",
            borderTop: "1px solid var(--border-subtle)",
            margin: "2px 0",
          }}
        />
      );
      i += 1;
      continue;
    }

    // Blockquote
    if (trimmed.startsWith("> ")) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith("> ")) {
        quoteLines.push(lines[i].trim().slice(2));
        i += 1;
      }
      blocks.push(
        <blockquote
          key={`bq-${i}`}
          style={{
            margin: 0,
            padding: "0.5rem 0.85rem",
            borderLeft: "3px solid #00abc9",
            background: "rgba(0, 171, 201, 0.08)",
            borderRadius: "0 8px 8px 0",
            fontSize: "0.86rem",
            lineHeight: 1.55,
          }}
        >
          {renderInline(quoteLines.join(" "), `bq-${i}`)}
        </blockquote>
      );
      continue;
    }

    // Unordered list
    if (/^[-*+]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^[-*+]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^[-*+]\s+/, ""));
        i += 1;
      }
      blocks.push(
        <ul
          key={`ul-${i}`}
          style={{
            margin: 0,
            paddingLeft: "1.25rem",
            display: "grid",
            gap: 4,
            fontSize: "0.89rem",
            lineHeight: 1.6,
          }}
        >
          {items.map((it, li) => (
            <li key={li}>{renderInline(it, `ul-${i}-${li}`)}</li>
          ))}
        </ul>
      );
      continue;
    }

    // Ordered list
    if (/^\d+\.\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^\d+\.\s+/, ""));
        i += 1;
      }
      blocks.push(
        <ol
          key={`ol-${i}`}
          style={{
            margin: 0,
            paddingLeft: "1.35rem",
            display: "grid",
            gap: 4,
            fontSize: "0.89rem",
            lineHeight: 1.6,
          }}
        >
          {items.map((it, li) => (
            <li key={li}>{renderInline(it, `ol-${i}-${li}`)}</li>
          ))}
        </ol>
      );
      continue;
    }

    // Paragraph (group consecutive plain lines)
    const paraLines: string[] = [trimmed];
    i += 1;
    while (i < lines.length) {
      const next = lines[i].trim();
      if (
        !next ||
        next.startsWith("```") ||
        next.startsWith("#") ||
        next.startsWith("> ") ||
        /^[-*+]\s+/.test(next) ||
        /^\d+\.\s+/.test(next) ||
        /^[-*_]{3,}$/.test(next) ||
        (next.includes("|") && i + 1 < lines.length && isTableSeparator(lines[i + 1]))
      ) {
        break;
      }
      paraLines.push(next);
      i += 1;
    }

    blocks.push(
      <p key={`p-${i}`} style={{ margin: 0, fontSize: "0.9rem", lineHeight: 1.65 }}>
        {renderInline(paraLines.join(" "), `p-${i}`)}
      </p>
    );
  }

  return <div style={{ display: "grid", gap: "0.65rem" }}>{blocks}</div>;
}
