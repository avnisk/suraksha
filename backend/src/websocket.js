import jwt from 'jsonwebtoken';
import { WebSocketServer, WebSocket } from 'ws';
import { prisma } from './db.js';
import { config } from './config.js';
import { sha256 } from './utils/crypto.js';

export function attachTrackingWebSocket(server) {
  const wss = new WebSocketServer({ noServer: true });
  const clients = new Map();
  server.on('upgrade', async (request, socket, head) => {
    try {
      const url = new URL(request.url, 'http://localhost');
      if (url.pathname !== '/ws/tracking') return socket.destroy();
      const rawTrackingToken = url.searchParams.get('token');
      if (!rawTrackingToken) return socket.destroy();
      const alert = await prisma.alertSession.findUnique({ where: { tokenHash: sha256(rawTrackingToken) } });
      if (!alert || alert.status !== 'ACTIVE' || alert.expiresAt <= new Date()) return socket.destroy();
      let ownerId = null;
      const auth = request.headers.authorization || '';
      if (auth.startsWith('Bearer ')) {
        try {
          const payload = jwt.verify(auth.slice(7), config.jwtSecret, { issuer: 'suraksha-api', audience: 'suraksha-app' });
          if (payload.sub === alert.userId) ownerId = payload.sub;
        } catch { /* Tracking-only read access remains available. */ }
      }
      wss.handleUpgrade(request, socket, head, (ws) => {
        ws.alertId = alert.id; ws.ownerId = ownerId;
        const set = clients.get(alert.id) || new Set(); set.add(ws); clients.set(alert.id, set);
        ws.send(JSON.stringify({ type: 'tracking.connected', alertId: alert.id, canPublish: Boolean(ownerId) }));
        ws.on('message', async (raw) => {
          if (!ws.ownerId) return ws.send(JSON.stringify({ type: 'error', error: 'Read-only tracking connection' }));
          try {
            const data = JSON.parse(raw.toString());
            const lat = Number(data.lat), lon = Number(data.lon);
            if (!Number.isFinite(lat) || lat < -90 || lat > 90 || !Number.isFinite(lon) || lon < -180 || lon > 180) throw new Error('Invalid coordinates');
            const battery = data.battery == null ? null : Number(data.battery);
            if (battery != null && (!Number.isInteger(battery) || battery < 0 || battery > 100)) throw new Error('Invalid battery');
            const ping = await prisma.locationPing.create({ data: { alertId: alert.id, lat, lon, battery } });
            await prisma.alertSession.update({ where: { id: alert.id }, data: { lastLat: lat, lastLon: lon, lastBattery: battery } });
            broadcast(alert.id, { type: 'location.update', ping });
          } catch (error) { ws.send(JSON.stringify({ type: 'error', error: error.message })); }
        });
        ws.on('close', () => { set.delete(ws); if (!set.size) clients.delete(alert.id); });
      });
    } catch { socket.destroy(); }
  });
  function broadcast(alertId, payload) {
    for (const ws of clients.get(alertId) || []) if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(payload));
  }
  return { wss, broadcast };
}
