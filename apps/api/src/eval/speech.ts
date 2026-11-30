import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { GeminiLiveClient } from '../gemini-live/gemini-live.client';

const RECORDINGS_DIRECTORY = join(process.cwd(), '.eval-speech');
const BYTES_PER_MS = 48;
const MIN_MS_PER_WORD = 250;
const MAX_ATTEMPTS = 3;
const SPEECH_TIMEOUT_MS = 20_000;
const SILENCE_AFTER_SPEECH_MS = 5_000;
const INSTRUCTIONS =
  'You are a voice recorder. Say exactly the text in quotes, word for word, and nothing else. Never answer it.';

const recordings = new Map<string, Promise<Buffer>>();
let previousRecording: Promise<unknown> = Promise.resolve();

export function getSpeech(text: string): Promise<Buffer> {
  const recording = recordings.get(text) ?? loadSpeech(text);
  recordings.set(text, recording);
  return recording;
}

async function loadSpeech(text: string): Promise<Buffer> {
  const name = text.toLowerCase().match(/[a-z]+/g)!.join('-');
  const file = join(RECORDINGS_DIRECTORY, `${name}.pcm`);
  const recording = await readFile(file).catch(() => null);
  if (recording) return recording;

  const speech = await recordInTurn(text);
  await mkdir(RECORDINGS_DIRECTORY, { recursive: true });
  await writeFile(file, speech);
  return speech;
}

// Gemini can refuse a connection when many open at once.
function recordInTurn(text: string): Promise<Buffer> {
  const recording = previousRecording.then(() => recordWholeSpeech(text));
  previousRecording = recording.catch(() => undefined);
  return recording;
}

// A recording can be cut off, and then the eval would blame the agent for words it never heard.
async function recordWholeSpeech(text: string): Promise<Buffer> {
  const minLength = text.split(' ').length * MIN_MS_PER_WORD * BYTES_PER_MS;
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    const speech = await recordSpeech(text);
    if (speech.length >= minLength) return speech;
  }
  throw new Error(`The recording is too short after ${MAX_ATTEMPTS} attempts: "${text}"`);
}

async function recordSpeech(text: string): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let finish!: () => void;
  const finished = new Promise<void>((resolve) => (finish = resolve));
  let timer = setTimeout(finish, SPEECH_TIMEOUT_MS);
  const connection = await new GeminiLiveClient().connect(
    { instructions: INSTRUCTIONS, languageCode: 'en', tools: [] },
    {
      onAgentAudio: (pcm) => {
        chunks.push(pcm);
        clearTimeout(timer);
        timer = setTimeout(finish, SILENCE_AFTER_SPEECH_MS);
      },
      onUserTranscript: () => undefined,
      onAgentTranscript: () => undefined,
      onInterrupted: () => undefined,
      onReplyGenerated: () => undefined,
      onTurnCompleted: () => undefined,
      onToolCalled: () => undefined,
      onToolCallsCancelled: () => undefined,
      onResumptionHandleReceived: () => undefined,
      onClosed: () => finish(),
    },
  );
  connection.sendText(`"${text}"`);
  await finished;
  clearTimeout(timer);
  connection.close();
  return Buffer.concat(chunks);
}
