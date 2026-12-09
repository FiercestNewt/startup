import React from 'react';

export function About() {
  return (
    <main className="page">
      <header className="page-header">
        <h1>About</h1>
        <p className="muted">How Grow ur Stonks works.</p>
      </header>

      <div className="about-grid">
        <section className="card about-card">
          <h2>The game</h2>
          <p>
            Grow ur Stonks starts you with a small amount of virtual money so you can compete against other
            players to build the largest portfolio possible. The stock market is simulated at an accelerated
            rate, with each tick representing a new day of market activity.
          </p>
          <p>
            Players can compete in shared games with live leaderboards. The goal is simple:{' '}
            <strong>make the most money before the game ends.</strong>
          </p>

          <h2>How to play</h2>
          <ol className="steps">
            <li>Start a solo round, or create a group and share the six-letter code with friends.</li>
            <li>Everyone starts with <strong>$1,000</strong>. After a three-second countdown, the market opens.</li>
            <li>Prices move every second. Some stocks are steady, some are wild, and surprise news can hit any of them.</li>
            <li>After 20 seconds the round ends. Your score is your cash plus the value of the shares you still hold.</li>
          </ol>

          <blockquote className="quote">
            <p>Words are cheap. Show me the code.</p>
            <cite>Linus Torvalds</cite>
          </blockquote>
        </section>

        <figure className="card about-figure">
          <img src="/figma.png" alt="Early Figma design of the Grow ur Stonks dashboard" />
          <figcaption className="muted">The original design sketch</figcaption>
        </figure>
      </div>
    </main>
  );
}
