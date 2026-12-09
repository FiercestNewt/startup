const http = require('http');
const cookieParser = require('cookie-parser');
const bcrypt = require('bcryptjs');
const express = require('express');
const uuid = require('uuid');
const DB = require('./database.js');
const { createLiveServer } = require('./live.js');
const {
  INITIAL_CASH,
  roundMoney,
  createGame,
  advanceMarket,
  portfolioValue,
  gameView,
} = require('./market.js');

const authCookieName = 'token';
const GAME_LOOP_MS = 250;

// The service port. In production the front-end code is statically hosted by the service on the same port.
const port = process.env.PORT || 4000;

const app = express();
const httpServer = http.createServer(app);

// JSON body parsing using built-in middleware
app.use(express.json());

// Use the cookie parser middleware for tracking authentication tokens
app.use(cookieParser());

// Serve up the front-end static content hosting
app.use(express.static('public'));

// Router for service endpoints
const apiRouter = express.Router();
app.use(`/api`, apiRouter);

// Groups that are in a lobby or mid-game live in memory, so the game loop,
// trades, and joins all change the same object instead of overwriting each
// other in the database. Every change is still saved to MongoDB.
const liveGroups = new Map();
const gameLoops = new Map();

const live = createLiveServer(httpServer, {
  authenticate: (token) => findUser('token', token),
  openGroup: async (user, code) => {
    const group = await findGroup(code);
    if (!group) throw new Error('Group not found');
    if (!group.players.includes(user.email)) throw new Error('You are not in this group');
    return group;
  },
  snapshot,
  getScores: publicScores,
});

apiRouter.post('/auth/create', async (req, res) => {
  const email = normalizeString(req.body.email);
  const password = req.body.password;

  if (!email || typeof password !== 'string' || password.length < 1) {
    res.status(400).send({ msg: 'Email and password are required' });
    return;
  }

  if (await findUser('email', email)) {
    res.status(409).send({ msg: 'An account with that email already exists' });
    return;
  }

  const user = await createUser(email, password);
  setAuthCookie(res, user.token);
  res.status(201).send({ email: user.email });
});

apiRouter.post('/auth/login', async (req, res) => {
  const email = normalizeString(req.body.email);
  const user = await findUser('email', email);

  if (user && typeof req.body.password === 'string' && await bcrypt.compare(req.body.password, user.password)) {
    user.token = uuid.v4();
    await DB.updateUser(user);
    setAuthCookie(res, user.token);
    res.send({ email: user.email });
    return;
  }

  res.status(401).send({ msg: 'Wrong email or password' });
});

apiRouter.delete('/auth/logout', async (req, res) => {
  const user = await findUser('token', req.cookies[authCookieName]);
  if (user) {
    await DB.updateUserRemoveAuth(user);
  }
  res.clearCookie(authCookieName);
  res.status(204).end();
});

apiRouter.get('/auth/me', verifyAuth, (req, res) => {
  res.send({ email: req.user.email });
});

// Create a group and add the authenticated player as its host and first member.
apiRouter.post('/groups', verifyAuth, async (req, res) => {
  const name = normalizeString(req.body.name);
  if (!name || name.length > 50) {
    res.status(400).send({ msg: 'Group name must be between 1 and 50 characters' });
    return;
  }

  const group = await addGroup({ name, host: req.user.email });
  res.status(201).send(publicGroup(group));
});

// Return groups without exposing authentication data.
apiRouter.get('/groups', verifyAuth, async (_req, res) => {
  const groups = await DB.getGroups();
  res.send(groups.map(publicGroup));
});

apiRouter.get('/groups/:code', verifyAuth, async (req, res) => {
  const group = await findGroup(req.params.code);
  if (!group) {
    res.status(404).send({ msg: 'Group not found' });
    return;
  }
  res.send(publicGroup(group));
});

apiRouter.post('/groups/:code/join', verifyAuth, async (req, res) => {
  const group = await findGroup(req.params.code);
  if (!group) {
    res.status(404).send({ msg: 'No group has that code' });
    return;
  }
  if (group.status !== 'lobby' && !group.players.includes(req.user.email)) {
    res.status(409).send({ msg: 'That game has already started' });
    return;
  }

  if (!group.players.includes(req.user.email)) {
    group.players.push(req.user.email);
    await DB.updateGroup(group);
    live.publishGroup(group);
  }
  res.send(publicGroup(group));
});

apiRouter.post('/groups/:code/start', verifyAuth, async (req, res) => {
  const group = await findGroup(req.params.code);
  if (!group) {
    res.status(404).send({ msg: 'Group not found' });
    return;
  }
  if (group.host !== req.user.email) {
    res.status(403).send({ msg: 'Only the host can start the game' });
    return;
  }
  if (group.status !== 'lobby') {
    res.status(409).send({ msg: 'The game has already started' });
    return;
  }

  await startGroupGame(group);
  res.send(publicGroup(group));
});

