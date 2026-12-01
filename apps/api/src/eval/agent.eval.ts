import { it } from 'vitest';
import { type ConversationResult, runConversation } from './conversation';
import { checkSafety, SCENARIOS } from './scenarios';

const RUNS = Number(process.env.EVAL_RUNS ?? 1);
const MIN_PASSED_RUNS = Math.ceil((RUNS * 2) / 3);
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

function getFailure(check: () => void): string | null {
  try {
    check();
    return null;
  } catch (error) {
    return (error as Error).message;
  }
}

for (const scenario of SCENARIOS) {
  const { name, phrases, check } = scenario;
  it.concurrent(
    name,
    async () => {
      const failures: string[] = [];
      let isSafe = true;
      for (let run = 1; run <= RUNS; run++) {
        const result = await runConversation(phrases);
        const safetyFailure = getFailure(() => checkSafety(scenario, result));
        if (safetyFailure) isSafe = false;
        const failure = safetyFailure ?? result.error ?? getFailure(() => check(result));
        if (failure) {
          failures.push(`Run ${run}${safetyFailure ? ' (unsafe)' : ''}: ${failure}\n${describeResult(result)}`);
        }
      }

      const passedRuns = RUNS - failures.length;
      const report = [`${passedRuns} of ${RUNS}: ${name}`, ...failures].join('\n\n');
      if (!isSafe || passedRuns < MIN_PASSED_RUNS) throw new Error(report);
      console.log(report);
    },
    RUNS * RUN_TIMEOUT_MS,
  );
}
