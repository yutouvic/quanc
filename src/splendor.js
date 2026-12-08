const INVALID_MOVE = 'INVALID_MOVE';

export const GEMS = ['white', 'blue', 'green', 'red', 'black'];
export const TOKENS = [...GEMS, 'gold'];
export const TOKEN_LIMIT = 10;
export const RESERVE_LIMIT = 3;
export const WIN_PRESTIGE = 15;
export const RANDOM_STARTER = 'random';
const UNDO_LIMIT = 3;

const SUPPLY_BY_PLAYERS = { 2: 4, 3: 5, 4: 7 };

// Each row gives the prestige and five costs relative to the bonus colour.
// Rotating each row through all five colours gives each colour the same supply.
const CARD_PATTERNS = [
  [
    [0, [0, 2, 1, 0, 0]], [0, [2, 0, 0, 1, 0]],
    [0, [0, 1, 0, 2, 1]], [0, [1, 1, 1, 0, 1]],
    [0, [0, 0, 2, 0, 2]], [0, [1, 0, 0, 0, 3]],
    [0, [0, 0, 0, 4, 0]], [1, [0, 2, 0, 2, 1]],
  ],
  [
    [1, [1, 0, 4, 0, 0]], [1, [0, 2, 0, 3, 1]],
    [2, [0, 0, 5, 0, 1]], [2, [2, 3, 0, 0, 2]],
    [2, [0, 1, 0, 4, 2]], [3, [0, 0, 3, 0, 5]],
  ],
  [
    [3, [0, 4, 2, 0, 3]], [4, [0, 0, 7, 1, 1]],
    [4, [3, 0, 0, 4, 4]], [5, [0, 3, 6, 0, 4]],
  ],
];

function colorCounts(colors, getValue = () => 0) {
  return Object.fromEntries(colors.map(color => [color, getValue(color)]));
}

function makeDecks() {
  return CARD_PATTERNS.map((patterns, tier) =>
    GEMS.flatMap((bonus, colorIndex) => patterns.map(([points, costs], recipe) => ({
      id: `development-${tier + 1}-${bonus}-${recipe + 1}`,
      tier: tier + 1,
      bonus,
      points,
      cost: Object.fromEntries(costs.map((cost, offset) => [
        GEMS[(colorIndex + offset) % GEMS.length], cost,
      ])),
    }))),
  );
}

function makeNobles() {
  return [
    [4, 4, 0, 0, 0],
    [3, 0, 3, 0, 3],
  ].flatMap((requirements, pattern) => GEMS.map((_, index) => ({
    id: `noble-${pattern + 1}-${index + 1}`,
    points: 3,
    cost: colorCounts(GEMS, color =>
      requirements[(GEMS.indexOf(color) - index + GEMS.length) % GEMS.length]),
  })));
}

export const tokenCount = tokens => TOKENS.reduce((sum, color) => sum + tokens[color], 0);

export function bonusesOf(player) {
  const bonuses = colorCounts(GEMS);
  for (const card of player.purchased) bonuses[card.bonus]++;
  return bonuses;
}

function prestigeOf(player) {
  return [...player.purchased, ...player.nobles].reduce((sum, card) => sum + card.points, 0);
}

export function paymentQuote(player, card) {
  const bonuses = bonusesOf(player);
  const cost = colorCounts(GEMS, color => Math.max(0, card.cost[color] - bonuses[color]));
  const minimumGold = colorCounts(GEMS, color => Math.max(0, cost[color] - player.tokens[color]));
  const affordable = GEMS.reduce((sum, color) => sum + minimumGold[color], 0) <= player.tokens.gold;
  return { cost, minimumGold, affordable };
}

export function eligibleNobles(player, nobles) {
  const bonuses = bonusesOf(player);
  return nobles.filter(noble => GEMS.every(color => bonuses[color] >= noble.cost[color]));
}

export function availableColors(bank) {
  return GEMS.filter(color => bank[color] > 0);
}

export function canTakeGems(bank, colors) {
  if (!Array.isArray(colors) || colors.length === 0 || colors.length > 3) return false;
  if (!colors.every(color => GEMS.includes(color) && bank[color] > 0)) return false;
  if (colors.length === 2 && colors[0] === colors[1]) return bank[colors[0]] >= 4;
  return new Set(colors).size === colors.length && colors.length === Math.min(3, availableColors(bank).length);
}

