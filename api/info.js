// Reports what the Vercel edge can see about the caller.
export const config = { runtime: 'edge' };

const dec = v => { try { return v ? decodeURIComponent(v) : null; } catch { return v; } };

export default function handler(request) {
  const h = request.headers;
  const ip = (h.get('x-real-ip') || h.get('x-forwarded-for') || '').split(',')[0].trim() || null;
  const vid = h.get('x-vercel-id') || '';
  const data = {
    ip,
    country: h.get('x-vercel-ip-country'),
    region: dec(h.get('x-vercel-ip-country-region')),
    city: dec(h.get('x-vercel-ip-city')),
    timezone: dec(h.get('x-vercel-ip-timezone')),
    latitude: h.get('x-vercel-ip-latitude'),
    longitude: h.get('x-vercel-ip-longitude'),
    edge: vid.split('::').pop() ? vid.split('::')[0] : null,
    time: Date.now()
  };
  return new Response(JSON.stringify(data), {
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }
  });
}
