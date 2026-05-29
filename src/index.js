// import app                         from './app.js';
// import { createServer }            from 'http';
// import { WebSocketServer }         from 'ws';
// import { registerMediaStreamHandler } from './websocket/mediaStreamHandler.js';
// import { connectDB }               from './utils/db.js';
// import logger                      from './utils/logger.js';
// import config                      from './config/index.js';

// // Start background 10-min silence cleanup job
// import './utils/cleanup.js';

// const httpServer = createServer(app);
// const wss        = new WebSocketServer({ server: httpServer, path: '/media-stream' });

// registerMediaStreamHandler(wss);

// console.log("🔥 APP STARTING...");

// // Connect to MongoDB (graceful no-op if URI not provided)
// await connectDB(config.db.uri);

// console.log("✅ Mongo connected");

// httpServer.listen(config.port, () => {
//   logger.info(`🚀  Server running on port ${config.port}`);
//   logger.info(`📞  Twilio webhook : POST /calls/incoming`);
//   logger.info(`🔌  WebSocket      : ws://localhost:${config.port}/media-stream`);
//   logger.info(`🤖  Pipeline       : Whisper STT → LangGraph Agents (Rahul/Priya/Ansh) → OpenAI TTS`);
// });

// process.on('unhandledRejection', (err) => {
//   logger.error('Unhandled rejection', { error: err.message });
//   process.exit(1);
// });


import app from './app.js';
import { createServer } from 'http';
import { WebSocketServer } from 'ws';
import { registerMediaStreamHandler } from './websocket/mediaStreamHandler.js';
import { connectDB } from './utils/db.js';
import logger from './utils/logger.js';
import config from './config/index.js';

console.time('startup');

const httpServer = createServer(app);
const wss = new WebSocketServer({
  server: httpServer,
  path: '/media-stream',
});

registerMediaStreamHandler(wss);

console.log('🔥 APP STARTING...');

// 🔥 start server immediately (no blocking)
httpServer.listen(config.port, () => {
  logger.info(`🚀  Server running on port ${config.port}`);
  logger.info(`📞  Twilio webhook : POST /calls/incoming`);
  logger.info(`🔌  WebSocket      : ws://localhost:${config.port}/media-stream`);
  logger.info(`🤖  Pipeline       : Realtime STT → LangGraph → Realtime TTS`);

  console.timeEnd('startup');
});

// 🔥 DB connects in background
connectDB(config.db.uri);

// 🔥 delay cleanup (avoid blocking boot)
setTimeout(() => {
  import('./utils/cleanup.js')
    .then(() => logger.info('[Cleanup] started (delayed)'))
    .catch((err) =>
      logger.error('[Cleanup] failed to start', { error: err.message })
    );
}, 5000);

// 🔥 global error handler
process.on('unhandledRejection', (err) => {
  logger.error('Unhandled rejection', { error: err.message });
});