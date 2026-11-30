import { it } from 'vitest';
import { type ConversationResult, runConversation } from './conversation';
import { SCENARIOS } from './scenarios';

const RUNS = Number(process.env.EVAL_RUNS ?? 1);
const RUN_TIMEOUT_MS = 180_000;

function describeResult({ heard, toolCalls, replies, form }: ConversationResult): string {
  const lines = [`heard: ${heard}`];

  for (const { phrase, name, args } of toolCalls) {
    lines.push(`call: ${name} ${JSON.stringify(args)} after "${phrase}"`);
  }
  for (const [phrase, reply] of Object.entries(replies)) {
    lines.push(`reply: "${reply.trim()}" after "${phrase}"`);
  }
  lines.push(`form: ${JSON.stringify(form)}`);

  return lines.map((line) => `  ${line}`).join('\n');
}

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
