import { useMemo, useState } from "react";
import { Area, AreaChart, ReferenceLine, ResponsiveContainer, XAxis, YAxis } from "recharts";
import { formatMoney, formatSigned, toneOf } from "../api";
import "./Chart.css";

const QUANTITIES = [1, 10, 25, "max"];
const UP_COLOR = "#22c55e";
const DOWN_COLOR = "#f05252";

export function Chart({
      ticker,
      name,
      history = [],
      totalTicks = 20,
      shares = 0,
      averageCost = 0,
      cash = 0,
      isActive = true,
      pending = false,
      onTrade,
}) {
      const [quantity, setQuantity] = useState(1);

      const data = useMemo(
            () => (history.length > 0 ? history : [0]).map((value, index) => ({ index, value })),
            [history],
      );

      const price = data[data.length - 1].value;
      const previousPrice = data.length > 1 ? data[data.length - 2].value : price;
      const firstPrice = data[0].value;

      // Change since the start of the round.
      const change = firstPrice ? ((price - firstPrice) / firstPrice) * 100 : 0;
      const up = price >= firstPrice;
      const color = up ? UP_COLOR : DOWN_COLOR;
      const tickDirection = toneOf(price - previousPrice);

      const profit = shares * (price - averageCost);
      const affordable = price > 0 ? Math.floor(cash / price) : 0;
      const buyCount = !isActive ? 0 : quantity === "max" ? affordable : Math.min(quantity, affordable);
      const sellCount = !isActive ? 0 : quantity === "max" ? shares : Math.min(quantity, shares);

      return (
            <article className={`stock-card ${up ? "is-up" : "is-down"}`} aria-label={`${name} (${ticker})`}>
                  <header className="stock-head">
                        <div>
                              <h3 className="stock-ticker">{ticker}</h3>
                              <p className="stock-name">{name}</p>
                        </div>
                        <span className={`change-pill ${up ? "up" : "down"}`}>
                              {up ? "▲" : "▼"} {Math.abs(change).toFixed(2)}%
                        </span>
                  </header>

                  {/* The key re-mounts the price on every tick so it flashes. */}
                  <p key={data.length} className={`stock-price tick-${tickDirection}`}>
                        {formatMoney(price)}
                  </p>

                  <div className="stock-chart" aria-hidden="true">
                        <ResponsiveContainer width="100%" height="100%">
                              <AreaChart data={data} margin={{ top: 4, right: 0, bottom: 4, left: 0 }}>
                                    <defs>
                                          <linearGradient id={`fill-${ticker}`} x1="0" y1="0" x2="0" y2="1">
                                                <stop offset="0%" stopColor={color} stopOpacity={0.35} />
                                                <stop offset="100%" stopColor={color} stopOpacity={0} />
                                          </linearGradient>
                                    </defs>
                                    <XAxis
                                          dataKey="index"
                                          type="number"
                                          domain={[0, Math.max(totalTicks, data.length - 1)]}
                                          hide
                                    />
                                    <YAxis domain={["dataMin", "dataMax"]} hide />
                                    <ReferenceLine y={firstPrice} stroke="#4b5d55" strokeDasharray="3 3" />
                                    <Area
                                          type="monotone"
                                          dataKey="value"
                                          stroke={color}
                                          strokeWidth={2}
                                          fill={`url(#fill-${ticker})`}
                                          isAnimationActive={false}
                                          dot={false}
                                    />
                              </AreaChart>
                        </ResponsiveContainer>
                  </div>

                  <div className="stock-position">
                        {shares > 0 ? (
                              <>
                                    <span>
                                          <strong>{shares}</strong> {shares === 1 ? "share" : "shares"}
                                          <span className="muted"> · avg {formatMoney(averageCost)}</span>
                                    </span>
                                    <span className={`position-profit ${toneOf(profit)}`}>{formatSigned(profit)}</span>
                              </>
                        ) : (
                              <span className="muted">No shares yet</span>
                        )}
                  </div>

                  <div className="qty-picker" role="group" aria-label={`How many ${ticker} shares`}>
                        {QUANTITIES.map((amount) => (
                              <button
                                    key={amount}
                                    type="button"
                                    className="qty"
                                    aria-pressed={quantity === amount}
                                    onClick={() => setQuantity(amount)}
                              >
                                    {amount === "max" ? "Max" : amount}
                              </button>
                        ))}
                  </div>

                  <div className="trade-buttons">
                        <button
                              type="button"
                              className="btn btn-sell"
                              disabled={sellCount < 1 || pending}
                              onClick={() => onTrade?.(ticker, sellCount, "sell")}
                        >
                              <span>Sell{sellCount > 0 ? ` ${sellCount}` : ""}</span>
                              <small>{sellCount > 0 ? formatMoney(sellCount * price) : "—"}</small>
                        </button>
                        <button
                              type="button"
                              className="btn btn-buy"
                              disabled={buyCount < 1 || pending}
                              onClick={() => onTrade?.(ticker, buyCount, "buy")}
                        >
                              <span>Buy{buyCount > 0 ? ` ${buyCount}` : ""}</span>
                              <small>{buyCount > 0 ? formatMoney(buyCount * price) : "—"}</small>
                        </button>
                  </div>
            </article>
      );
}
