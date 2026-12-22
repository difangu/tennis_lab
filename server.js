import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runMultiAgentCoachingCouncil } from './server/multiAgent/orchestrator.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const port = Number(process.env.PORT) || 8080;
const host = process.env.K_SERVICE ? '0.0.0.0' : '127.0.0.1';

app.disable('x-powered-by');
app.use(express.json({ limit: '6mb' }));

// Serve MediaPipe Tasks Vision WASM binaries directly from the same origin
const wasmDir = path.join(__dirname, 'node_modules', '@mediapipe', 'tasks-vision', 'wasm');
app.use(
  '/mediapipe/wasm',
  express.static(wasmDir, {
    maxAge: '7d',
    setHeaders(res, filePath) {
      if (filePath.endsWith('.wasm')) {
        res.setHeader('Content-Type', 'application/wasm');
      }
    },
  })
);

// Serve bundled pose model asset from dist/models (built by Vite) with public/models fallback
const distModelsDir = path.join(__dirname, 'dist', 'models');
const publicModelsDir = path.join(__dirname, 'public', 'models');
app.use('/models', express.static(distModelsDir, { maxAge: '7d' }));
app.use('/models', express.static(publicModelsDir, { maxAge: '7d' }));

// Health check endpoint
app.get('/api/health', (_req, res) => {
  res.json({
    status: 'ok',
    service: 'strokelab',
    multiAgentCouncil: [
      'Carlos Alcaraz',
      'Roger Federer',
      'Rafael Nadal',
      'Juan Carlos Ferrero',
      'Patrick Mouratoglou',
    ],
  });
});

// Multi-agent backend coaching debate & biomechanical dot/line refinement endpoint
app.post('/api/multi-agent/analyze', (req, res) => {
  const { frames, strokeType, handedness, clipName, manualAnnotationsCount } = req.body ?? {};
  if (!Array.isArray(frames) || frames.length === 0) {
    res.status(400).json({ ok: false, error: 'A non-empty frames array is required.' });
    return;
  }

  // Cap incoming frames to keep latency tight and prevent oversized payloads
  const boundedFrames = frames.slice(0, 150);
  try {
    const result = runMultiAgentCoachingCouncil({
      frames: boundedFrames,
      strokeType: typeof strokeType === 'string' ? strokeType : 'forehand',
      handedness: typeof handedness === 'string' ? handedness : 'right',
      clipName: typeof clipName === 'string' ? clipName.slice(0, 140) : 'Tennis Clip',
      manualAnnotationsCount: Number(manualAnnotationsCount) || 0,
    });
    if (!result.ok) {
      res.status(422).json(result);
      return;
    }
    res.json(result);
  } catch (err) {
    console.error('Multi-agent analysis error:', err);
    res.status(500).json({ ok: false, error: 'Multi-agent backend analysis failed.' });
  }
});

// Serve hashed Vite assets with immutable long-term cache; never cache index.html
const distDir = path.join(__dirname, 'dist');
app.use(
  '/assets',
  express.static(path.join(distDir, 'assets'), {
    maxAge: '30d',
    immutable: true,
  })
);
app.use(
  express.static(distDir, {
    index: false,
    maxAge: '1h',
  })
);

app.get('*', (_req, res) => {
  res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  res.sendFile(path.join(distDir, 'index.html'));
});

app.listen(port, host, () => {
  console.log(`StrokeLab listening at http://localhost:${port}`);
});
