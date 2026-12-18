import { CreateGameReducer, ProcessGameConfig } from 'boardgame.io/dist/esm/internal.js';
import { createBot } from './bots.js';
import { RESPONSE_MS } from './blood-bound.js';

// One deadline per attack, independent of the normal bot delay, chat messages,
// and the presence of any connected client. All writes use the socket queue.
export class BloodBoundClock {
  constructor(server, game) {
    this.server = server;
    this.game = game;
    this.reduce = CreateGameReducer({ game:ProcessGameConfig(game) });
    this.pending = new Map();
  }

  sync(matchID, G) {
    const deadline = G.step === 'respond' ? G.attack.deadline : null;
    const previous = this.pending.get(matchID);
    if (previous?.deadline === deadline) return;
    clearTimeout(previous?.bots);
    clearTimeout(previous?.expiry);
    this.pending.delete(matchID);
    if (!deadline) return;
    const entry = { deadline };
    this.pending.set(matchID, entry);
    const schedule = (at, expire) => setTimeout(() => {
      if (this.pending.get(matchID) !== entry) return;
      this.server.transport.getMatchQueue(matchID).add(async () => {
        if (this.pending.get(matchID) !== entry) return;
        const { state, metadata } = await this.server.db.fetch(matchID, { state:true, metadata:true });
        if (metadata?.gameName !== this.game.name || state?.G.step !== 'respond'
            || state.G.attack.deadline !== deadline) {
          this.sync(matchID, {});
          return;
        }
        let next = state;
        if (Date.now() >= deadline) {
          next = this.reduce(state, { type:'MAKE_MOVE', payload:{
            type:'respond', args:['timeout', deadline], playerID:state.G.attack.target,
          } });
        } else if (expire) {
          entry.expiry = schedule(deadline, true);
          return;
        } else {
          // Every bot decides against the same pre-vote view. Publish once,
          // even at a full table, so eleven AI replies fit in the human window.
          for (const id of state.G.attack.waiting) {
            if (!metadata.players[id]?.isBot) continue;
            const { action } = await createBot(this.game).play(state, id);
            if (action && next.G.step === 'respond') next = this.reduce(next, action);
          }
        }
        if (next._stateID === state._stateID) return;
        await this.server.db.setState(matchID, next);
        this.sync(matchID, next.G);
        this.server.transport.pubSub.publish('MATCH-' + matchID, { type:'update', args:[matchID, next] });
      }).catch(error => console.error('[Blood Bound] response timer failed', error));
    }, Math.max(0, at - Date.now()));
    entry.bots = schedule(deadline - RESPONSE_MS + 1000, false);
    entry.expiry = schedule(deadline, true);
  }
}
