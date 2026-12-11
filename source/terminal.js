/* eslint-disable no-control-regex, no-misleading-character-class, regexp/no-control-character, regexp/no-useless-non-capturing-group, regexp/prefer-character-class, regexp/prefer-named-capture-group, regexp/sort-character-class-elements, regexp/unicode-escape, require-unicode-regexp, unicorn/consistent-boolean-name, unicorn/numeric-separators-style, unicorn/prefer-number-coercion, unicorn/prefer-simple-condition-first, unicorn/prefer-ternary, unicorn/prefer-unicode-code-point-escapes -- The ANSI parser needs literal control characters and Unicode property classes that the default style rules reject. */
const ST = String.raw`(?:\u001B\u005C|\u009C)`;
const stringControls = String.raw`\u0018\u001A\u001B\u0080-\u009F`;
const osc = String.raw`(?:\u001B\]|\u009D)[^\u0007${stringControls}]*(?:\u0007|${ST})`;
const controlString = String.raw`(?:\u001B[PX^_k]|[\u0090\u0098\u009E\u009F])[^${stringControls}]*${ST}`;
const linuxPalette = String.raw`\u001B\](?:P[\dA-Fa-f]{7}|R)(?:\u0007|${ST})?`;
const csi = String.raw`(?:\u001B\[|\u009B)[\u0030-\u003F]*[\u0020-\u002F]*[\u0040-\u007E]`;
const escape = String.raw`\u001B(?:[\u0020-\u002F]+[\u0030-\u007E]|[\dA-PR-TZcf-oq-uy=><~|}])`;
const ansiPattern = new RegExp(`${linuxPalette}|${osc}|${controlString}|${csi}|${escape}`, 'gu');

