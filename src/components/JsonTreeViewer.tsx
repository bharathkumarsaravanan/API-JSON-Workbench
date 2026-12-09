import { useMemo, useState, type ReactNode } from 'react';
import { Check, Copy, Lock } from 'lucide-react';
import { appendJsonPath } from '../utils/formatters';

interface JsonTreeViewerProps {
  value: unknown;
  searchQuery: string;
  isPro: boolean;
  onRequirePro: () => void;
}

function highlightText(text: string, query: string): ReactNode {
  if (!query.trim()) return text;
  const lowerText = text.toLowerCase();
  const lowerQuery = query.toLowerCase();
  const parts: ReactNode[] = [];
  let cursor = 0;
  let idx = lowerText.indexOf(lowerQuery, cursor);
  let key = 0;

  while (idx !== -1) {
    if (idx > cursor) {
      parts.push(text.slice(cursor, idx));
    }
    parts.push(
      <mark
        key={key++}
        className="rounded-xs bg-[#fafafa] px-0.5 text-[#09090b]"
      >
        {text.slice(idx, idx + query.length)}
      </mark>,
    );
    cursor = idx + query.length;
    idx = lowerText.indexOf(lowerQuery, cursor);
  }

  if (cursor < text.length) {
    parts.push(text.slice(cursor));
  }
  return parts;
}

interface JsonRow {
  indent: number;
  label?: string;
  labelIsKey?: boolean;
  text: string;
  trailingComma: boolean;
  path: string;
}

function flattenJson(
  val: unknown,
  path: string,
  indent: number,
  keyLabel?: string,
  trailingComma: boolean = false,
): JsonRow[] {
  const rows: JsonRow[] = [];

  if (val === null || typeof val !== 'object') {
    const formattedVal =
      typeof val === 'string' ? JSON.stringify(val) : String(val);
    rows.push({
      indent,
      label: keyLabel,
      labelIsKey: keyLabel !== undefined,
      text: formattedVal,
      trailingComma,
      path,
    });
    return rows;
  }

  if (Array.isArray(val)) {
    if (val.length === 0) {
      rows.push({
        indent,
        label: keyLabel,
        labelIsKey: keyLabel !== undefined,
        text: '[]',
        trailingComma,
        path,
      });
      return rows;
    }

    rows.push({
      indent,
      label: keyLabel,
      labelIsKey: keyLabel !== undefined,
      text: '[',
      trailingComma: false,
      path,
    });

    val.forEach((item, idx) => {
      const childPath = appendJsonPath(path, idx);
      rows.push(
        ...flattenJson(
          item,
          childPath,
          indent + 1,
          undefined,
          idx < val.length - 1,
        ),
      );
    });

    rows.push({
      indent,
      text: ']',
      trailingComma,
      path,
    });
    return rows;
  }

  const entries = Object.entries(val as Record<string, unknown>);
  if (entries.length === 0) {
    rows.push({
      indent,
      label: keyLabel,
      labelIsKey: keyLabel !== undefined,
      text: '{}',
      trailingComma,
      path,
    });
    return rows;
  }

  rows.push({
    indent,
    label: keyLabel,
    labelIsKey: keyLabel !== undefined,
    text: '{',
    trailingComma: false,
    path,
  });

  entries.forEach(([k, v], idx) => {
    const childPath = appendJsonPath(path, k);
    rows.push(
      ...flattenJson(
        v,
        childPath,
        indent + 1,
        JSON.stringify(k),
        idx < entries.length - 1,
      ),
    );
  });

  rows.push({
    indent,
    text: '}',
    trailingComma,
    path,
  });
  return rows;
}

export function JsonTreeViewer({
  value,
  searchQuery,
  isPro,
  onRequirePro,
}: JsonTreeViewerProps) {
  const [copiedPath, setCopiedPath] = useState<string | null>(null);

  const rows = useMemo(() => flattenJson(value, '', 0), [value]);

  function handleCopyPath(path: string) {
    if (!isPro) {
      onRequirePro();
      return;
    }
    const finalPath = path || '$';
    void navigator.clipboard?.writeText(finalPath).catch(() => {});
    setCopiedPath(finalPath);
    window.setTimeout(() => {
      setCopiedPath((prev) => (prev === finalPath ? null : prev));
    }, 1500);
  }

  return (
    <div className="relative">
      {copiedPath && (
        <div className="sticky top-1 z-10 float-right mr-2 inline-flex items-center gap-1 rounded border border-[#22c55e]/40 bg-[#09090b] px-2 py-0.5 font-mono text-[10px] text-[#22c55e]">
          <Check className="h-3 w-3" />
          <span>Copied path: {copiedPath}</span>
        </div>
      )}

      <div className="max-h-80 overflow-auto p-3 font-mono text-[11px] leading-relaxed">
        {rows.map((row, index) => {
          const canCopy = Boolean(row.path);
          return (
            <div
              key={`${row.path}-${index}`}
              onClick={canCopy ? () => handleCopyPath(row.path) : undefined}
              title={
                canCopy
                  ? isPro
                    ? `Click to copy path: ${row.path}`
                    : 'Activate Pro to copy JSON paths'
                  : undefined
              }
              style={{ paddingLeft: `${row.indent * 14}px` }}
              className={`group flex items-center justify-between gap-2 rounded-xs px-1 ${
                canCopy
                  ? 'cursor-pointer hover:bg-zinc-900/90'
                  : ''
              }`}
            >
              <span className="min-w-0 break-all whitespace-pre-wrap">
                {row.label !== undefined && (
                  <>
                    <span className="text-[#fafafa]">
                      {highlightText(row.label, searchQuery)}
                    </span>
                    <span className="text-zinc-500">: </span>
                  </>
                )}
                <span
                  className={
                    row.text === '{' ||
                    row.text === '}' ||
                    row.text === '[' ||
                    row.text === ']' ||
                    row.text === '{}' ||
                    row.text === '[]'
                      ? 'text-zinc-500'
                      : row.text.startsWith('"')
                        ? 'text-zinc-300'
                        : 'text-[#fafafa]'
                  }
                >
                  {highlightText(row.text, searchQuery)}
                </span>
                {row.trailingComma && <span className="text-zinc-500">,</span>}
              </span>

              {canCopy && (
                <span className="inline-flex shrink-0 items-center gap-1 opacity-0 transition-opacity group-hover:opacity-100">
                  {isPro ? (
                    <>
                      <Copy className="h-2.5 w-2.5 text-zinc-400" />
                      <span className="text-[9px] text-zinc-400">path</span>
                    </>
                  ) : (
                    <Lock className="h-2.5 w-2.5 text-zinc-500" />
                  )}
                </span>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
