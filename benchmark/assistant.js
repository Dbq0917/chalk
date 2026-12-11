import {Buffer} from 'node:buffer';
import process from 'node:process';
import referenceStringWidth from 'string-width';
import {
	Chalk,
	createProgress,
	stringWidth,
	wrapLines,
} from '../source/index.js';

const ROW = '  + 订单 10293 状态已更新到「已发货」 branch=main';
const SCREEN = '+ 中文修复了一处空指针 😀 abcdefghijklmnopqrstuvwxyz';
const KB = 1024;
const results = [];

const measure = (name, value, unit, pass) => {
	results.push({
		name,
		value,
		unit,
		pass,
	});
	console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}: ${value}${unit}`);
};

const countEscapes = string => string.split(String.fromCodePoint(0x1B)).length - 1;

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

const pipelineStream = memoryStream(false);
const pipelineChalk = new Chalk({stream: pipelineStream});
let pipelineLog = '';
for (let index = 0; index < 2000; index++) {
	pipelineLog += (index % 5 === 0 ? pipelineChalk.hex('#22c55e')(ROW) : ROW) + '\n';
}

measure('pipeline escapes', countEscapes(pipelineLog), '', countEscapes(pipelineLog) === 0);
const plainPipelineSize = 2000 * (Buffer.byteLength(ROW) + 1);
measure(
	'pipeline size',
	(Buffer.byteLength(pipelineLog) / KB).toFixed(1),
	'KB',
	Buffer.byteLength(pipelineLog) <= plainPipelineSize && Number((Buffer.byteLength(pipelineLog) / KB).toFixed(1)) <= 123,
);

const basicChalk = new Chalk({level: 1});
const changed = basicChalk.hex('#ff8800')('改动');
const added = basicChalk.hex('#ff9900')('新增');
const changedCode = countEscapes(changed) > 0 ? changed.slice(0, changed.indexOf('m') + 1) : '';
const addedCode = countEscapes(added) > 0 ? added.slice(0, added.indexOf('m') + 1) : '';
let statusErrors = 0;
for (let index = 0; index < 240; index++) {
	const code = index % 2 === 0 ? changedCode : addedCode;
	const text = index % 2 === 0 ? basicChalk.hex('#ff8800')('改动') : basicChalk.hex('#ff9900')('新增');
	if (!text.startsWith(code) || (index % 2 === 0 ? changedCode === addedCode : changedCode === addedCode)) {
		statusErrors++;
	}
}

measure('16-color status codes', `${changedCode} / ${addedCode}`, '', changedCode !== addedCode);
measure('16-color status errors', statusErrors, '/240', statusErrors === 0);
measure('width 修复了一处空指针', stringWidth('修复了一处空指针'), '', stringWidth('修复了一处空指针') === 16);
measure('width 😀 通过', stringWidth('😀 通过'), '', stringWidth('😀 通过') === 7);

const wrapped = wrapLines(SCREEN, 25);
measure('screen columns', stringWidth(SCREEN), '', stringWidth(SCREEN) === 52);
measure('wrapped rows', wrapped.length, '', wrapped.length === Math.ceil(stringWidth(SCREEN) / 25));

const redirected = memoryStream(false);
const progress = createProgress({stream: redirected});
for (let index = 0; index < 5000; index++) {
	progress.update(`  进度 ████████░░ 80%  ${ROW} ${index}`);
}

progress.stop();
measure('redirected progress', (Buffer.byteLength(redirected.output) / KB).toFixed(1), 'KB', Buffer.byteLength(redirected.output) <= 130 * KB);

const truecolor = new Chalk({level: 3});
const timings = [];
const referenceTimings = [];
for (let run = 0; run < 3; run++) {
	const start = process.hrtime.bigint();
	for (let index = 0; index < 50_000; index++) {
		truecolor.hex('#22c55e')(ROW + index);
	}

	const colored = process.hrtime.bigint();
	let widthTotal = 0;
	for (let index = 0; index < 50_000; index++) {
		widthTotal += stringWidth(ROW + index);
	}

	const measuredEnd = process.hrtime.bigint();
	let referenceWidthTotal = 0;
	for (let index = 0; index < 50_000; index++) {
		referenceWidthTotal += referenceStringWidth(ROW + index);
	}

	const referenceEnd = process.hrtime.bigint();
	if (widthTotal !== referenceWidthTotal) {
		console.log(`      width mismatch: ${widthTotal} !== ${referenceWidthTotal}`);
	}

	timings.push(Number(measuredEnd - start) / 1e6);
	referenceTimings.push(Number(referenceEnd - start) / 1e6);
	const colorTime = (Number(colored - start) / 1e6).toFixed(0);
	const widthTime = (Number(measuredEnd - colored) / 1e6).toFixed(0);
	const referenceTime = (Number(referenceEnd - measuredEnd) / 1e6).toFixed(0);
	console.log(`      run ${run + 1}: color ${colorTime}ms, local width ${widthTime}ms, string-width ${referenceTime}ms`);
}

timings.sort((first, second) => first - second);
measure('50k color + width median', timings[1].toFixed(0), 'ms', timings[1] <= 600);
referenceTimings.sort((first, second) => first - second);
measure('50k color + string-width median', referenceTimings[1].toFixed(0), 'ms', referenceTimings[1] <= 600);

const failed = results.filter(result => !result.pass);
if (failed.length > 0) {
	console.error(`\n${failed.length} check(s) failed`);
	process.exitCode = 1;
} else {
	console.log('\nAll assistant CLI checks passed');
}