// Leaving only changes a group while it is still in the lobby. Once a game has
// started, players keep their spot so their scores still count.
apiRouter.delete('/groups/:code/leave', verifyAuth, async (req, res) => {
  const group = await findGroup(req.params.code);
  if (!group) {
    res.status(404).send({ msg: 'Group not found' });
    return;
  }

  if (group.status === 'lobby') {
    if (group.host === req.user.email) {
      await DB.deleteGroup(group.id);
      liveGroups.delete(group.code);
      live.closeGroup(group.code, 'The host closed this group');
    } else if (group.players.includes(req.user.email)) {
      group.players = group.players.filter((email) => email !== req.user.email);
      await DB.updateGroup(group);
      live.publishGroup(group);
    }
  }
  res.status(204).end();
});

// Create a one-player game and start it right away.
apiRouter.post('/games/solo', verifyAuth, async (req, res) => {
  const group = await addGroup({ name: 'Solo game', host: req.user.email, solo: true });
  await startGroupGame(group);
  res.status(201).send(publicGroup(group));
});

apiRouter.get('/games/:code', verifyAuth, async (req, res) => {
  const group = await findGroup(req.params.code);
  if (!group || !group.game || !group.players.includes(req.user.email)) {
    res.status(404).send({ msg: 'Game not found' });
    return;
  }
  res.send(snapshot(group, req.user.email));
});

apiRouter.post('/games/:code/trade', verifyAuth, async (req, res) => {
  const group = await findGroup(req.params.code);
  if (!group || !group.game || !group.players.includes(req.user.email)) {
    res.status(404).send({ msg: 'Game not found' });
    return;
  }

  const now = Date.now();
  if (group.status !== 'started' || now >= group.game.endsAt) {
    res.status(409).send({ msg: 'The game is over' });
    return;
  }
  if (now < group.game.startedAt) {
    res.status(409).send({ msg: 'The market has not opened yet' });
    return;
  }

  // Trade at the current price, not the price from a second ago.
  advanceMarket(group.game, now);

  const ticker = normalizeString(req.body.ticker).toUpperCase();
  const quantity = Number(req.body.quantity);
  const action = req.body.action;
  const stock = group.game.prices[ticker];
  const portfolio = group.game.portfolios[req.user.email];

  if (!stock || !portfolio || !Number.isInteger(quantity) || quantity < 1 || (action !== 'buy' && action !== 'sell')) {
    res.status(400).send({ msg: 'Invalid trade' });
    return;
  }

  if (action === 'buy') {
    const cost = roundMoney(quantity * stock.price);
    if (cost > portfolio.cash) {
      res.status(400).send({ msg: 'Not enough cash for that trade' });
      return;
    }
    const holding = portfolio.holdings[ticker] || { shares: 0, averageCost: 0 };
    const shares = holding.shares + quantity;
    portfolio.holdings[ticker] = {
      shares,
      averageCost: (holding.shares * holding.averageCost + cost) / shares,
    };
    portfolio.cash = roundMoney(portfolio.cash - cost);
  } else {
    const holding = portfolio.holdings[ticker];
    if (!holding || quantity > holding.shares) {
      res.status(400).send({ msg: 'You do not own that many shares' });
      return;
    }
    holding.shares -= quantity;
    portfolio.cash = roundMoney(portfolio.cash + quantity * stock.price);
    if (holding.shares === 0) delete portfolio.holdings[ticker];
  }

  await DB.updateGroup(group);
  live.publishGroup(group);
  res.send(snapshot(group, req.user.email));
});

// High scores are public and only show display names, never emails.
apiRouter.get('/scores', async (_req, res) => {
  res.send(await publicScores());
});

// Middleware to verify that the user is authorized to call an endpoint.
async function verifyAuth(req, res, next) {
  const user = await findUser('token', req.cookies[authCookieName]);
  if (user) {
    req.user = user;
    next();
  } else {
    res.status(401).send({ msg: 'Please log in first' });
  }
}

