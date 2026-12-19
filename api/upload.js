// Reads and discards the request body so the browser can measure upload throughput.
export const config = { runtime: 'edge' };

export default async function handler(request) {
  let bytes = 0;
  if (request.body) {
    const reader = request.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
    }
  }
  return new Response(JSON.stringify({ bytes }), {
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }
  });
}
