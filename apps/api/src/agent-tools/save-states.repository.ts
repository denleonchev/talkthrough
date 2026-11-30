import { Injectable } from '@nestjs/common';

export const SaveState = {
  /** The values were read back, and nothing has changed since. */
  ReadBack: 'read_back',
  Saving: 'saving',
  Unclear: 'unclear',
} as const;

export type SaveState = (typeof SaveState)[keyof typeof SaveState];

@Injectable()
export class SaveStatesRepository {
  private readonly states = new Map<string, SaveState>();

  get(sessionId: string): SaveState | undefined {
    return this.states.get(sessionId);
  }

  set(sessionId: string, state: SaveState) {
    this.states.set(sessionId, state);
  }

  remove(sessionId: string) {
    this.states.delete(sessionId);
  }
}
