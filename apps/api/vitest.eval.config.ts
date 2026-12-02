import { defineConfig } from 'vitest/config';
import baseConfig from './vitest.config';

// Two conversations at a time, like on the site.
export default defineConfig({ ...baseConfig, test: { include: ['src/eval/*.eval.ts'], maxConcurrency: 2, silent: false } });
