import { announceUpcomingIfDue } from "./announce-upcoming";
import type { ApplicationContext } from "./context";
import { toSessionView, type SessionView } from "./session-view";

/**
 * Called periodically by the infrastructure: announces the upcoming word once its delay has
 * elapsed and returns a fresh view. Returns undefined when no session was ever started.
 */
export class Tick {
  private readonly context: ApplicationContext;

  constructor(context: ApplicationContext) {
    this.context = context;
  }

  execute(): SessionView | undefined {
    const { store, policy, speech, clock } = this.context;
    const active = store.current;
    if (active === undefined) {
      return undefined;
    }
    if (!active.session.isFinished) {
      announceUpcomingIfDue(active, speech, clock.now());
    }
    return toSessionView(active, policy);
  }
}