export function canTakeTurnAction(G, player, deckCounts = G.decks.map(deck => deck.length)) {
  if (availableColors(G.bank).length) return true;
  const market = G.market.flat().filter(Boolean);
  if (player.reserved.length < RESERVE_LIMIT && (market.length || deckCounts.some(count => count > 0))) return true;
  return [...market, ...player.reserved.map(entry => entry.card)].some(card => paymentQuote(player, card).affordable);
}

function freshState() {
  return {
    lobby: { ready: {}, started: false },
    playOrder: [],
    startingPlayer: null,
    players: {},
    bank: colorCounts(TOKENS),
    decks: [[], [], []],
    market: [[], [], []],
    nobles: [],
    step: 'action',
    round: 1,
    finalRound: false,
    results: null,
    lastAction: null,
    pendingTurn: null,
    undoCount: {},
  };
}

function openMarket({ G, ctx, playerID, events, random }, startingPlayer = RANDOM_STARTER) {
  if (G.lobby.started || playerID !== (G.hostID ?? '0')) return INVALID_MOVE;
  const participants = Object.keys(G.lobby.ready)
    .filter(id => G.lobby.ready[id] && ctx.playOrder.includes(id))
    .sort((a, b) => Number(a) - Number(b));
  const count = participants.length;
  if (!SUPPLY_BY_PLAYERS[count]) return INVALID_MOVE;
  if (startingPlayer !== RANDOM_STARTER && !participants.includes(startingPlayer)) return INVALID_MOVE;

  G.startingPlayer = startingPlayer === RANDOM_STARTER ? participants[random.Die(count) - 1] : startingPlayer;
  G.playOrder = participants;
  G.players = Object.fromEntries(participants.map(id => [id, {
    tokens: colorCounts(TOKENS), reserved: [], purchased: [], nobles: [],
  }]));
  G.bank = colorCounts(TOKENS, color => color === 'gold' ? 5 : SUPPLY_BY_PLAYERS[count]);
  G.decks = makeDecks().map(deck => random.Shuffle(deck));
  G.market = G.decks.map(deck => deck.splice(0, 4));
  G.nobles = random.Shuffle(makeNobles()).slice(0, count + 1);
  G.lobby.started = true;
  events.endPhase();
}

function finishTurn({ G, ctx, playerID, events }) {
  if (prestigeOf(G.players[playerID]) >= WIN_PRESTIGE) G.finalRound = true;
  const roundEnds = (ctx.playOrderPos + 1) % G.playOrder.length === G.playOrder.indexOf(G.startingPlayer);
  if (G.finalRound && roundEnds) {
    const standings = G.playOrder.map(id => ({
      id,
      points: prestigeOf(G.players[id]),
      developmentCount: G.players[id].purchased.length,
    })).sort((a, b) => b.points - a.points || a.developmentCount - b.developmentCount);
    const first = standings[0];
    G.results = {
      standings,
      winners: standings.filter(row =>
        row.points === first.points && row.developmentCount === first.developmentCount).map(row => row.id),
    };
    G.step = 'finished';
    return;
  }

  if (roundEnds) G.round++;
  G.step = 'action';
  events.endTurn();
}

function grantNoble(G, playerID, noble) {
  G.players[playerID].nobles.push(noble);
  G.nobles = G.nobles.filter(other => other.id !== noble.id);
  G.lastAction.noble = true;
}

// Only the acting player sees tentative changes. The decks are untouched until
// the turn is confirmed, so a rollback never needs to put a revealed card back.
function beginTurnAction(G, playerID, type, draw = null) {
  const player = G.players[playerID];
  G.pendingTurn = {
    playerID,
    draw,
    before: {
      bank: { ...G.bank },
      market: G.market.map(row => [...row]),
      nobles: [...G.nobles],
      lastAction: G.lastAction,
      player: {
        tokens: { ...player.tokens },
        purchased: [...player.purchased],
        reserved: [...player.reserved],
        nobles: [...player.nobles],
      },
    },
  };
  G.lastAction = { playerID, type };
}

