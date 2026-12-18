// JRZEES keep-alive ping.
// The Render free instance sleeps after ~15 min of idle and a cold start can
// take 5-30 seconds — that is the "slow first load". This cron hits a cheap
// endpoint every 10 minutes so the service stays warm.

const TARGET = 'https://jerzees-7awn.onrender.com/api/ziina-config';

export default {
  async scheduled(event, env, ctx) {
    ctx.waitUntil(
      fetch(TARGET, { method: 'GET', headers: { 'User-Agent': 'jrzees-keepalive' } })
        .then((res) => res.arrayBuffer())
        .catch(() => {})
    );
  },

  fetch() {
    return new Response('jrzees keepalive ok', {
      status: 200,
      headers: { 'Content-Type': 'text/plain' },
    });
  },
};
