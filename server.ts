import 'dotenv/config';
import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

const CATEGORIES = [
  'Roads & Potholes',
  'Water & Drainage',
  'Street Lighting',
  'Waste & Sanitation',
  'Traffic & Signals',
  'Public Parks',
  'Noise & Safety',
  'Electricity',
] as const;

const SEVERITIES = ['Low', 'Medium', 'High', 'Critical'] as const;

const CATEGORY_TO_DEPT: Record<string, string> = {
  'Roads & Potholes': 'Public Works & Roads',
  'Water & Drainage': 'Water Resources & Stormwater',
  'Street Lighting': 'Urban Lighting & Grid',
  'Waste & Sanitation': 'Solid Waste & Sanitation',
  'Traffic & Signals': 'Traffic Engineering',
  'Public Parks': 'Parks & Recreation',
  'Noise & Safety': 'Municipal Safety & Compliance',
  'Electricity': 'Urban Lighting & Grid',
};

const SEVERITY_TO_SLA: Record<string, number> = {
  Critical: 12,
  High: 24,
  Medium: 72,
  Low: 168,
};

function getAiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  const clients = new Set<WebSocket>();
  wss.on('connection', (socket) => {
    clients.add(socket);
    socket.send(
      JSON.stringify({
        type: 'connection:ready',
        connectedClients: clients.size,
        timestamp: new Date().toISOString(),
      }),
    );

    socket.on('message', (raw) => {
      try {
        const payload = JSON.parse(String(raw));
        if (payload && typeof payload === 'object' && payload.type === 'grievance:event') {
          const message = JSON.stringify({
            type: 'notification:push',
            event: payload.event ?? {},
            timestamp: new Date().toISOString(),
          });
          for (const client of clients) {
            if (client.readyState === WebSocket.OPEN && client !== socket) {
              client.send(message);
            }
          }
        }
      } catch {
        // Ignore malformed websocket payloads
      }
    });

    socket.on('close', () => {
      clients.delete(socket);
    });
  });

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      connectedClients: clients.size,
      aiConfigured: Boolean(getAiClient()),
    });
  });

  // Server-side broadcast endpoint for real-time push notifications across tabs/users
  app.post('/api/notifications/broadcast', (req, res) => {
    const { id, title, message, trackingId, grievanceId, severity } = req.body ?? {};
    if (typeof title !== 'string' || typeof message !== 'string' || !title.trim() || !message.trim()) {
      res.status(400).json({ error: 'title and message are required.' });
      return;
    }
    const safePayload = {
      type: 'notification:push',
      event: {
        id:
          typeof id === 'string' && id.trim()
            ? id.trim().slice(0, 64)
            : `ws-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        title: title.trim().slice(0, 120),
        message: message.trim().slice(0, 400),
        trackingId: typeof trackingId === 'string' ? trackingId.slice(0, 32) : '',
        grievanceId: typeof grievanceId === 'string' ? grievanceId.slice(0, 128) : '',
        severity: ['info', 'success', 'warning', 'critical'].includes(severity) ? severity : 'info',
        createdAt: new Date().toISOString(),
      },
    };
    const serialized = JSON.stringify(safePayload);
    for (const client of clients) {
      if (client.readyState === WebSocket.OPEN) {
        client.send(serialized);
      }
    }
    res.json({ delivered: clients.size, event: safePayload.event });
  });

  // Gemini AI Triage Endpoint (categorization, severity, suspicious/spam detection, duplicate check)
  app.post('/api/analyze-grievance', async (req, res) => {
    const { title, description, existingReports } = req.body ?? {};
    if (typeof title !== 'string' || title.trim().length < 4) {
      res.status(400).json({ error: 'Please provide a title with at least 4 characters.' });
      return;
    }
    if (typeof description !== 'string' || description.trim().length < 10) {
      res.status(400).json({ error: 'Please provide a description with at least 10 characters.' });
      return;
    }

    const ai = getAiClient();
    if (!ai) {
      res.status(503).json({
        error: 'Gemini AI triage is not configured in this environment. Please set GEMINI_API_KEY in Settings > Secrets.',
      });
      return;
    }

    const recentContext = Array.isArray(existingReports)
      ? existingReports
          .slice(0, 12)
          .map(
            (r: { trackingId?: string; title?: string; category?: string }) =>
              `- ${String(r.trackingId ?? '').slice(0, 24)}: ${String(r.title ?? '').slice(0, 100)} (${String(r.category ?? '').slice(0, 40)})`,
          )
          .join('\n')
      : 'None provided.';

    try {
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        store: false,
        system_instruction:
          'You are a municipal 311 triage analyst. Classify citizen grievance reports accurately into one of the allowed categories and severity levels. Flag suspicious, spam, promotional, abusive, or obvious test reports clearly. Check if the report appears to duplicate an existing recent report. Keep summary concise (1 sentence, plain language).',
        input: [
          `Title: ${title.trim().slice(0, 140)}`,
          `Description: ${description.trim().slice(0, 2000)}`,
          `Recent active reports:\n${recentContext}`,
        ].join('\n\n'),
        generation_config: {
          thinking_level: 'low',
        },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              category: { type: 'string', enum: [...CATEGORIES] },
              severity: { type: 'string', enum: [...SEVERITIES] },
              summary: { type: 'string' },
              flaggedSuspicious: { type: 'boolean' },
              suspiciousReason: { type: 'string' },
              duplicateOfTrackingId: { type: ['string', 'null'] },
            },
            required: [
              'category',
              'severity',
              'summary',
              'flaggedSuspicious',
              'suspiciousReason',
              'duplicateOfTrackingId',
            ],
          },
        },
      });

      const rawText = interaction.output_text?.trim();
      if (!rawText) {
        res.status(502).json({ error: 'Gemini returned an empty triage response.' });
        return;
      }

      const parsed = JSON.parse(rawText);
      const category = CATEGORIES.includes(parsed.category) ? parsed.category : 'Roads & Potholes';
      const severity = SEVERITIES.includes(parsed.severity) ? parsed.severity : 'Medium';

      res.json({
        category,
        severity,
        department: CATEGORY_TO_DEPT[category] ?? 'Public Works & Roads',
        slaHours: SEVERITY_TO_SLA[severity] ?? 72,
        summary: String(parsed.summary ?? '').slice(0, 500),
        flaggedSuspicious: Boolean(parsed.flaggedSuspicious),
        suspiciousReason: String(parsed.suspiciousReason ?? '').slice(0, 400),
        duplicateOfTrackingId:
          typeof parsed.duplicateOfTrackingId === 'string' && parsed.duplicateOfTrackingId.trim()
            ? parsed.duplicateOfTrackingId.trim().slice(0, 32)
            : null,
      });
    } catch (error) {
      console.error('Gemini analyze-grievance error:', error);
      res.status(502).json({
        error:
          error instanceof Error
            ? `AI triage service error: ${error.message}`
            : 'Unable to analyze report right now. Please try again.',
      });
    }
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`CivicPulse server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
