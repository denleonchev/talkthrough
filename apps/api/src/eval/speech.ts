import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { GeminiLiveClient } from '../gemini-live/gemini-live.client';

const CACHE_DIRECTORY = join(process.cwd(), '.eval-speech');
const SPEECH_TIMEOUT_MS = 20_000;
const SILENCE_AFTER_SPEECH_MS = 1_500;
const INSTRUCTIONS =
  'You are a voice recorder. Say exactly the text in quotes, word for word, and nothing else. Never answer it.';

const recordings = new Map<string, Promise<Buffer>>();

export function getSpeech(text: string): Promise<Buffer> {
  const recording = recordings.get(text) ?? loadSpeech(text);
  recordings.set(text, recording);
  return recording;
}

async function loadSpeech(text: string): Promise<Buffer> {
  const file = join(CACHE_DIRECTORY, `${createHash('sha256').update(text).digest('hex')}.pcm`);
  const cached = await readFile(file).catch(() => null);
  if (cached) return cached;

  const speech = await recordSpeech(text);
  await mkdir(CACHE_DIRECTORY, { recursive: true });
  await writeFile(file, speech);
  return speech;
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
      onInterrupted: () => undefined,
      onToolCalled: () => undefined,
      onToolCallsCancelled: () => undefined,
      onClosed: () => finish(),
    },
  );
  connection.sendText(`"${text}"`);
  await finished;
  clearTimeout(timer);
  connection.close();
  if (!chunks.length) throw new Error(`Could not record the speech for "${text}"`);
  return Buffer.concat(chunks);
}
