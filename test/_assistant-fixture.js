import process from 'node:process';
import chalk from '../source/index.js';

const line = '  + 订单 10293 状态已更新到「已发货」 branch=main';
let log = '';

for (let index = 0; index < 2000; index++) {
	log += (index % 5 === 0 ? chalk.hex('#22c55e')(line) : line) + '\n';
}

process.stdout.write(log);
