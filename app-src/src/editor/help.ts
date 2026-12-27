// The help of a kind of component, which is the documentation of the library: paragraphs, headings, and the arguments.
export type HelpBlock = { kind: 'heading' | 'paragraph'; text: string } | { kind: 'argument'; name: string; type: string; text: string };

export function helpBlocks(doc: string): HelpBlock[] {
  const lines = doc.split('\n');
  return lines.flatMap((line, i): HelpBlock[] => {
    if (!line.trim() || /^:(?:type|return)/.test(line)) return []; // (a type is read with its argument, and what a method gives back is not for the user)
    if (line.startsWith('**')) return [{ kind: 'heading', text: line.replaceAll('**', '').trim() }];
    if (!line.startsWith(':param')) return [{ kind: 'paragraph', text: line.replaceAll('**', '').trim() }];
    const [, before = '', text = ''] = /^:param\s+([^:]*):?([\s\S]*)$/.exec(line) ?? [];
    const words = before.trim().split(/\s+/);
    const name = words.pop() ?? '';
    const [, next] = /^:type\s+\S+?:\s*(.*)$/.exec(lines[i + 1] ?? '') ?? [];
    return [{ kind: 'argument', name, type: words.join(' ') || (next ?? '').trim(), text: text.trim() }];
  });
}
