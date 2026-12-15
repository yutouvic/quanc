import { readyBots } from './lobby.js';

const INVALID_MOVE = 'INVALID_MOVE';

export const GEMS = ['white', 'blue', 'green', 'red', 'black'];
export const TOKENS = [...GEMS, 'gold'];
export const TOKEN_LIMIT = 10;
export const RESERVE_LIMIT = 3;
export const WIN_PRESTIGE = 15;
export const RANDOM_STARTER = 'random';
const UNDO_LIMIT = 3;

const SUPPLY_BY_PLAYERS = { 2: 4, 3: 5, 4: 7 };

// Transcribed from the four supplied card photos. Costs are always ordered
// white, blue, green, red, black; each colour has its own printed recipes.
const CARD_DATA = [
  {
    white: [[0,'31001'],[0,'02201'],[0,'01211'],[0,'02002'],[0,'01111'],[0,'03000'],[0,'00021'],[1,'00040']],
    blue:  [[0,'01310'],[0,'10220'],[0,'10121'],[0,'00202'],[0,'10111'],[0,'00003'],[0,'10002'],[1,'00400']],
    green: [[0,'13100'],[0,'01022'],[0,'11012'],[0,'02020'],[0,'11011'],[0,'00030'],[0,'21000'],[1,'00004']],
    red:   [[0,'10013'],[0,'20102'],[0,'21101'],[0,'20020'],[0,'11101'],[0,'30000'],[0,'02100'],[1,'40000']],
    black: [[0,'00131'],[0,'22010'],[0,'12110'],[0,'20200'],[0,'11110'],[0,'00300'],[0,'00210'],[1,'04000']],
  },
  {
    white: [[1,'23030'],[1,'00322'],[2,'00142'],[2,'00050'],[2,'00053'],[3,'60000']],
    blue:  [[1,'02303'],[1,'02230'],[2,'20014'],[2,'05000'],[2,'53000'],[3,'06000']],
    green: [[1,'30230'],[1,'23002'],[2,'42001'],[2,'00500'],[2,'05300'],[3,'00600']],
    red:   [[1,'03023'],[1,'20023'],[2,'14200'],[2,'00005'],[2,'30005'],[3,'00060']],
    black: [[1,'30302'],[1,'32200'],[2,'01420'],[2,'50000'],[2,'00530'],[3,'00006']],
  },
  {
    white: [[4,'00007'],[5,'30007'],[4,'30036'],[3,'03353']],
    blue:  [[4,'70000'],[5,'73000'],[4,'63003'],[3,'30335']],
    green: [[4,'07000'],[5,'07300'],[4,'36300'],[3,'53303']],
    red:   [[4,'00700'],[5,'00730'],[4,'03630'],[3,'03533']],
    black: [[4,'00070'],[5,'00073'],[4,'00363'],[3,'35033']],
  },
];

function colorCounts(colors, getValue = () => 0) {
  return Object.fromEntries(colors.map(color => [color, getValue(color)]));
}

function printedCosts(costs) {
  return Object.fromEntries(GEMS.map((color, index) => [color, Number(costs[index])]));
}

function makeDecks() {
  return CARD_DATA.map((colors, tier) =>
    GEMS.flatMap(bonus => colors[bonus].map(([points, costs], recipe) => ({
      id: `development-${tier + 1}-${bonus}-${recipe + 1}`,
      tier: tier + 1,
      bonus,
      points,
      cost: printedCosts(costs),
    }))),
  );
}

function makeNobles() {
  // Photo 4: five pairs requiring four bonuses and five triples requiring three.
  return ['00044', '00440', '04400', '44000', '40004',
    '30033', '00333', '03330', '33300', '33003'].map((costs, index) => ({
    id: `noble-${Math.floor(index / 5) + 1}-${index % 5 + 1}`,
    points: 3,
    cost: printedCosts(costs),
  }));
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

export function paymentQuote(player, card, bonuses = bonusesOf(player)) {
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
    turnReports: [],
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
    report: {},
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
  const taken = {};
  for (const color of colors) {
    G.bank[color]--;
    G.players[playerID].tokens[color]++;
    taken[color] = (taken[color] ?? 0) + 1;
  }
  G.pendingTurn.report.taken = taken;
  resolveAfterAction(context);
}

function reserveCard(context, source, tier, slot, cardID) {
  const { G, playerID } = context;
  const player = G.players[playerID];
  if (player.reserved.length >= RESERVE_LIMIT) return INVALID_MOVE;

  if (source === 'deck') {
    if (!Number.isInteger(tier) || !G.decks[tier]?.length) return INVALID_MOVE;
    beginTurnAction(G, playerID, 'reserve', { type: 'blind', tier });
    G.pendingTurn.report.card = { tier: tier + 1 };
    player.reserved.push({ blind: true, tier: tier + 1 });
  } else if (source === 'market') {
    const card = marketIndex(G, tier, slot, cardID);
    if (!card) return INVALID_MOVE;
    beginTurnAction(G, playerID, 'reserve', { type: 'market', tier, slot });
    G.pendingTurn.report.card = { tier: card.tier, bonus: card.bonus };
    player.reserved.push({ card, blind: false });
    G.market[tier][slot] = null;
  } else {
    return INVALID_MOVE;
  }
  if (G.bank.gold > 0) {
    G.bank.gold--;
    player.tokens.gold++;
    G.pendingTurn.report.gold = true;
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
  const paid = colorCounts(TOKENS, color => color === 'gold' ? totalGold : cost[color] - gold[color]);
  G.pendingTurn.report = { paid, source, card: { tier: card.tier, bonus: card.bonus } };
  for (const color of TOKENS) {
    player.tokens[color] -= paid[color];
    G.bank[color] += paid[color];
  }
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
  G.pendingTurn.report.returned = colorCounts(TOKENS, color => counts[color]);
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
  const before = prestigeOf(G.pendingTurn.before.player);
  const after = prestigeOf(G.players[playerID]);
  G.turnReports ??= [];
  G.turnReports.push({
    round: G.round,
    ...G.lastAction,
    ...G.pendingTurn.report,
    ...(before === after ? {} : { score: { before, after } }),
  });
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
            const fresh = freshState();
            readyBots(fresh.lobby, G.lobby.botIDs);
            return { ...fresh, hostID };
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
