// Simulated market rules. Every game gets its own random price path, so each
// stock behaves differently and no two games play out the same way.

const ROUND_SECONDS = 20;
const COUNTDOWN_SECONDS = 3;
const INITIAL_CASH = 1000;

// volatility: typical size of a one-tick move (0.05 = 5%).
const STOCKS = [
  { ticker: 'CHEM', name: 'Chem Stuff', basePrice: 50, volatility: 0.03 },
  { ticker: 'DOT', name: 'Dot Comms', basePrice: 80, volatility: 0.07 },
  { ticker: 'PAN', name: 'Pan Inc.', basePrice: 25, volatility: 0.05 },
  { ticker: 'YUM', name: 'Yummy Foods', basePrice: 40, volatility: 0.02 },
];
const STOCK_BY_TICKER = Object.fromEntries(STOCKS.map((stock) => [stock.ticker, stock]));

// Chance per tick that a stock gets surprise "news" (a sudden jump or crash).
const NEWS_CHANCE = 0.06;

function roundMoney(value) {
  return Math.round(value * 100) / 100;
}

// Standard normal random number (Box-Muller).
function randomNormal() {
  const u = 1 - Math.random();
  const v = Math.random();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

function createGame(players, now = Date.now()) {
  const startedAt = now + COUNTDOWN_SECONDS * 1000;
  const portfolios = {};
  for (const email of players) {
    portfolios[email] = { cash: INITIAL_CASH, holdings: {} };
  }
  return {
    startedAt,
    endsAt: startedAt + ROUND_SECONDS * 1000,
    tick: 0,
    prices: Object.fromEntries(STOCKS.map((stock) => [
      stock.ticker,
      {
        price: stock.basePrice,
        history: [stock.basePrice],
        // A hidden per-game trend so some stocks tend up and others down.
        trend: (Math.random() - 0.5) * stock.volatility,
      },
    ])),
    portfolios,
  };
}

function stepPrice(ticker, current) {
  const volatility = STOCK_BY_TICKER[ticker]?.volatility ?? 0.04;
  let move = (current.trend ?? 0) + volatility * randomNormal();
  if (Math.random() < NEWS_CHANCE) {
    const size = 0.08 + Math.random() * 0.12;
    move += Math.random() < 0.5 ? -size : size;
  }
  current.price = Math.max(1, roundMoney(current.price * (1 + move)));
  current.history.push(current.price);
}

// Advance the market to the current time. Returns true if any prices changed.
function advanceMarket(game, now = Date.now()) {
  const totalTicks = Math.round((game.endsAt - game.startedAt) / 1000);
  const targetTick = Math.min(Math.floor((now - game.startedAt) / 1000), totalTicks);
  let changed = false;
  while (game.tick < targetTick) {
    game.tick += 1;
    for (const [ticker, current] of Object.entries(game.prices)) {
      stepPrice(ticker, current);
    }
    changed = true;
  }
  return changed;
}

function portfolioValue(portfolio, prices) {
  if (!portfolio) return 0;
  return Object.entries(portfolio.holdings).reduce(
    (total, [ticker, holding]) => total + holding.shares * prices[ticker].price,
    portfolio.cash,
  );
}

// The game as one player sees it.
function gameView(group, email, now = Date.now()) {
  const game = group.game;
  if (!game) return null;

  const leaderboard = group.players
    .filter((player) => game.portfolios[player])
    .map((player) => {
      const value = roundMoney(portfolioValue(game.portfolios[player], game.prices));
      return { email: player, score: value, change: roundMoney(value - INITIAL_CASH) };
    })
    .sort((a, b) => b.score - a.score);

  return {
    status: group.status,
    startsIn: Math.max(0, Math.ceil((game.startedAt - now) / 1000)),
    remainingSeconds: Math.max(0, Math.ceil((game.endsAt - Math.max(now, game.startedAt)) / 1000)),
    roundSeconds: Math.round((game.endsAt - game.startedAt) / 1000),
    tick: game.tick,
    initialCash: INITIAL_CASH,
    stocks: Object.entries(game.prices).map(([ticker, value]) => ({
      ticker,
      name: STOCK_BY_TICKER[ticker]?.name ?? ticker,
      price: value.price,
      history: value.history,
    })),
    portfolio: game.portfolios[email] ?? null,
    leaderboard,
  };
}

module.exports = {
  ROUND_SECONDS,
  COUNTDOWN_SECONDS,
  INITIAL_CASH,
  STOCKS,
  roundMoney,
  createGame,
  advanceMarket,
  portfolioValue,
  gameView,
};
