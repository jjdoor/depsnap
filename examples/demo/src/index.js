import chalk from 'chalk';
// subpath import — depcheck-style scanners often miss that this uses `lodash`
import { debounce } from 'lodash/function.js';

const log = debounce((msg) => console.log(chalk.green(msg)), 100);
log('hello from demo-app');
