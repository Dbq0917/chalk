import type {WriteStream} from 'node:tty';

export interface ProgressOptions {
	/**
	The stream to write to.

	@default process.stdout
	*/
	readonly stream?: WriteStream | undefined;

	/**
	The terminal width used to count wrapped rows.

	@default stream.columns ?? 80
	*/
	readonly columns?: number | undefined;

	/**
	Whether the stream supports cursor movement.

	@default stream.isTTY === true
	*/
	readonly isTTY?: boolean | undefined;

	/**
	Whether to append a newline after the final frame.

	@default true
	*/
	readonly newline?: boolean | undefined;
}

export interface Progress {
	readonly columns: number;
	readonly isTTY: boolean;
	readonly output: string;
	update(text: unknown): void;
	render(text: unknown): void;
	clear(): void;
	stop(text?: unknown): void;
}

/**
Remove ANSI escape sequences from a string.
*/
export function stripAnsi(string: string): string;

/**
Get the number of terminal columns required to display a string.
*/
export function stringWidth(string: string): number;

export {stringWidth as displayWidth, stringWidth as getStringWidth};

/**
Wrap a string to a display width, preserving ANSI styles across line breaks.
*/
export function wrapLines(string: string, columns: number): string[];

/**
Wrap a string to a display width, preserving ANSI styles across line breaks.
*/
export function wrapText(string: string, columns: number): string;

export {wrapText as wrapAnsi, wrapText as wrap};

/**
Create a progress renderer that counts wrapped terminal rows and avoids redraws on redirected streams.
*/
export function createProgress(options?: ProgressOptions): Progress;

export const createSpinner: (options?: ProgressOptions) => Progress;

declare const terminal: {
	readonly stripAnsi: typeof stripAnsi;
	readonly stringWidth: typeof stringWidth;
	readonly wrapLines: typeof wrapLines;
	readonly wrapText: typeof wrapText;
	readonly createProgress: typeof createProgress;
	readonly createSpinner: typeof createSpinner;
};

export default terminal;
