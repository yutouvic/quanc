import { TOKENS } from './splendor.js';

export function createSplendorFlights() {
  let previous = null;
  let board = null;
  const flying = new Map();
  const motion = matchMedia('(prefers-reduced-motion: reduce)');

  function clear() {
    for (const [node, animation] of flying) {
      animation.cancel();
      node.remove();
    }
    flying.clear();
  }

  function reset() {
    clear();
    previous = null;
    board = null;
  }

  function capture(state, root) {
    if (board !== root) reset();
    const before = previous;
    board = root;
    previous = state;
    if (motion.matches || !state.isConnected || (before?.G.undoLeft > state.G.undoLeft)) clear();
    if (!state.isConnected || !before?.isConnected || motion.matches || !root) return;

    const { G, ctx, playerID } = state;
    const reports = G.turnReports ?? [];
    const report = reports.length === (before.G.turnReports?.length ?? 0) + 1 ? reports.at(-1) : null;
    const observed = report && report.playerID !== playerID && before.ctx.currentPlayer === report.playerID;
    const ownTurn = ctx.turn === before.ctx.turn && ctx.currentPlayer === playerID &&
      before.ctx.currentPlayer === playerID && G.step !== 'action';
    if (!observed && !ownTurn) return;

    const actor = observed ? report.playerID : playerID;
    const oldPlayer = before.G.players[actor];
    const player = G.players[actor];
    if (!oldPlayer || !player) return;
    const row = `[data-player="${actor}"]`;
    const ledger = `${row} > summary`;
    const jobs = [];

    function add(sourceSelector, target, faceSelector = sourceSelector) {
      const source = root.querySelector(sourceSelector);
      const rect = source?.getBoundingClientRect();
      if (!rect?.width || !rect.height) return;
      const face = root.querySelector(faceSelector)?.cloneNode(true);
      jobs.push({ rect, target, face, faceSelector });
    }

    if (observed || before.G.step === 'action') {
      const action = observed ? report : G.lastAction;
      if (action?.type === 'take' || action?.type === 'reserve') {
        for (const color of TOKENS) {
          const count = observed
            ? (color === 'gold' ? Number(Boolean(report.gold)) : report.taken?.[color] ?? 0)
            : player.tokens[color] - oldPlayer.tokens[color];
          for (let i = 0; i < count; i++) {
            add(`#sp-bank [data-color="${color}"] .sp-gem`, `${ledger} [data-gem="${color}"] .sp-gem`);
          }
        }
      }
      if (action?.type === 'buy') {
        const card = player.purchased.at(-1);
        const face = `[data-card="${card.id}"]`;
        const market = `#sp-market ${face}`;
        const ownReserve = `#sp-reserve ${face}`;
        const source = root.querySelector(market) ? market : observed ? `${ledger} .sp-ledger-reserve-count` : ownReserve;
        const target = root.querySelector(`${row}[open]`) ? `${row} ${face}` : `${ledger} .sp-ledger-score`;
        add(source, target, face);
      }
      if (action?.type === 'reserve') {
        const reserve = player.reserved.at(-1);
        const source = reserve.blind
          ? `#sp-market .sp-deck[data-tier="${reserve.card?.tier ?? reserve.tier}"]`
          : `#sp-market [data-card="${reserve.card.id}"]`;
        const target = observed ? `${ledger} .sp-ledger-reserve-count` : '#sp-reserve > :last-child';
        add(source, target);
      }
    }

    if (player.nobles.length > oldPlayer.nobles.length) {
      const noble = player.nobles.at(-1);
      add(`#sp-nobles [data-noble="${noble.id}"]`, `${ledger} .sp-ledger-score`);
    }

    return () => jobs.forEach((job, index) => fly(root, job, index));
  }

  function fly(root, { rect, target, face, faceSelector }, index) {
    if (!root.isConnected) return;
    const destination = root.querySelector(target)?.getBoundingClientRect();
    if (!destination?.width || !destination.height) return;
    const { innerWidth: width, innerHeight: height } = window;
    const onScreen = box => box.right > 0 && box.left < width && box.bottom > 0 && box.top < height;
    if (!onScreen(rect) && !onScreen(destination)) return;
    face ??= root.querySelector(faceSelector)?.cloneNode(true);
    if (!face) return;
    face.classList.remove('sp-affordable');
    face.classList.add('sp-flight-face');
    for (const attribute of ['data-card', 'data-noble', 'data-focus', 'aria-pressed']) {
      face.removeAttribute(attribute);
    }

    const center = box => [
      Math.min(width - 14, Math.max(14, box.left + box.width / 2)),
      Math.min(height - 14, Math.max(14, box.top + box.height / 2)),
    ];
    const [x, y] = center(rect);
    const [endX, endY] = center(destination);
    const dx = endX - x;
    const dy = endY - y;
    const lift = Math.min(44, Math.hypot(dx, dy) * .17);

    const node = document.createElement('div');
    node.className = 'sp-flight';
    node.inert = true;
    node.setAttribute('aria-hidden', 'true');
    Object.assign(node.style, {
      left: `${x - rect.width / 2}px`, top: `${y - rect.height / 2}px`,
      width: `${rect.width}px`, height: `${rect.height}px`,
    });
    node.append(face);
    root.append(node);
    const delay = Math.min(index, 5) * 45;
    const duration = 530;
    const animation = node.animate([
      { transform: 'translate(0, 0) scale(1)', opacity: 1 },
      { transform: `translate(${dx * .55}px, ${dy * .5 - lift}px) scale(.8)`, opacity: 1, offset: .55 },
      { transform: `translate(${dx}px, ${dy}px) scale(.28)`, opacity: 0 },
    ], { duration, delay, easing: 'cubic-bezier(.2,.65,.35,1)', fill: 'backwards' });
    flying.set(node, animation);
    const remove = () => {
      clearTimeout(cleanup);
      node.remove();
      flying.delete(node);
    };
    // A background tab can suspend the animation timeline.
    const cleanup = setTimeout(remove, duration + delay + 200);
    animation.onfinish = remove;
    animation.oncancel = remove;
  }

  return { capture, reset };
}
