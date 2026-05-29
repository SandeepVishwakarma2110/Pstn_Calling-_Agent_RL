// /**
//  * mediaStreamHandler.js
//  * Binds incoming WebSocket connections (one per Twilio call) to CallSession instances.
//  */
// import { CallSession } from '../services/callSession.js';
// import logger          from '../utils/logger.js';

// export function registerMediaStreamHandler(wss) {
//   wss.on('connection', (ws, req) => {
//     logger.info('[WS] Connection opened', { remoteAddress: req.socket.remoteAddress });

//     const session = new CallSession(ws);

//     ws.on('message', (raw) => {
//       let msg;
//       try {
//         msg = JSON.parse(raw.toString());
//       } catch {
//         logger.warn('[WS] Non-JSON message — ignoring');
//         return;
//       }
//       session.handleTwilioMessage(msg);
//     });

//     ws.on('close', (code, reason) => {
//       logger.info('[WS] Connection closed', { code, reason: reason.toString() });
//       session.destroy();
//     });

//     ws.on('error', (err) => {
//       logger.error('[WS] Socket error', { error: err.message });
//       session.destroy();
//     });
//   });

//   logger.info('[WS] Media stream handler registered on /media-stream');
// }
//  **************************************************************************************************************************
// mediaStreamHandler.js
// realtime 
import { CallSession } from '../services/callSession.js';
import logger from '../utils/logger.js';

export function registerMediaStreamHandler(wss) {
  wss.on('connection', (ws, req) => {
    logger.info('[WS] Connected', {
      ip: req.socket.remoteAddress,
    });

    const session = new CallSession(ws);

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString());
        session.handleTwilioMessage(msg);
      } catch (err) {
        logger.warn('[WS] Bad JSON');
      }
    });

    ws.on('close', () => {
      logger.info('[WS] Closed');
      session.destroy();
    });

    ws.on('error', (err) => {
      logger.error('[WS]', {
        error: err.message,
      });
      session.destroy();
    });
  });

  logger.info(
    '[WS] Realtime media handler ready'
  );
}