const segmenter = new Intl.Segmenter();
const asciiPrintablePattern = /^[\u0020-\u007E]*$/v;
const complexGraphemePattern = /[\u200D\uFE0E\uFE0F]|\p{Mark}|\p{Regional_Indicator}|\p{Emoji_Modifier}/v;
const emojiPresentationPattern = /\p{Emoji_Presentation}/v;
const extendedPictographicPattern = /\p{Extended_Pictographic}/v;
const variationSelector16Pattern = /\uFE0F/v;
const keycapPattern = /[\d#*]\uFE0F\u20E3/v;
const defaultIgnorablePattern = /[\p{Default_Ignorable_Code_Point}\p{Control}]/v;
const markPattern = /^\p{Mark}+$/v;
const sgrPattern = /^\u001B\[([\d:;]*)m$/v;
// eslint-disable-next-line n/prefer-global/process -- Optional access keeps the browser build free of a node:process import.
const defaultStream = globalThis.process?.stdout ?? {
	isTTY: false,
	columns: 80,
	write() {},
};

export function stripAnsi(string) {
	if (typeof string !== 'string' || (!string.includes('\u001B') && !string.includes('\u009B'))) {
		return string;
	}

	return string.replace(ansiPattern, '');
}

// East Asian Wide and Fullwidth code points, plus emoji presentation ranges. This is the subset terminal grids and wcwidth implementations agree on.
const isWideCodePoint = codePoint =>
	(codePoint >= 0x11_00 && codePoint <= 0x11_5F)
	|| (codePoint >= 0x23_29 && codePoint <= 0x23_2A)
	|| (codePoint >= 0x2E_80 && codePoint <= 0x30_3E)
	|| (codePoint >= 0x30_40 && codePoint <= 0xA4_CF)
	|| (codePoint >= 0xA9_60 && codePoint <= 0xA9_7C)
	|| (codePoint >= 0xAC_00 && codePoint <= 0xD7_A3)
	|| (codePoint >= 0xF9_00 && codePoint <= 0xFA_FF)
	|| (codePoint >= 0xFE_10 && codePoint <= 0xFE_19)
	|| (codePoint >= 0xFE_30 && codePoint <= 0xFE_6F)
	|| (codePoint >= 0xFF_00 && codePoint <= 0xFF_60)
	|| (codePoint >= 0xFF_E0 && codePoint <= 0xFF_E6)
	|| (codePoint >= 0x1F_00_0 && codePoint <= 0x1F_AFF)
	|| (codePoint >= 0x2_00_00 && codePoint <= 0x3F_FFD);

const codePointWidth = codePoint => (isWideCodePoint(codePoint) ? 2 : 1);

const clusterWidth = cluster => {
	if (cluster === '') {
		return 0;
	}

	if (
		emojiPresentationPattern.test(cluster)
		|| keycapPattern.test(cluster)
		|| (variationSelector16Pattern.test(cluster) && extendedPictographicPattern.test(cluster))
		|| (cluster.includes('\u200D') && extendedPictographicPattern.test(cluster))
		|| /\p{Regional_Indicator}{2}/v.test(cluster)
	) {
		return 2;
	}

	let visible = false;
	for (const character of cluster) {
		if (!defaultIgnorablePattern.test(character) && !markPattern.test(character)) {
			visible = true;
			break;
		}
	}

	if (!visible) {
		return 0;
	}

	let width = 0;
	for (const character of cluster) {
		if (character === '\u200D') {
			break;
		}

		if (defaultIgnorablePattern.test(character) || markPattern.test(character)) {
			continue;
		}

		width += codePointWidth(character.codePointAt(0));
	}

	return width;
};

const widthWithoutAnsi = string => {
	if (string.length === 0) {
		return 0;
	}

	if (asciiPrintablePattern.test(string)) {
		return string.length;
	}

	if (!complexGraphemePattern.test(string)) {
		let width = 0;
		for (const character of string) {
			const codePoint = character.codePointAt(0);
			if (codePoint === 0x0A || codePoint === 0x0D || (codePoint < 0x20 && codePoint !== 0x09) || codePoint === 0x7F) {
				continue;
			}

			width += codePointWidth(codePoint);
		}

		return width;
	}

	let width = 0;
	for (const {segment} of segmenter.segment(string.toWellFormed())) {
		width += clusterWidth(segment);
	}

	return width;
};

export function stringWidth(string) {
	if (typeof string !== 'string' || string.length === 0) {
		return 0;
	}

	return widthWithoutAnsi(stripAnsi(string));
}

const parseSgrCodes = parameters => {
	if (parameters === '') {
		return [0];
	}

	const codes = [];
	for (const part of parameters.split(';')) {
		const code = Number.parseInt(part.split(':', 1)[0], 10);
		if (Number.isFinite(code)) {
			codes.push(code);
		}
	}

	return codes;
};

const closeCodeTargets = new Map([
	[22, new Set([1, 2])],
	[23, new Set([3])],
	[24, new Set([4])],
	[25, new Set([53])],
	[27, new Set([7])],
	[28, new Set([8])],
	[29, new Set([9])],
]);

const applySgr = (active, sequence) => {
	const match = sgrPattern.exec(sequence);
	if (!match) {
		return active;
	}

	const codes = parseSgrCodes(match[1]);
	let next = active;

	for (const code of codes) {
		if (code === 0) {
			next = [];
			continue;
		}

		const targets = closeCodeTargets.get(code);
		if (targets) {
			next = next.filter(item => !targets.has(item.code));
			continue;
		}

		if (code === 39) {
			next = next.filter(item => !((item.code >= 30 && item.code <= 38) || (item.code >= 90 && item.code <= 97)));
			continue;
		}

		if (code === 49) {
			next = next.filter(item => !((item.code >= 40 && item.code <= 48) || (item.code >= 100 && item.code <= 107)));
			continue;
		}

		if (code === 59) {
			next = next.filter(item => item.code !== 58);
			continue;
		}

		next = [...next, {code, sequence}];

		// SGR 38, 48, and 58 are extended colors; the remaining parameters describe that one color rather than separate styles.
		if ([38, 48, 58].includes(code)) {
			break;
		}
	}

	return next;
};

const tokenize = string => {
	const tokens = [];
	let index = 0;
	ansiPattern.lastIndex = 0;

	for (const match of string.matchAll(ansiPattern)) {
		if (match.index > index) {
			tokens.push({text: string.slice(index, match.index)});
		}

		tokens.push({text: match[0], ansi: true});
		index = match.index + match[0].length;
	}

	if (index < string.length) {
		tokens.push({text: string.slice(index)});
	}

	return tokens;
};

const forEachGrapheme = (text, callback) => {
	if (!complexGraphemePattern.test(text)) {
		for (const character of text) {
			callback(character, codePointWidth(character.codePointAt(0)));
		}

		return;
	}

	for (const {segment} of segmenter.segment(text.toWellFormed())) {
		callback(segment, clusterWidth(segment));
	}
};

export function wrapLines(string, columns) {
	const width = Math.max(1, Math.floor(columns) || 80);
	const input = String(string);
	const lines = [];
	let line = '';
	let lineWidth = 0;
	let active = [];

	const reopen = () => active.map(item => item.sequence).join('');
	const close = () => (active.length > 0 ? '\u001B[0m' : '');
	const pushLine = (withClose = true) => {
		lines.push(line + (withClose ? close() : ''));
		line = reopen();
		lineWidth = 0;
	};

	for (const token of tokenize(input)) {
		if (token.ansi) {
			active = applySgr(active, token.text);
			line += token.text;
			continue;
		}

		forEachGrapheme(token.text, (segment, segmentWidth) => {
			if (['\n', '\r\n'].includes(segment)) {
				pushLine();
				return;
			}

			if (segment === '\r') {
				return;
			}

			if (lineWidth + segmentWidth > width && lineWidth > 0) {
				pushLine();
			}

			line += segment;
			lineWidth += segmentWidth;
		});
	}

	lines.push(line);

	return lines;
}

export function wrapText(string, columns) {
	return wrapLines(string, columns).join('\n');
}

const wrappedRowCount = (string, columns) => {
	const text = String(string);
	if (text.length === 0) {
		return 0;
	}

	const lines = wrapLines(text, columns);
	return text.endsWith('\n') && lines.at(-1) === '' ? lines.length - 1 : lines.length;
};

export function createProgress(options = {}) {
	const stream = options.stream ?? defaultStream;
	const columns = Math.max(1, options.columns ?? stream.columns ?? 80);
	const isTTY = options.isTTY ?? (stream.isTTY === true);
	const newline = options.newline ?? true;
	let previousRows = 0;
	let lastText = '';
	let stopped = false;
	const cursorRows = () => (newline ? previousRows : Math.max(0, previousRows - 1));
	const frameSuffix = text => (newline && !text.endsWith('\n') ? '\n' : '');

	const write = chunk => {
		if (chunk.length > 0) {
			stream.write(chunk);
		}
	};

	const update = text => {
		if (stopped) {
			return;
		}

		lastText = String(text);

		// Redirected output must not receive per-frame cursor control or spinner redraws. Keep only the latest frame.
		if (!isTTY) {
			return;
		}

		const rows = wrappedRowCount(lastText, columns);
		let cursor = '';
		if (cursorRows() > 0) {
			cursor += `\u001B[${cursorRows()}A`;
		}

		write(cursor + '\r\u001B[0J' + lastText + frameSuffix(lastText));
		previousRows = rows;
	};

	const clear = () => {
		if (stopped || !isTTY || cursorRows() === 0) {
			return;
		}

		write(`\u001B[${cursorRows()}A\r\u001B[0J`);
		previousRows = 0;
	};

	const stop = text => {
		if (stopped) {
			return;
		}

		if (text !== undefined) {
			lastText = String(text);
		}

		if (isTTY) {
			clear();
			write(lastText + frameSuffix(lastText));
		} else if (lastText.length > 0) {
			write(lastText + frameSuffix(lastText));
		}

		lastText = '';
		stopped = true;
	};

	return {
		columns,
		isTTY,
		update,
		render: update,
		clear,
		stop,
		get output() {
			return lastText;
		},
	};
}

export const createSpinner = createProgress;

const terminal = {
	stripAnsi,
	stringWidth,
	wrapLines,
	wrapText,
	createProgress,
	createSpinner,
};

export default terminal;
