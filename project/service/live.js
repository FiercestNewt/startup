// WebSocket hub. Clients connect to /ws and subscribe to either a group (lobby
// and game updates) or the high scores. The server pushes every change, so
// the browser never has to poll.
//
// Client -> server messages:
//   { type: 'subscribe-group', code }   watch a group you are a member of
//   { type: 'unsubscribe-group' }
//   { type: 'subscribe-scores' }        watch the high score table
//
// Server -> client messages:
//   { type: 'state', group, game }      the group (and game, if started) as you see it
//   { type: 'closed', code, msg }       the group was deleted or you left it
//   { type: 'scores', scores }          the latest high scores
//   { type: 'error', msg }

const { WebSocketServer, WebSocket } = require('ws');

const HEARTBEAT_MS = 10000;

function readCookie(header, name) {
  if (!header) return null;
  for (const part of header.split(';')) {
    const [key, ...rest] = part.trim().split('=');
    if (key === name) return decodeURIComponent(rest.join('='));
  }
  return null;
}

function send(socket, message) {
  if (socket.readyState === WebSocket.OPEN) {
    socket.send(JSON.stringify(message));
  }
}

// options:
//   authenticate(token) -> user or null
//   openGroup(user, code) -> group (throws an Error with a user-facing message)
//   snapshot(group, email) -> { group, game } as that player sees it
//   getScores() -> public high scores
function createLiveServer(httpServer, { authenticate, openGroup, snapshot, getScores }) {
  const socketServer = new WebSocketServer({ server: httpServer, path: '/ws' });
  const groupSockets = new Map();
  const scoreSockets = new Set();

  function leaveGroup(socket) {
    if (!socket.groupCode) return;
    const sockets = groupSockets.get(socket.groupCode);
    sockets?.delete(socket);
    if (sockets?.size === 0) groupSockets.delete(socket.groupCode);
    socket.groupCode = null;
  }

  function sendState(socket, group) {
    send(socket, { type: 'state', ...snapshot(group, socket.user.email) });
  }

  async function handleMessage(socket, raw) {
    let message;
    try {
      message = JSON.parse(raw);
    } catch {
      send(socket, { type: 'error', msg: 'Invalid message' });
      return;
    }

    if (message.type === 'subscribe-scores') {
      scoreSockets.add(socket);
      send(socket, { type: 'scores', scores: await getScores() });
      return;
    }

    const user = await socket.userReady;
    if (!user) {
      send(socket, { type: 'error', msg: 'Log in to join a game' });
      return;
    }

    if (message.type === 'subscribe-group') {
      leaveGroup(socket);
      try {
        const group = await openGroup(user, message.code);
        socket.groupCode = group.code;
        if (!groupSockets.has(group.code)) groupSockets.set(group.code, new Set());
        groupSockets.get(group.code).add(socket);
        sendState(socket, group);
      } catch (error) {
        send(socket, { type: 'closed', code: message.code, msg: error.message });
      }
    } else if (message.type === 'unsubscribe-group') {
      leaveGroup(socket);
    }
  }

  socketServer.on('connection', (socket, request) => {
    socket.isAlive = true;
    socket.groupCode = null;
    socket.user = null;
    // Authentication is async, so messages wait on this promise.
    socket.userReady = Promise.resolve(authenticate(readCookie(request.headers.cookie, 'token')))
      .then((user) => {
        socket.user = user;
        return user;
      })
      .catch(() => null);

    socket.on('message', (raw) => {
      handleMessage(socket, raw).catch((error) => {
        console.error(`WebSocket message failed: ${error.message}`);
        send(socket, { type: 'error', msg: 'Something went wrong' });
      });
    });
    socket.on('pong', () => {
      socket.isAlive = true;
    });
    socket.on('close', () => {
      leaveGroup(socket);
      scoreSockets.delete(socket);
    });
  });

  // Drop connections that stop answering pings.
  const heartbeat = setInterval(() => {
    for (const socket of socketServer.clients) {
      if (!socket.isAlive) {
        socket.terminate();
        continue;
      }
      socket.isAlive = false;
      socket.ping();
    }
  }, HEARTBEAT_MS);
  socketServer.on('close', () => clearInterval(heartbeat));

  return {
    // Send each member their own view of the group.
    publishGroup(group) {
      for (const socket of groupSockets.get(group.code) ?? []) {
        if (group.players.includes(socket.user?.email)) {
          sendState(socket, group);
        } else {
          send(socket, { type: 'closed', code: group.code, msg: 'You left this group' });
          leaveGroup(socket);
        }
      }
    },
    closeGroup(code, msg) {
      for (const socket of [...(groupSockets.get(code) ?? [])]) {
        send(socket, { type: 'closed', code, msg });
        leaveGroup(socket);
      }
    },
    publishScores(scores) {
      for (const socket of scoreSockets) {
        send(socket, { type: 'scores', scores });
      }
    },
  };
}

module.exports = { createLiveServer };
