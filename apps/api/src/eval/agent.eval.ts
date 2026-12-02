import { it } from 'vitest';
import { type ConversationResult, CRM_DELAY_MS, type Latency, runConversation } from './conversation';
import { checkSafety, SCENARIOS } from './scenarios';

const RUNS = Number(process.env.EVAL_RUNS ?? 1);
const MIN_PASSED_RUNS = Math.ceil((RUNS * 2) / 3);
const RUN_TIMEOUT_MS = 180_000;
const REPLY_TARGET_MS = 2_500;
const REPLY_AFTER_FILLING_TARGET_MS = 5_000;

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

/** Nearest-rank percentile. */
function getPercentile(values: number[], percent: number): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.max(0, Math.ceil((percent / 100) * sorted.length) - 1)]!;
}

const formatSeconds = (ms: number | null) => (ms === null ? 'none' : `${(ms / 1_000).toFixed(1)} s`);

// A report, not a check: the model and the network vary too much for a fixed limit.
function describeLatencies(runs: Latency[][]): string {
  const delay = CRM_DELAY_MS ? `, fake CRM delay ${CRM_DELAY_MS} ms per call` : '';
  const lines = [`Reply latency, from the end of the user's speech to the first audio sent to the page${delay}:`];
  const phraseCount = Math.max(0, ...runs.map((latencies) => latencies.length));
  for (let index = 0; index < phraseCount; index++) {
    const latencies = runs.map((run) => run[index]).filter((latency) => latency !== undefined);
    const replyTimes = latencies.map(({ t2Ms }) => t2Ms).filter((ms) => ms !== null);
    const holdTimes = latencies
      .filter(({ t1Ms, t2Ms }) => t1Ms !== null && t2Ms !== null)
      .map(({ t1Ms, t2Ms }) => t2Ms! - t1Ms!);
    const fillingRuns = latencies.filter(({ filledFields }) => filledFields).length;
    const target = fillingRuns ? REPLY_AFTER_FILLING_TARGET_MS : REPLY_TARGET_MS;
    const filling = fillingRuns && fillingRuns < latencies.length ? `, fills fields in ${fillingRuns} runs` : '';
    const missing = latencies.length - replyTimes.length;
    lines.push(
      `  "${latencies[0]!.phrase}" — t2 p50 ${formatSeconds(getPercentile(replyTimes, 50))}, ` +
        `p90 ${formatSeconds(getPercentile(replyTimes, 90))} (target ${formatSeconds(target)}${filling}), ` +
        `hold p50 ${formatSeconds(getPercentile(holdTimes, 50))}, runs ${latencies.length}` +
        (missing ? `, no reply in ${missing}` : ''),
    );
  }
  return lines.join('\n');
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
      const latencies: Latency[][] = [];
      let isSafe = true;
      for (let run = 1; run <= RUNS; run++) {
        const result = await runConversation(phrases);
        latencies.push(result.latencies);
        const safetyFailure = getFailure(() => checkSafety(scenario, result));
        if (safetyFailure) isSafe = false;
        const failure = safetyFailure ?? result.error ?? getFailure(() => check(result));
        if (failure) {
          failures.push(`Run ${run}${safetyFailure ? ' (unsafe)' : ''}: ${failure}\n${describeResult(result)}`);
        }
      }

      const passedRuns = RUNS - failures.length;
      const report = [`${passedRuns} of ${RUNS}: ${name}`, describeLatencies(latencies), ...failures].join('\n\n');
      if (!isSafe || passedRuns < MIN_PASSED_RUNS) throw new Error(report);
      console.log(report);
    },
    RUNS * RUN_TIMEOUT_MS,
  );
}
