import { Injectable } from '@nestjs/common';

@Injectable()
export class SessionsRepository {
  private readonly sessionIds = new Set<string>();

  add(id: string) {
    this.sessionIds.add(id);
  }

  remove(id: string): boolean {
    return this.sessionIds.delete(id);
  }

  count(): number {
    return this.sessionIds.size;
  }
}
