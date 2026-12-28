// Reads the light markdown used in SRD records: headings, paragraphs, bullet
// lists, tables and bold/italic runs. Returns plain data so the UI can render
// it without injecting HTML. Pure functions + tests.

export interface TextRun {
	text: string;
	strong: boolean;
	em: boolean;
}

export type TextBlock =
	| { kind: 'heading'; runs: TextRun[] }
	| { kind: 'paragraph'; runs: TextRun[] }
	| { kind: 'list'; items: TextRun[][] }
	| { kind: 'table'; head: TextRun[][]; rows: TextRun[][][] };

export interface SrdSection {
	title: string;
	/** number of # marks */
	depth: number;
	/** everything up to the next heading of the same or a higher rank */
	body: string;
}

const RUN = /\*\*_(.+?)_\*\*|\*\*(.+?)\*\*|\*(.+?)\*|(?<!\w)_(.+?)_(?!\w)/g;

export function parseRuns(text: string): TextRun[] {
	const runs: TextRun[] = [];
	let from = 0;
	for (const m of text.matchAll(RUN)) {
		if (m.index > from) runs.push({ text: text.slice(from, m.index), strong: false, em: false });
		runs.push({
			text: m[1] ?? m[2] ?? m[3] ?? m[4],
			strong: m[1] !== undefined || m[2] !== undefined,
			em: m[2] === undefined
		});
		from = m.index + m[0].length;
	}
	if (from < text.length) runs.push({ text: text.slice(from), strong: false, em: false });
	return runs;
}

const cells = (line: string): TextRun[][] =>
	line
		.replace(/^\||\|$/g, '')
		.split('|')
		.map((c) => parseRuns(c.trim()));

export function parseSrdText(source: string): TextBlock[] {
	const blocks: TextBlock[] = [];
	let paragraph: string[] = [];
	const flush = () => {
		if (paragraph.length) blocks.push({ kind: 'paragraph', runs: parseRuns(paragraph.join(' ')) });
		paragraph = [];
	};

	for (const raw of source.split('\n')) {
		const line = raw.replace(/^\s*>\s?/, '').trim();
		if (!line) {
			flush();
		} else if (/^#+\s/.test(line)) {
			flush();
			blocks.push({ kind: 'heading', runs: parseRuns(line.replace(/^#+\s+/, '')) });
		} else if (line.startsWith('|')) {
			flush();
			if (/^[|\s:-]+$/.test(line)) continue; // separator row
			const last = blocks.at(-1);
			if (last?.kind === 'table') last.rows.push(cells(line));
			else blocks.push({ kind: 'table', head: cells(line), rows: [] });
		} else if (/^[*-]\s/.test(line)) {
			flush();
			const item = parseRuns(line.slice(2).trim());
			const last = blocks.at(-1);
			if (last?.kind === 'list') last.items.push(item);
			else blocks.push({ kind: 'list', items: [item] });
		} else {
			paragraph.push(line);
		}
	}
	flush();
	return blocks;
}

/** Split a description at its markdown headings. */
export function srdSections(desc: string | null | undefined): SrdSection[] {
	const lines = (desc ?? '').split('\n');
	const heads = lines.flatMap((line, at) => {
		const m = /^(#+)\s+(.*?)\s*$/.exec(line);
		return m ? [{ at, depth: m[1].length, title: m[2] }] : [];
	});
	return heads.map((h, i) => {
		const next = heads.slice(i + 1).find((o) => o.depth <= h.depth);
		return {
			title: h.title,
			depth: h.depth,
			body: lines.slice(h.at + 1, next?.at).join('\n').trim()
		};
	});
}
