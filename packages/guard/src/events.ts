import { defineEvent } from '@alliage/lifecycle';

import { AbstractGuard, Denial, GuardContext } from './guard.js';

export interface GuardActivateEventPayload extends GuardContext {
  /**
   * In the order they are asked in
   */
  guards: AbstractGuard[];
}

export class GuardPreActivateEvent extends defineEvent<GuardActivateEventPayload>()(
  '@guard/GUARD_EVENTS/PRE_ACTIVATE',
  { writable: ['guards'], frozen: ['guards'] },
) {}

export class GuardPostActivateEvent extends defineEvent<GuardActivateEventPayload>()(
  '@guard/GUARD_EVENTS/POST_ACTIVATE',
  { frozen: ['guards'] },
) {}

export interface GuardDeniedEventPayload extends GuardContext {
  /**
   * The guard that refused the request
   */
  guard: AbstractGuard;
  status: number;
  body: Required<Denial>['body'];
}

export class GuardDeniedEvent extends defineEvent<GuardDeniedEventPayload>()(
  '@guard/GUARD_EVENTS/DENIED',
  { writable: ['status', 'body'] },
) {}
