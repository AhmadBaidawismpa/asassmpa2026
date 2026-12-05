import 'dotenv/config';
import express from 'express';
import http from 'node:http';
import path from 'node:path';
import { WebSocketServer, WebSocket } from 'ws';
import { createApiApp } from './src/server/app.ts';
import { verifyAdminToken } from './src/server/auth.ts';
import { getAllMonitoring, upsertMonitoringSession } from './src/server/db.ts';

const PORT = Number(process.env.PORT) || 3000;

const adminSockets = new Set<WebSocket>();
const studentSockets = new Map<string, WebSocket>();

function broadcastMonitoringToAdmins(): void {
  if (adminSockets.size === 0) return;
  const payload = JSON.stringify({
    type: 'monitoring:sync',
    sessions: getAllMonitoring(),
  });
  for (const ws of adminSockets) {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(payload);
    }
  }
}

function sendCommandToStudent(sessionId: string, command: 'RESET' | 'SELESAI_PAKSA'): void {
  const ws = studentSockets.get(sessionId);
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify({ type: 'exam:command', command }));
  }
}

const app = createApiApp({
  onMonitoringBroadcast: broadcastMonitoringToAdmins,
  onStudentCommand: sendCommandToStudent,
});

const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws' });

wss.on('connection', (ws) => {
  let boundSessionId = '';
  let isAdminSocket = false;

  ws.on('message', (raw) => {
    try {
      const msg = JSON.parse(String(raw)) as {
        type?: string;
        token?: string;
        sessionId?: string;
        nama?: string;
        kelas?: string;
        mapel?: string;
        terjawab?: number;
        totalSoal?: number;
        pelanggaran?: number;
      };

      if (msg.type === 'admin:subscribe') {
        const verified = verifyAdminToken(String(msg.token || ''));
        if (verified) {
          isAdminSocket = true;
          adminSockets.add(ws);
          ws.send(JSON.stringify({ type: 'monitoring:sync', sessions: getAllMonitoring() }));
        }
        return;
      }

      if (msg.type === 'student:join' && msg.sessionId) {
        boundSessionId = msg.sessionId;
        studentSockets.set(boundSessionId, ws);
        upsertMonitoringSession({
          sessionId: boundSessionId,
          nama: String(msg.nama || ''),
          kelas: String(msg.kelas || ''),
          mapel: String(msg.mapel || ''),
          status: 'SEDANG UJIAN',
          terjawab: Number(msg.terjawab) || 0,
          totalSoal: Number(msg.totalSoal) || 0,
          pelanggaran: Number(msg.pelanggaran) || 0,
        });
        broadcastMonitoringToAdmins();
        return;
      }

      if (msg.type === 'student:heartbeat' && msg.sessionId) {
        boundSessionId = msg.sessionId;
        studentSockets.set(boundSessionId, ws);
        const session = upsertMonitoringSession({
          sessionId: boundSessionId,
          nama: String(msg.nama || ''),
          kelas: String(msg.kelas || ''),
          mapel: String(msg.mapel || ''),
          terjawab: Number(msg.terjawab) || 0,
          totalSoal: Number(msg.totalSoal) || 0,
          pelanggaran: Number(msg.pelanggaran) || 0,
        });
        if (session.command === 'RESET' || session.command === 'SELESAI_PAKSA') {
          ws.send(JSON.stringify({ type: 'exam:command', command: session.command }));
        }
        broadcastMonitoringToAdmins();
      }
    } catch {
      // Ignore malformed frames
    }
  });

  ws.on('close', () => {
    if (isAdminSocket) adminSockets.delete(ws);
    if (boundSessionId && studentSockets.get(boundSessionId) === ws) {
      studentSockets.delete(boundSessionId);
    }
  });
});

async function bootstrap() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir, { maxAge: '7d' }));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Portal Ujian SMP AL FALAH running at http://0.0.0.0:${PORT}`);
  });
}

bootstrap().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
