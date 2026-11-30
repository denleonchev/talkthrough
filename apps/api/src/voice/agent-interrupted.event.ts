export class AgentInterruptedEvent {
  static readonly eventName = 'agent.interrupted';

  constructor(readonly sessionId: string) {}
}
