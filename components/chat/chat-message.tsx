import type { ReactNode } from "react";

function renderInline(value: string): ReactNode[] {
  const tokens = value.split(/(\*\*[^*]+\*\*|\*[^*]+\*)/g).filter(Boolean);
  return tokens.map((token, index) => {
    if (token.startsWith("**") && token.endsWith("**")) {
      return <strong key={index}>{token.slice(2, -2)}</strong>;
    }
    if (token.startsWith("*") && token.endsWith("*")) {
      return <em key={index}>{token.slice(1, -1)}</em>;
    }
    return token;
  });
}

function isTableSeparator(line: string) {
  return /^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)+\|?\s*$/.test(line);
}

function splitCells(line: string) {
  return line.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((cell) => cell.trim());
}

function renderAssistantText(text: string): ReactNode[] {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const output: ReactNode[] = [];
  let plain: string[] = [];

  const flushPlain = () => {
    const content = plain.join("\n").trim();
    plain = [];
    if (!content) return;

    const items = content.split("\n").map((line) => line.trim()).filter(Boolean);
    if (items.length > 0 && items.every((line) => /^[-*]\s+/.test(line))) {
      output.push(
        <ul key={"list-" + output.length} className="my-2 list-disc space-y-1 pl-5">
          {items.map((line, index) => <li key={index}>{renderInline(line.replace(/^[-*]\s+/, ""))}</li>)}
        </ul>
      );
      return;
    }
    if (items.length > 0 && items.every((line) => /^\d+[.)]\s+/.test(line))) {
      output.push(
        <ol key={"numbered-" + output.length} className="my-2 list-decimal space-y-1 pl-5">
          {items.map((line, index) => <li key={index}>{renderInline(line.replace(/^\d+[.)]\s+/, ""))}</li>)}
        </ol>
      );
      return;
    }
    output.push(<p key={"paragraph-" + output.length} className="whitespace-pre-wrap">{renderInline(content)}</p>);
  };

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    const firstPipe = line.indexOf("|");
    if (firstPipe >= 0 && index + 1 < lines.length && isTableSeparator(lines[index + 1])) {
      flushPlain();
      const prefix = line.slice(0, firstPipe).trim();
      if (prefix) output.push(<p key={"prefix-" + output.length}>{renderInline(prefix)}</p>);
      const header = splitCells(line.slice(firstPipe));
      index += 2;
      const rows: string[][] = [];
      while (index < lines.length && lines[index].includes("|") && lines[index].trim()) {
        rows.push(splitCells(lines[index]));
        index += 1;
      }
      index -= 1;
      output.push(
        <div key={"table-" + output.length} className="my-3 overflow-x-auto rounded-xl border border-[var(--tw-line)] bg-[var(--tw-paper)]/70">
          <table className="w-full border-collapse text-left text-xs">
            <thead className="sticky top-0 bg-[var(--tw-cream)]/95 backdrop-blur-sm"><tr>{header.map((cell, cellIndex) => (
              <th key={cellIndex} className="border-b border-[var(--tw-line)] px-3 py-2 font-semibold text-[var(--tw-espresso)]">{renderInline(cell)}</th>
            ))}</tr></thead>
            <tbody>{rows.map((row, rowIndex) => (
              <tr key={rowIndex} className="last:border-b-0">{header.map((_, cellIndex) => (
                <td key={cellIndex} className="border-b border-[var(--tw-line)]/70 px-3 py-2 align-top break-words">
                  {renderInline(row[cellIndex] ?? "")}
                </td>
              ))}</tr>
            ))}</tbody>
          </table>
        </div>
      );
    } else {
      plain.push(line);
    }
  }
  flushPlain();
  return output;
}

export function ChatMessage({ role, text }: { role: "user" | "assistant"; text: string }) {
  const user = role === "user";
  return (
    <div className={user ? "flex justify-end" : "flex justify-start"}>
      <div className={user
        ? "tw-message-user max-w-[88%] rounded-[22px] rounded-br-md border border-[var(--tw-line)] bg-[var(--tw-cream-2)] px-4 py-3 text-sm leading-6 text-[var(--tw-espresso)]"
        : "tw-message-assistant max-w-[92%] rounded-[22px] rounded-bl-md border border-[var(--tw-line)] bg-white/88 px-4 py-3 text-sm leading-6 text-[var(--tw-cocoa)]"}>
        {user ? <p className="whitespace-pre-wrap">{text}</p> : <div className="space-y-2">{renderAssistantText(text)}</div>}
      </div>
    </div>
  );
}
