export class CrmLoggedInEvent {
  static readonly eventName = 'crm.logged-in';

  constructor(readonly sessionId: string) {}
}
