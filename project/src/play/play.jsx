import React, { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Chart } from "./Chart";
import { Leaderboard } from "./Leaderboard";
import { activeGroup, displayName, formatMoney, formatSigned, requestApi, toneOf } from "../api";
import { useLiveSocket, useToast } from "../hooks";
import { EmptyState, Spinner, Toast } from "../ui";

function RoundClock({ remaining, total, waiting }) {
      const fraction = total > 0 ? Math.min(1, remaining / total) : 0;
      const urgent = !waiting && remaining <= 5;
      return (
            <div className={`round-clock ${urgent ? "urgent" : ""}`} role="timer" aria-label={`${remaining} seconds left`}>
                  <span className="clock-label">{waiting ? "Starting soon" : "Time left"}</span>
                  <strong>0:{String(remaining).padStart(2, "0")}</strong>
                  <span className="clock-bar" aria-hidden="true">
                        <span style={{ transform: `scaleX(${fraction})` }} />
                  </span>
            </div>
      );
}

function Market({ state, pendingTicker, onTrade, connection }) {
      const { game, group, you } = state;
      const portfolio = game.portfolio ?? { cash: 0, holdings: {} };
      const waiting = game.startsIn > 0;
      const isActive = game.status === "started" && !waiting;

      const prices = useMemo(
            () => Object.fromEntries(game.stocks.map((stock) => [stock.ticker, stock.price])),
            [game.stocks],
      );
      const invested = Object.entries(portfolio.holdings).reduce(
            (total, [ticker, holding]) => total + holding.shares * (prices[ticker] ?? 0),
            0,
      );
      const total = portfolio.cash + invested;
      const profit = total - game.initialCash;

      return (
            <div className="play-shell">
                  <section className="card game-bar">
                        <div className="game-title">
                              <p className="eyebrow">{group.solo ? "Solo game" : `Group · ${group.code}`}</p>
                              <h1>{group.solo ? `${displayName(you)}'s run` : group.name}</h1>
                        </div>
                        <dl className="stats">
                              <div><dt>Cash</dt><dd>{formatMoney(portfolio.cash)}</dd></div>
                              <div><dt>In stocks</dt><dd>{formatMoney(invested)}</dd></div>
                              <div><dt>Total</dt><dd>{formatMoney(total)}</dd></div>
                              <div><dt>Profit</dt><dd className={toneOf(profit)}>{formatSigned(profit)}</dd></div>
                        </dl>
                        <RoundClock remaining={game.remainingSeconds} total={game.roundSeconds} waiting={waiting} />
                  </section>

                  <div className={`play-layout ${group.solo ? "solo" : ""}`}>
                        <section className="stock-grid" aria-label="Stocks">
                              {game.stocks.map((stock) => {
                                    const holding = portfolio.holdings[stock.ticker] ?? { shares: 0, averageCost: 0 };
                                    return (
                                          <Chart
                                                key={stock.ticker}
                                                ticker={stock.ticker}
                                                name={stock.name}
                                                history={stock.history}
                                                totalTicks={game.roundSeconds}
                                                cash={portfolio.cash}
                                                shares={holding.shares}
                                                averageCost={holding.averageCost}
                                                isActive={isActive}
                                                pending={pendingTicker === stock.ticker}
                                                onTrade={onTrade}
                                          />
                                    );
                              })}
                        </section>
                        {!group.solo && <Leaderboard entries={game.leaderboard} you={you} />}
                  </div>

                  {waiting && (
                        <div className="countdown-overlay" role="status">
                              <p>Market opens in</p>
                              <strong key={game.startsIn}>{game.startsIn}</strong>
                              <p className="muted">Each second is a trading day. Prices are live for everyone.</p>
                        </div>
                  )}

                  {connection !== "open" && (
                        <div className="connection-banner" role="status">Reconnecting to the market…</div>
                  )}
            </div>
      );
}