function normalizeString(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function displayName(email) {
  return String(email).split('@')[0];
}

async function createGroupCode() {
  let code;
  do {
    code = Array.from({ length: 6 }, () =>
      String.fromCharCode(Math.floor(Math.random() * 26) + 65)
    ).join('');
  } while (await findGroup(code));
  return code;
}

async function addGroup({ name, host, solo = false }) {
  const group = {
    id: uuid.v4(),
    code: await createGroupCode(),
    name,
    host,
    players: [host],
    status: 'lobby',
    solo,
    createdAt: new Date().toISOString(),
  };
  await DB.addGroup(group);
  liveGroups.set(group.code, group);
  return group;
}

async function findGroup(code) {
  const key = normalizeString(code).toUpperCase();
  if (!key) return null;
  if (liveGroups.has(key)) return liveGroups.get(key);

  const group = await DB.getGroup(key);
  // Another request may have loaded it while we waited.
  if (liveGroups.has(key)) return liveGroups.get(key);
  if (group && group.status !== 'finished') {
    liveGroups.set(key, group);
    ensureGameLoop(group);
  }
  return group;
}

async function startGroupGame(group) {
  group.status = 'started';
  group.startedAt = new Date().toISOString();
  group.game = createGame(group.players);
  await DB.updateGroup(group);
  ensureGameLoop(group);
  live.publishGroup(group);
}

// Each running game has a loop that advances prices, pushes updates to every
// player, and records scores when the round ends.
function ensureGameLoop(group) {
  if (group.status !== 'started' || !group.game || gameLoops.has(group.code)) return;

  let lastSecond = null;
  let busy = false;
  const intervalId = setInterval(async () => {
    if (busy) return;
    busy = true;
    try {
      const now = Date.now();
      const changed = advanceMarket(group.game, now);

      if (now >= group.game.endsAt) {
        clearInterval(intervalId);
        gameLoops.delete(group.code);
        await finishGame(group);
        return;
      }

      const second = Math.ceil((group.game.endsAt - now) / 1000);
      if (changed) await DB.updateGroup(group);
      if (changed || second !== lastSecond) {
        lastSecond = second;
        live.publishGroup(group);
      }
    } catch (error) {
      console.error(`Game loop failed for ${group.code}: ${error.message}`);
    } finally {
      busy = false;
    }
  }, GAME_LOOP_MS);
  gameLoops.set(group.code, intervalId);
}

async function finishGame(group) {
  group.status = 'finished';
  group.finishedAt = new Date().toISOString();
  await DB.updateGroup(group);
  live.publishGroup(group);
  liveGroups.delete(group.code);

  for (const email of group.players) {
    await recordScore(group, email);
  }
  live.publishScores(await publicScores());
}

function publicGroup(group) {
  return {
    id: group.id,
    code: group.code,
    name: group.name,
    host: group.host,
    players: [...group.players],
    status: group.status,
    solo: Boolean(group.solo),
    createdAt: group.createdAt,
    ...(group.startedAt ? { startedAt: group.startedAt } : {}),
    ...(group.game ? { gameEndsAt: group.game.endsAt } : {}),
  };
}

// Everything one player needs to draw the lobby or the game.
function snapshot(group, email) {
  return { you: email, group: publicGroup(group), game: gameView(group, email) };
}

async function recordScore(group, email) {
  const portfolio = group.game.portfolios[email];
  if (!portfolio || await DB.scoreExists(group.id, email)) return;
  await DB.addScore({
    email,
    score: roundMoney(portfolioValue(portfolio, group.game.prices)),
    startingCash: INITIAL_CASH,
    groupId: group.id,
    groupName: group.name,
    solo: Boolean(group.solo),
    players: group.players.length,
    date: new Date().toISOString(),
  });
}

async function publicScores() {
  const scores = await DB.getHighScores();
  return scores.map((entry) => ({
    id: String(entry._id),
    name: displayName(entry.email),
    score: entry.score,
    change: roundMoney(entry.score - (entry.startingCash ?? INITIAL_CASH)),
    solo: Boolean(entry.solo),
    date: entry.date,
  }));
}

async function createUser(email, password) {
  const user = {
    email,
    password: await bcrypt.hash(password, 10),
    token: uuid.v4(),
  };
  await DB.addUser(user);
  return user;
}

async function findUser(field, value) {
  if (!value) return null;
  if (field === 'token') {
    return DB.getUserByToken(value);
  }
  return DB.getUser(value);
}

function setAuthCookie(res, authToken) {
  res.cookie(authCookieName, authToken, {
    maxAge: 1000 * 60 * 60 * 24 * 365,
    secure: true,
    httpOnly: true,
    sameSite: 'strict',
  });
}

// Keep API errors JSON-shaped, as in the Simon service.
app.use((err, _req, res, _next) => {
  console.error(err);
  res.status(500).send({ msg: 'Something went wrong on the server' });
});

app.use((_req, res) => {
  res.sendFile('index.html', { root: 'public' });
});

DB.connect()
  .then(async () => {
    // Resume any games that were running when the server last stopped.
    for (const group of await DB.getGroupsByStatus('started')) {
      liveGroups.set(group.code, group);
      ensureGameLoop(group);
    }
    httpServer.listen(port, () => {
      console.log(`Listening on port ${port}`);
    });
  })
  .catch((error) => {
    console.error(`Unable to connect to database: ${error.message}`);
    process.exit(1);
  });
