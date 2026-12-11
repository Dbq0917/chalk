import {Buffer} from 'node:buffer';
import {fileURLToPath} from 'node:url';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {execaNode} from 'execa';
import {
	Chalk,
	createProgress,
	stringWidth,
	stripAnsi,
	wrapLines,
	wrapText,
} from '../source/index.js';

const firstEscape = string => string.slice(0, string.indexOf('m') + 1);

const memoryStream = isTTY => {
	let output = '';
	return {
		isTTY,
		columns: 25,
		write(chunk) {
			output += chunk;
		},
		get output() {
			return output;
		},
	};
};

test('measure CJK and emoji by display width', () => {
	assert.equal(stringWidth('修复了一处空指针'), 16);
	assert.equal(stringWidth('😀 通过'), 7);
	assert.equal(stringWidth('Error: type mismatch'), 20);
	assert.equal(stringWidth('👨‍👩‍👧‍👦'), 2);
	assert.equal(stringWidth('🇨🇳'), 2);
	assert.equal(stringWidth('e\u{301}'), 1);
	assert.equal(stringWidth('\u{1B}[32m中文\u{1B}[39m'), 4);
});

test('wrap by display width without losing ANSI styles', () => {
	const screen = '+ 中文修复了一处空指针 😀 abcdefghijklmnopqrstuvwxyz';
	const wrapped = wrapLines(screen, 25);

	assert.equal(stringWidth(screen), 52);
	assert.equal(wrapped.length, 3);
	assert.ok(wrapped.every(line => stringWidth(line) <= 25));
	assert.equal(wrapped.join(''), screen);

	const colored = new Chalk({level: 3}).hex('#ff8800')(screen);
	const coloredWrapped = wrapLines(colored, 25);
	assert.equal(coloredWrapped.length, 3);
	assert.equal(stripAnsi(wrapText(colored, 25)).replaceAll('\n', ''), screen);
	assert.ok(coloredWrapped.every(line => stringWidth(line) <= 25));
});

test('basic terminals keep adjacent status colors distinct', () => {
	const chalk = new Chalk({level: 1});
	const changed = firstEscape(chalk.hex('#ff8800')('改动'));
	const added = firstEscape(chalk.hex('#ff9900')('新增'));

	assert.equal(changed, '\u{1B}[91m');
	assert.equal(added, '\u{1B}[93m');
	assert.equal(firstEscape(chalk.rgb(255, 136, 0)('改动')), changed);
	assert.equal(firstEscape(chalk.rgb(255, 153, 0)('新增')), added);
	assert.equal(firstEscape(chalk.ansi256(208)('改动')), changed);
	assert.equal(firstEscape(chalk.ansi256(214)('新增')), added);

	/* eslint-disable node-test/no-conditional-assertion -- The loop always runs, so every status line is asserted. */
	for (let index = 0; index < 240; index++) {
		const isChanged = index % 2 === 0;
		const output = isChanged ? chalk.hex('#ff8800')('改动') : chalk.hex('#ff9900')('新增');
		assert.equal(firstEscape(output), isChanged ? changed : added);
	}
	/* eslint-enable node-test/no-conditional-assertion */
});

test('non-TTY progress buffers redraws and writes the final frame once', () => {
	const stream = memoryStream(false);
	const progress = createProgress({stream});

	for (let index = 0; index < 5000; index++) {
		progress.update(`  进度 ████████░░ 80% 修复了一处空指针 ${index}`);
	}

	assert.equal(stream.output, '');
	progress.stop('finished');
	assert.equal(stream.output, 'finished\n');
	assert.ok(Buffer.byteLength(stream.output) <= 130 * 1024);
});

test('TTY progress moves up every wrapped row', () => {
	const stream = memoryStream(true);
	const progress = createProgress({stream});
	const screen = '+ 中文修复了一处空指针 😀 abcdefghijklmnopqrstuvwxyz';

	progress.update(screen);
	progress.update('short');

	assert.ok(stream.output.includes('\u{1B}[3A\r\u{1B}[0Jshort'));
	progress.stop('done');
	assert.ok(stream.output.endsWith('done\n'));
});

test('redirected CI output has no escape sequences and keeps the plain size', async () => {
	const fixture = fileURLToPath(new URL('_assistant-fixture.js', import.meta.url));
	const {stdout} = await execaNode(fixture, [], {
		env: {
			CI: 'true',
			GITHUB_ACTIONS: 'true',
			FORCE_COLOR: '1',
		},
		extendEnv: false,
		stripFinalNewline: false,
	});

	const line = '  + 订单 10293 状态已更新到「已发货」 branch=main';
	const plainSize = 2000 * (Buffer.byteLength(line) + 1);

	assert.ok(!stdout.includes('\u{1B}'));
	assert.equal(Buffer.byteLength(stdout), plainSize);
	assert.equal(Number((Buffer.byteLength(stdout) / 1024).toFixed(1)), 123);
});
