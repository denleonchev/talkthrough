const CHECK_INTERVAL_MS = 20;
// Covers the network and the short delay before the page plays the audio.
const PLAYBACK_MARGIN_MS = 300;
const SENTENCE_START_TIMEOUT_MS = 6_000;
const SENTENCE_TIMEOUT_MS = 15_000;
const ANSWER_TIMEOUT_MS = 8_000;
const FREE_TIMEOUT_MS = 20_000;

export const SentenceOutcome = {
  Played: 'played',
  Interrupted: 'interrupted',
  NotStarted: 'not_started',
  TooLong: 'too_long',
} as const;

export type SentenceOutcome = (typeof SentenceOutcome)[keyof typeof SentenceOutcome];

/** Tracks when the agent speaks in one voice connection. The server only calculates when the audio ends. */
export class AgentSpeech {
  /** Counts the user's interruptions and transcript parts. */
  userSpeechCount = 0;
  private audioEndsAt = 0;
  private hasAudio = false;
  private isTurnOver = true;
  private isAnswerPending = false;

  constructor(private readonly isConnected: () => boolean) {}

  startReply() {
    this.isTurnOver = false;
  }

  addAudio(durationMs: number) {
    this.hasAudio = true;
    this.audioEndsAt = Math.max(this.audioEndsAt, Date.now() + PLAYBACK_MARGIN_MS) + durationMs;
  }

  endTurn() {
    this.isTurnOver = true;
    if (this.hasAudio) this.isAnswerPending = false;
  }

  recordUserSpeech() {
    this.userSpeechCount++;
    this.isAnswerPending = true;
    this.hasAudio = false;
  }

  stopAudio() {
    this.audioEndsAt = 0;
  }

  /** Call it before asking for the sentence. */
  expectSentence() {
    this.hasAudio = false;
  }

  async waitForSentence(): Promise<SentenceOutcome> {
    const startedAt = Date.now();
    const { userSpeechCount } = this;
    while (this.isConnected() && this.userSpeechCount === userSpeechCount) {
      const elapsedMs = Date.now() - startedAt;
      if (this.hasAudio && this.isSilent()) return SentenceOutcome.Played;
      if (!this.hasAudio && elapsedMs >= SENTENCE_START_TIMEOUT_MS) return SentenceOutcome.NotStarted;
      if (elapsedMs >= SENTENCE_TIMEOUT_MS) return SentenceOutcome.TooLong;
      await this.waitForNextCheck();
    }
    return SentenceOutcome.Interrupted;
  }

  /** Waits until the agent has answered the user and finished speaking, so that a message doesn't cut it off. */
  async waitUntilFree() {
    const startedAt = Date.now();
    while (this.isConnected()) {
      const elapsedMs = Date.now() - startedAt;
      const hasAnswered = !this.isAnswerPending || elapsedMs >= ANSWER_TIMEOUT_MS;
      if ((hasAnswered && this.isSilent()) || elapsedMs >= FREE_TIMEOUT_MS) return;
      await this.waitForNextCheck();
    }
  }

  private isSilent(): boolean {
    return this.isTurnOver && Date.now() >= this.audioEndsAt;
  }

  private waitForNextCheck(): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, CHECK_INTERVAL_MS));
  }
}
