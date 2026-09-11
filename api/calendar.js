/**
 * ApexEdge - Live Economic Calendar Proxy
 * Uses free public high-impact calendar data (no key required).
 * BusinessQuant key was invalid on tested endpoints; this provides working live data.
 */

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    // High importance events for major currencies
    const url = 'https://biquote.io/api/calendar?importance=high&countries=US,EU,GB,JP,AU,CA,NZ,CH';
    const response = await fetch(url, {
      headers: { 'Accept': 'application/json', 'User-Agent': 'ApexEdge/2.0' }
    });

    if (!response.ok) {
      throw new Error(`Upstream status ${response.status}`);
    }

    const data = await response.json();
    const events = Array.isArray(data) ? data : (data.events || []);

    // Normalize and limit to next ~14 days of useful events
    const now = Date.now();
    const normalized = events
      .map(e => {
        const time = e.time || e.datetime || e.date;
        const ts = time ? new Date(time).getTime() : 0;
        return {
          id: e.eventId || e.id || null,
          time: time,
          timestamp: ts,
          country: e.countryCode || e.country || '',
          currency: e.currency || '',
          name: e.name || e.event || 'Event',
          importance: (e.importance || 'high').toUpperCase(),
          actual: e.actual ?? null,
          forecast: e.forecast ?? null,
          previous: e.previous ?? null,
          unit: e.unit || '',
          source: e.source || 'live'
        };
      })
      .filter(e => e.timestamp > now - 6 * 3600 * 1000) // from 6h ago onwards
      .sort((a, b) => a.timestamp - b.timestamp)
      .slice(0, 40);

    res.setHeader('Cache-Control', 's-maxage=120, stale-while-revalidate=300');
    return res.status(200).json({
      count: normalized.length,
      events: normalized,
      updatedAt: new Date().toISOString()
    });
  } catch (err) {
    console.error('Calendar proxy error:', err);
    return res.status(500).json({ error: 'Failed to load calendar', events: [] });
  }
}
