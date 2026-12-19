// Tiny empty response used for latency, jitter and packet-loss probes.
export const config = { runtime: 'edge' };

export default function handler() {
  return new Response(null, {
    status: 204,
    headers: {
      'Cache-Control': 'no-store, no-transform',
      'Access-Control-Allow-Origin': '*',
      'Timing-Allow-Origin': '*'
    }
  });
}
