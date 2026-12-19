// Streams incompressible random bytes so the browser can measure download throughput.
export const config = { runtime: 'edge' };

const MAX_BYTES = 100 * 1024 * 1024;
const CHUNK = 256 * 1024;

export default function handler(request) {
  const url = new URL(request.url);
  const total = Math.max(1, Math.min(parseInt(url.searchParams.get('bytes') || '10000000', 10) || 10000000, MAX_BYTES));

  const block = new Uint8Array(CHUNK);
  for (let i = 0; i < CHUNK; i += 65536) crypto.getRandomValues(block.subarray(i, i + 65536));

  let sent = 0;
  const body = new ReadableStream({
    pull(controller) {
      if (sent >= total) return controller.close();
      const n = Math.min(CHUNK, total - sent);
      controller.enqueue(block.slice(0, n));
      sent += n;
    }
  });

  return new Response(body, {
    headers: {
      'Content-Type': 'application/octet-stream',
      'Cache-Control': 'no-store, no-transform',
      'Access-Control-Allow-Origin': '*'
    }
  });
}
