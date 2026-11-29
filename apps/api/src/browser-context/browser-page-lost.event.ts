export class BrowserPageLostEvent {
  static readonly eventName = 'browser-page.lost';

  constructor(readonly sessionId: string) {}
}