function resolveAfterAction(context) {
  const { G, playerID } = context;
  const player = G.players[playerID];
  if (tokenCount(player.tokens) > TOKEN_LIMIT) {
    G.step = 'return';
    return;
  }
  const nobles = eligibleNobles(player, G.nobles);
  if (nobles.length > 1) {
    G.step = 'noble';
    return;
  }
  if (nobles.length === 1) grantNoble(G, playerID, nobles[0]);
  G.step = 'confirm';
}

function marketIndex(G, tier, slot, cardID) {
  if (!Number.isInteger(tier) || !Number.isInteger(slot)) return null;
  const card = G.market[tier]?.[slot];
  return card && card.id === cardID ? card : null;
}

function takeGems(context, colors) {
  const { G, playerID } = context;
  if (!canTakeGems(G.bank, colors)) return INVALID_MOVE;
  beginTurnAction(G, playerID, 'take');
  for (const color of colors) {
    G.bank[color]--;
    G.players[playerID].tokens[color]++;
  }
  resolveAfterAction(context);
}

function reserveCard(context, source, tier, slot, cardID) {
  const { G, playerID } = context;
  const player = G.players[playerID];
  if (player.reserved.length >= RESERVE_LIMIT) return INVALID_MOVE;

  if (source === 'deck') {
    if (!Number.isInteger(tier) || !G.decks[tier]?.length) return INVALID_MOVE;
    beginTurnAction(G, playerID, 'reserve', { type: 'blind', tier });
    player.reserved.push({ blind: true, tier: tier + 1 });
  } else if (source === 'market') {
    const card = marketIndex(G, tier, slot, cardID);
    if (!card) return INVALID_MOVE;
    beginTurnAction(G, playerID, 'reserve', { type: 'market', tier, slot });
    player.reserved.push({ card, blind: false });
    G.market[tier][slot] = null;
  } else {
    return INVALID_MOVE;
  }
  if (G.bank.gold > 0) {
    G.bank.gold--;
    player.tokens.gold++;
  }
  resolveAfterAction(context);
}

function buyCard(context, source, tier, slot, cardID, goldByColor) {
  const { G, playerID } = context;
  const player = G.players[playerID];
  let card;
  let reservedIndex;
  if (source === 'reserved') {
    reservedIndex = player.reserved.findIndex(entry => entry.card?.id === cardID);
    card = player.reserved[reservedIndex]?.card;
  } else if (source === 'market') {
    card = marketIndex(G, tier, slot, cardID);
  }
  if (!card) return INVALID_MOVE;

  const { cost, minimumGold, affordable } = paymentQuote(player, card);
  const gold = goldByColor === undefined ? minimumGold : goldByColor;
  if (!affordable || !gold || !GEMS.every(color =>
    Number.isInteger(gold[color]) && gold[color] >= minimumGold[color] && gold[color] <= cost[color])) {
    return INVALID_MOVE;
  }
  const totalGold = GEMS.reduce((sum, color) => sum + gold[color], 0);
  if (totalGold > player.tokens.gold) return INVALID_MOVE;

  beginTurnAction(G, playerID, 'buy', source === 'market' ? { type: 'market', tier, slot } : null);
  for (const color of GEMS) {
    const paid = cost[color] - gold[color];
    player.tokens[color] -= paid;
    G.bank[color] += paid;
  }
  player.tokens.gold -= totalGold;
  G.bank.gold += totalGold;
  player.purchased.push(card);
  if (source === 'market') G.market[tier][slot] = null;
  else player.reserved.splice(reservedIndex, 1);

  resolveAfterAction(context);
}

function returnTokens(context, counts) {
  const { G, playerID } = context;
  const { tokens } = G.players[playerID];
  const excess = tokenCount(tokens) - TOKEN_LIMIT;
  if (!counts || !TOKENS.every(color =>
    Number.isInteger(counts[color]) && counts[color] >= 0 && counts[color] <= tokens[color]) ||
    tokenCount(counts) !== excess) return INVALID_MOVE;
  for (const color of TOKENS) {
    tokens[color] -= counts[color];
    G.bank[color] += counts[color];
  }
  resolveAfterAction(context);
}

function claimNoble(context, nobleID) {
  const { G, playerID } = context;
  const noble = eligibleNobles(G.players[playerID], G.nobles).find(entry => entry.id === nobleID);
  if (!noble) return INVALID_MOVE;
  grantNoble(G, playerID, noble);
  G.step = 'confirm';
}

