// /**
//  * db.js
//  * Mongoose connection with retry logic.
//  * Import this once in index.js — it handles reconnects automatically.
//  */
// import mongoose from 'mongoose';
// import logger   from '../utils/logger.js';

// const MAX_RETRIES  = 5;
// const RETRY_DELAY  = 5000; // ms

// export async function connectDB(uri) {
//   if (!uri) {
//     logger.warn('[DB] No MONGODB_URI — persistence disabled');
//     return;
//   }

//   mongoose.set('strictQuery', false);

//   mongoose.connection.on('connected',    () => logger.info('[DB] MongoDB connected'));
//   mongoose.connection.on('disconnected', () => logger.warn('[DB] MongoDB disconnected'));
//   mongoose.connection.on('error',        (e) => logger.error('[DB] MongoDB error', { error: e.message }));

//   for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
//     try {
//       await mongoose.connect(uri, {
//         serverSelectionTimeoutMS: 5000,
//         socketTimeoutMS:          45000,
//       });
//       return; // success
//     } catch (err) {
//       logger.warn(`[DB] Connection attempt ${attempt}/${MAX_RETRIES} failed`, { error: err.message });
//       if (attempt < MAX_RETRIES) {
//         await new Promise((r) => setTimeout(r, RETRY_DELAY));
//       } else {
//         logger.error('[DB] All connection attempts failed — running without DB');
//       }
//     }
//   }
// }



import mongoose from 'mongoose';
import logger from './logger.js';

let connected = false;

export async function connectDB(uri) {
  if (!uri) {
    logger.warn('[DB] No MONGODB_URI provided');
    return;
  }

  const connect = async () => {
    try {
      await mongoose.connect(uri, {
        serverSelectionTimeoutMS: 5000,
      });
      connected = true;
      logger.info('[DB] MongoDB connected');
    } catch (err) {
      connected = false;
      logger.error('[DB] connect failed', { error: err.message });

      // 🔁 retry in background
      setTimeout(connect, 5000);
    }
  };

  connect(); // 🔥 do NOT await
}

export function isDBReady() {
  return connected;
}