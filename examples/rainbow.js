import process from 'node:process';
import {setTimeout as delay} from 'node:timers/promises';
import convertColor from 'color-convert';
import chalk from '../source/index.js';
import {createProgress} from '../source/terminal.js';

const ignoreCharacters = /[^\u{0021}-\u{007E}]/gv;

function rainbow(string, offset) {
	if (!string || string.length === 0) {
		return string;
	}

	const hueStep = 360 / string.replaceAll(ignoreCharacters, '').length;

	let hue = offset % 360;
	const characters = [];
	for (const character of string) {
		if (ignoreCharacters.test(character)) {
			characters.push(character);
		} else {
			characters.push(chalk.hex(convertColor.hsl.hex(hue, 100, 50))(character));
			hue = (hue + hueStep) % 360;
		}
	}

	return characters.join('');
}

async function animateString(string) {
	const progress = createProgress({stream: process.stdout});
	for (let index = 0; index < 360 * 5; index++) {
		progress.update(rainbow(string, index));
		await delay(2); // eslint-disable-line no-await-in-loop
	}

	progress.stop(rainbow(string, 0));
}

const message = 'We hope you enjoy Chalk! <3';

if (process.stdout.isTTY) {
	console.log();
	await animateString(message);
	console.log();
} else {
	process.stdout.write(rainbow(message, 0) + '\n');
}