function Results({ state, busy, onPlayAgain, onExit }) {
      const { game, group, you } = state;
      const rank = game.leaderboard.findIndex((player) => player.email === you) + 1;
      const me = game.leaderboard[rank - 1] ?? { score: game.initialCash, change: 0 };
      const percent = (me.change / game.initialCash) * 100;
      const players = game.leaderboard.length;

      let title;
      if (group.solo) title = me.change >= 0 ? "Nice trading!" : "Rough market!";
      else if (rank === 1) title = "You won!";
      else title = `You finished #${rank} of ${players}`;

      return (
            <div className="results">
                  <section className="card results-card">
                        <div className="results-trophy" aria-hidden="true">
                              {group.solo || rank !== 1 ? "📊" : <img src="/trophy.png" alt="" width="88" height="88" />}
                        </div>
                        <p className="eyebrow">Round over</p>
                        <h1>{title}</h1>
                        <p className="final-value">{formatMoney(me.score)}</p>
                        <p className={`final-change ${toneOf(me.change)}`}>
                              {formatSigned(me.change)} ({percent >= 0 ? "+" : ""}{percent.toFixed(1)}%) from {formatMoney(game.initialCash)}
                        </p>
                        <div className="button-row">
                              {group.solo ? (
                                    <>
                                          <button type="button" className="btn btn-primary" onClick={onPlayAgain} disabled={busy}>
                                                Play again
                                          </button>
                                          <button type="button" className="btn btn-ghost" onClick={onExit}>Back to lobby</button>
                                    </>
                              ) : (
                                    <button type="button" className="btn btn-primary" onClick={onExit}>Back to lobby</button>
                              )}
                              <Link className="btn btn-ghost" to="/scores">High scores</Link>
                        </div>
                  </section>
                  {!group.solo && <Leaderboard entries={game.leaderboard} you={you} title="Final standings" />}
            </div>
      );
}

export function Play({ user, authChecked }) {
      const navigate = useNavigate();
      const [code, setCode] = useState(() => activeGroup.get());
      const [state, setState] = useState(null);
      const [closedMessage, setClosedMessage] = useState("");
      const [pendingTicker, setPendingTicker] = useState(null);
      const [busy, setBusy] = useState(false);
      const [toast, showToast] = useToast();

      // The server pushes the game every second over the WebSocket.
      const connection = useLiveSocket(user && code ? { type: "subscribe-group", code } : null, (message) => {
            if (message.type === "state" && message.group.code === code) {
                  setState(message);
            } else if (message.type === "closed") {
                  activeGroup.clear();
                  setCode(null);
                  setState(null);
                  setClosedMessage(message.msg);
            } else if (message.type === "error") {
                  showToast(message.msg, "error");
            }
      });

      async function trade(ticker, quantity, action) {
            setPendingTicker(ticker);
            try {
                  const nextState = await requestApi(`/games/${code}/trade`, {
                        method: "POST",
                        body: JSON.stringify({ ticker, quantity, action }),
                  });
                  setState(nextState);
                  const price = nextState.game.stocks.find((stock) => stock.ticker === ticker)?.price;
                  showToast(
                        `${action === "buy" ? "Bought" : "Sold"} ${quantity} ${ticker} at ${formatMoney(price)}`,
                        action,
                  );
            } catch (requestError) {
                  showToast(requestError.message, "error");
            } finally {
                  setPendingTicker(null);
            }
      }

      function exitToLobby() {
            activeGroup.clear();
            navigate("/");
      }

      async function playAgain() {
            setBusy(true);
            try {
                  const soloGroup = await requestApi("/games/solo", { method: "POST", body: "{}" });
                  activeGroup.set(soloGroup.code);
                  setState(null);
                  setCode(soloGroup.code);
            } catch (requestError) {
                  showToast(requestError.message, "error");
            } finally {
                  setBusy(false);
            }
      }

      let content;
      if (!authChecked) {
            content = <Spinner />;
      } else if (!user) {
            content = (
                  <EmptyState icon="🔒" title="Log in to play" actions={<Link className="btn btn-primary" to="/">Log in</Link>}>
                        You need an account to trade and save your scores.
                  </EmptyState>
            );
      } else if (!code) {
            content = (
                  <EmptyState
                        icon="📈"
                        title={closedMessage || "You're not in a game"}
                        actions={<Link className="btn btn-primary" to="/">Go to the lobby</Link>}
                  >
                        Start a solo round or join a group from the lobby.
                  </EmptyState>
            );
      } else if (!state) {
            content = <Spinner label="Connecting to the market…" />;
      } else if (!state.game) {
            content = (
                  <EmptyState
                        icon="⏳"
                        title="Waiting for the host"
                        actions={<Link className="btn btn-ghost" to="/">Back to the lobby</Link>}
                  >
                        {state.group.name} hasn't started yet. This page will switch to the market as soon as it does.
                  </EmptyState>
            );
      } else if (state.game.status === "finished") {
            content = <Results state={state} busy={busy} onPlayAgain={playAgain} onExit={exitToLobby} />;
      } else {
            content = <Market state={state} pendingTicker={pendingTicker} onTrade={trade} connection={connection} />;
      }

      const centered = !state?.game || state.game.status === "finished";
      return (
            <main className={`page play-main ${centered ? "page-center" : ""}`}>
                  {content}
                  <Toast toast={toast} />
            </main>
      );
}
