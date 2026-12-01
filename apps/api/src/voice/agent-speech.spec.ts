import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AgentSpeech } from './agent-speech';

let isConnected: boolean;
let speech: AgentSpeech;
let onDone: ReturnType<typeof vi.fn<(outcome: unknown) => void>>;

const say = (durationMs: number) => {
  speech.startReply();
  speech.addAudio(durationMs);
};

beforeEach(() => {
  vi.useFakeTimers();
  isConnected = true;
  speech = new AgentSpeech(() => isConnected);
  onDone = vi.fn();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('waiting for a sentence', () => {
  beforeEach(() => {
    say(1_000);
    speech.endTurn();
    speech.expectSentence();
    void speech.waitForSentence().then(onDone);
  });

  it('ends after the turn is over and all the new audio has been played', async () => {
    await vi.advanceTimersByTimeAsync(2_000);
    say(1_000);
    speech.addAudio(1_000);
    speech.endTurn();

    await vi.advanceTimersByTimeAsync(2_200);
    expect(onDone).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(200);
    expect(onDone).toHaveBeenCalledWith('played');
  });

  it('ends when the user speaks', async () => {
    say(1_000);
    speech.recordUserSpeech();
    await vi.advanceTimersByTimeAsync(20);
    expect(onDone).toHaveBeenCalledWith('interrupted');
  });

  it('ends when the connection closes', async () => {
    isConnected = false;
    await vi.advanceTimersByTimeAsync(20);
    expect(onDone).toHaveBeenCalledWith('interrupted');
  });

  it('does not wait forever for a sentence to start or end', async () => {
    await vi.advanceTimersByTimeAsync(6_000);
    expect(onDone).toHaveBeenLastCalledWith('not_started');

    speech.expectSentence();
    void speech.waitForSentence().then(onDone);
    say(60_000);
    await vi.advanceTimersByTimeAsync(15_000);
    expect(onDone).toHaveBeenLastCalledWith('too_long');
  });
});

describe('waiting until the agent is free', () => {
  it('does not wait when the agent is silent', async () => {
    void speech.waitUntilFree().then(onDone);
    await vi.advanceTimersByTimeAsync(0);
    expect(onDone).toHaveBeenCalled();
  });

  it('waits for the answer to the user, not for the end of the interrupted turn', async () => {
    say(5_000);
    speech.recordUserSpeech();
    speech.stopAudio();
    speech.endTurn();
    void speech.waitUntilFree().then(onDone);
    await vi.advanceTimersByTimeAsync(3_000);
    expect(onDone).not.toHaveBeenCalled();

    say(1_000);
    speech.endTurn();
    await vi.advanceTimersByTimeAsync(1_200);
    expect(onDone).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(200);
    expect(onDone).toHaveBeenCalled();
  });

  it('does not wait forever for an answer or the end of a turn', async () => {
    speech.recordUserSpeech();
    void speech.waitUntilFree().then(onDone);
    await vi.advanceTimersByTimeAsync(8_000);
    expect(onDone).toHaveBeenCalledTimes(1);

    speech.startReply();
    void speech.waitUntilFree().then(onDone);
    await vi.advanceTimersByTimeAsync(20_000);
    expect(onDone).toHaveBeenCalledTimes(2);
  });
});