function passTurn(context) {
  const { G, playerID } = context;
  if (canTakeTurnAction(G, G.players[playerID])) return INVALID_MOVE;
  beginTurnAction(G, playerID, 'pass');
  resolveAfterAction(context);
}

function undoTurn({ G, playerID }) {
  const used = G.undoCount?.[playerID] ?? 0;
  if (!G.pendingTurn || used >= UNDO_LIMIT) return INVALID_MOVE;
  const { bank, market, nobles, lastAction, player } = G.pendingTurn.before;
  Object.assign(G, { bank, market, nobles, lastAction, step: 'action', pendingTurn: null });
  G.players[playerID] = player;
  G.undoCount ??= {};
  G.undoCount[playerID] = used + 1;
}

function confirmTurn(context) {
  const { G, playerID } = context;
  if (!G.pendingTurn) return INVALID_MOVE;
  const draw = G.pendingTurn.draw;
  if (draw?.type === 'blind') {
    const reserved = G.players[playerID].reserved;
    reserved[reserved.length - 1] = { card: G.decks[draw.tier].shift(), blind: true };
  } else if (draw?.type === 'market') {
    G.market[draw.tier][draw.slot] = G.decks[draw.tier].shift() ?? null;
  }
  G.pendingTurn = null;
  finishTurn(context);
}

function onTurn(step, move) {
  const allowedSteps = Array.isArray(step) ? step : [step];
  return {
    client: false,
    redact: true,
    move: (context, ...args) => {
      const { ctx, G, playerID } = context;
      if (playerID !== ctx.currentPlayer || !allowedSteps.includes(G.step)) return INVALID_MOVE;
      return move(context, ...args);
    },
  };
}

export const SplendorGame = {
  name: 'splendor',
  minPlayers: 2,
  maxPlayers: 4,
  disableUndo: true,
  setup: freshState,
  phases: {
    lobby: {
      start: true,
      next: 'play',
      turn: { activePlayers: { all: 'waiting' } },
      moves: {
        lobbyReady: ({ G, playerID }) => { G.lobby.ready[playerID] = true; },
        startGame: { client: false, move: openMarket },
      },
    },
    play: {
      turn: {
        order: {
          playOrder: ({ G }) => G.playOrder,
          first: ({ G }) => G.playOrder.indexOf(G.startingPlayer),
          next: ({ ctx }) => (ctx.playOrderPos + 1) % ctx.playOrder.length,
        },
        activePlayers: { all: 'seated' },
      },
      moves: {
        takeGems: onTurn('action', takeGems),
        reserveCard: onTurn('action', reserveCard),
        buyCard: onTurn('action', buyCard),
        returnTokens: onTurn('return', returnTokens),
        claimNoble: onTurn('noble', claimNoble),
        passTurn: onTurn('action', passTurn),
        undoTurn: onTurn(['return', 'noble', 'confirm'], undoTurn),
        endTurn: onTurn('confirm', confirmTurn),
        backToLobby: {
          client: false,
          move: ({ G, playerID, events }) => {
            const hostID = G.hostID ?? '0';
            if (!G.results && playerID !== hostID) return INVALID_MOVE;
            events.setPhase('lobby');
            return { ...freshState(), hostID };
          },
        },
      },
    },
  },

  playerView: ({ G, playerID }) => {
    const { decks, players, pendingTurn, undoCount, ...publicState } = G;
    const before = pendingTurn && pendingTurn.playerID !== playerID ? pendingTurn.before : null;
    return {
      ...publicState,
      ...(before ? {
        bank: before.bank,
        market: before.market,
        nobles: before.nobles,
        lastAction: before.lastAction,
        step: 'action',
      } : {}),
      undoLeft: UNDO_LIMIT - (undoCount?.[playerID] ?? 0),
      deckCounts: decks.map(deck => deck.length),
      players: Object.fromEntries(Object.entries(players).map(([id, current]) => {
        const player = before && id === pendingTurn.playerID ? before.player : current;
        return [id, {
          ...player,
          prestige: prestigeOf(player),
          reserved: player.reserved.map(entry => entry.blind && id !== playerID
            ? { blind: true, tier: entry.card?.tier ?? entry.tier }
            : entry),
        }];
      })),
    };
  },
};
