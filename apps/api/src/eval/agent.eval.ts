import { it } from 'vitest';
import { type ConversationResult, runConversation } from './conversation';
import { SCENARIOS } from './scenarios';

const RUNS = Number(process.env.EVAL_RUNS ?? 1);
const RUN_TIMEOUT_MS = 180_000;

const describeResult = ({ heard, toolCalls, form }: ConversationResult) =>
  [
    `  heard: ${heard}`,
    ...toolCalls.map(({ phrase, name, args }) => `  call: ${name} ${JSON.stringify(args)} after "${phrase}"`),
    `  form: ${JSON.stringify(form)}`,
  ].join('\n');

for (const { name, phrases, check } of SCENARIOS) {
  it.concurrent(
    name,
    async () => {
      const failures: string[] = [];
      for (let run = 1; run <= RUNS; run++) {
        const result = await runConversation(phrases);
        try {
          check(result);
        } catch (error) {
          failures.push(`Run ${run}: ${(error as Error).message}\n${describeResult(result)}`);
        }
      }
      console.log(`${RUNS - failures.length} of ${RUNS}: ${name}`);
      if (failures.length) throw new Error(failures.join('\n\n'));
    },
    RUNS * RUN_TIMEOUT_MS,
  );
}
