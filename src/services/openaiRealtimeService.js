// import WebSocket from 'ws';
// import config from '../config/index.js';
// import logger from '../utils/logger.js';

// const OPENAI_WS_URL = 'wss://api.openai.com/v1/realtime';

// /**
//  * Wraps the OpenAI Realtime API WebSocket.
//  *
//  * Audio format contract:
//  *   Twilio  →  mulaw 8kHz mono  (base64)
//  *   OpenAI  ←  pcm16 8kHz mono  (base64) after we configure the session
//  *   OpenAI  →  pcm16 8kHz mono  (base64)
//  *   Twilio  ←  mulaw 8kHz mono  (base64) after we transcode
//  *
//  * For simplicity we ask OpenAI to use g711_ulaw so Twilio can consume it
//  * directly without a transcode step.
//  */
// export class OpenAIRealtimeService {
//   constructor({ onAudioDelta, onInterruptAck, onTurnStart, onTurnEnd, onError }) {
//     this._onAudioDelta = onAudioDelta;
//     this._onInterruptAck = onInterruptAck;
//     this._onTurnStart = onTurnStart;
//     this._onTurnEnd = onTurnEnd;
//     this._onError = onError;

//     this._ws = null;
//     this._ready = false;
//     this._closed = false;
//   }

//   async connect() {
//     return new Promise((resolve, reject) => {
//       const url = `${OPENAI_WS_URL}?model=${encodeURIComponent(config.openai.model)}`;

//       this._ws = new WebSocket(url, {
//         headers: {
//           Authorization: `Bearer ${config.openai.apiKey}`,
//           'OpenAI-Beta': 'realtime=v1',
//         },
//       });

//       this._ws.once('open', () => {
//         logger.info('[OpenAI] WebSocket open');
//         this._configureSession();
//         this._ready = true;
//         resolve();
//       });

//       this._ws.on('message', (raw) => this._handleMessage(raw));

//       this._ws.once('error', (err) => {
//         logger.error('[OpenAI] WS error', { error: err.message });
//         this._onError(err);
//         if (!this._ready) reject(err);
//       });

//       this._ws.once('close', () => {
//         logger.info('[OpenAI] WS closed');
//         this._ready = false;
//       });
//     });
//   }

//   // ─────────────────────────────────────────────
//   // Session configuration
//   // ─────────────────────────────────────────────

//   _configureSession() {
//     this._send({
//       type: 'session.update',
//       session: {
//         modalities: ['audio', 'text'],
//         instructions: config.openai.systemPrompt,
//         voice: config.openai.voice,

//         // Input: Twilio sends mulaw 8kHz
//         input_audio_format: 'g711_ulaw',
//         // Output: ask for mulaw so Twilio plays it without transcode
//         output_audio_format: 'g711_ulaw',

//         // Server-side VAD: OpenAI detects end-of-speech for us
//         turn_detection: {
//           type: 'server_vad',
//           threshold: 0.5,
//           prefix_padding_ms: 300,
//           silence_duration_ms: config.call.silenceTimeoutMs,
//           create_response: true,       // auto-generate response after VAD
//         },

//         // Allow the model to be interrupted mid-response
//         input_audio_transcription: { model: 'whisper-1' },

//         max_response_output_tokens: config.call.maxTurnTokens,
//       },
//     });
//   }

//   // ─────────────────────────────────────────────
//   // Inbound from OpenAI
//   // ─────────────────────────────────────────────

//   _handleMessage(raw) {
//     let event;
//     try {
//       event = JSON.parse(raw.toString());
//     } catch {
//       logger.warn('[OpenAI] Non-JSON message');
//       return;
//     }

//     logger.debug('[OpenAI] ←', { type: event.type });

//     switch (event.type) {
//       // Response audio chunk ready
//       case 'response.audio.delta':
//         if (event.delta) this._onAudioDelta(event.delta);
//         break;

//       // LLM started generating a response
//       case 'response.created':
//         this._onTurnStart();
//         break;

//       // LLM finished the entire response
//       case 'response.done':
//         this._onTurnEnd();
//         break;

//       // Interrupt was processed: in-flight audio cleared
//       case 'response.cancelled':
//         logger.info('[OpenAI] Response cancelled (interrupt ack)');
//         this._onInterruptAck();
//         break;

//       // VAD detected speech start (useful for logging)
//       case 'input_audio_buffer.speech_started':
//         logger.debug('[OpenAI] VAD: speech started');
//         break;

//       case 'input_audio_buffer.speech_stopped':
//         logger.debug('[OpenAI] VAD: speech stopped');
//         break;

//       case 'error':
//         logger.error('[OpenAI] API error', { error: event.error });
//         this._onError(new Error(event.error?.message || 'OpenAI error'));
//         break;

//       default:
//         break;
//     }
//   }

//   // ─────────────────────────────────────────────
//   // Public API
//   // ─────────────────────────────────────────────

//   /**
//    * Stream a base64 mulaw audio chunk from Twilio → OpenAI.
//    */
//   sendAudio(base64Payload) {
//     if (!this._ready) return;
//     this._send({
//       type: 'input_audio_buffer.append',
//       audio: base64Payload,
//     });
//   }

//   /**
//    * Signal an interrupt: cancel the current response and flush audio buffer.
//    */
//   interrupt() {
//     if (!this._ready) return;
//     logger.info('[OpenAI] Sending interrupt (cancel)');
//     this._send({ type: 'response.cancel' });
//     this._send({ type: 'input_audio_buffer.clear' });
//   }

//   close() {
//     if (this._closed) return;
//     this._closed = true;
//     this._ready = false;
//     if (this._ws) {
//       this._ws.removeAllListeners();
//       this._ws.close();
//     }
//   }

//   // ─────────────────────────────────────────────
//   // Helpers
//   // ─────────────────────────────────────────────

//   _send(obj) {
//     if (!this._ws || this._ws.readyState !== WebSocket.OPEN) return;
//     try {
//       this._ws.send(JSON.stringify(obj));
//     } catch (err) {
//       logger.error('[OpenAI] Send error', { error: err.message });
//     }
//   }
// }

//********************************************************************************************************* */


// import WebSocket from 'ws';
// import config from '../config/index.js';
// import logger from '../utils/logger.js';

// const OPENAI_WS_URL = 'wss://api.openai.com/v1/realtime';

// // Current supported models (as of 2025):
// //   gpt-4o-realtime-preview          ← stable alias (recommended)
// //   gpt-4o-realtime-preview-2024-12-17
// //   gpt-realtime                     ← newest GA model

// export class OpenAIRealtimeService {
//   constructor({ onAudioDelta, onInterruptAck, onTurnStart, onTurnEnd, onError }) {
//     this._onAudioDelta = onAudioDelta;
//     this._onInterruptAck = onInterruptAck;
//     this._onTurnStart = onTurnStart;
//     this._onTurnEnd = onTurnEnd;
//     this._onError = onError;

//     this._ws = null;
//     this._ready = false;
//     this._closed = false;

//     // Counters for diagnostics
//     this._deltaCount = 0;
//     this._bytesSent = 0;
//   }

//   async connect() {
//     return new Promise((resolve, reject) => {
//       const url = `${OPENAI_WS_URL}?model=${encodeURIComponent(config.openai.model)}`;
//       logger.info('[OpenAI] Connecting', { url });

//       this._ws = new WebSocket(url, {
//         headers: {
//           Authorization: `Bearer ${config.openai.apiKey}`,
//           'OpenAI-Beta': 'realtime=v1',
//         },
//       });

//       this._ws.once('open', () => {
//         logger.info('[OpenAI] WebSocket open');
//         this._configureSession();
//         this._ready = true;
//         resolve();
//       });

//       this._ws.on('message', (raw) => this._handleMessage(raw));

//       this._ws.once('error', (err) => {
//         logger.error('[OpenAI] WS error', { error: err.message });
//         this._onError(err);
//         if (!this._ready) reject(err);
//       });

//       this._ws.once('close', () => {
//         logger.info('[OpenAI] WS closed');
//         this._ready = false;
//       });
//     });
//   }

//   // ─────────────────────────────────────────────
//   // Session configuration
//   // ─────────────────────────────────────────────

//   _configureSession() {
//     const sessionConfig = {
//       type: 'session.update',
//       session: {
//         modalities: ['audio', 'text'],
//         instructions: config.openai.systemPrompt,
//         voice: config.openai.voice,
//         input_audio_format: 'g711_ulaw',
//         output_audio_format: 'g711_ulaw',
//         turn_detection: {
//           type: 'server_vad',
//           threshold: 0.5,
//           prefix_padding_ms: 300,
//           silence_duration_ms: config.call.silenceTimeoutMs,
//           create_response: true,
//         },
//         input_audio_transcription: { model: 'whisper-1' },
//         max_response_output_tokens: config.call.maxTurnTokens === "inf" ? "inf" : parseInt(config.call.maxTurnTokens, 10),
//       },
//     };

//     logger.info('[OpenAI] Sending session.update', {
//       voice: config.openai.voice,
//       model: config.openai.model,
//       output_audio_format: 'g711_ulaw',
//       maxTokens: config.call.maxTurnTokens,
//     });

//     this._send(sessionConfig);
//   }

//   // ─────────────────────────────────────────────
//   // Inbound from OpenAI
//   // ─────────────────────────────────────────────

//   _handleMessage(raw) {
//     let event;
//     try {
//       event = JSON.parse(raw.toString());
//     } catch {
//       logger.warn('[OpenAI] Non-JSON message');
//       return;
//     }

//     // Log every event type for diagnostics (suppress noisy audio deltas after first few)
//     if (event.type === 'response.audio.delta') {
//       this._deltaCount++;
//       if (this._deltaCount <= 3 || this._deltaCount % 20 === 0) {
//         logger.debug('[OpenAI] audio delta', {
//           count: this._deltaCount,
//           bytes: event.delta?.length ?? 0,
//         });
//       }
//     } else {
//       logger.info('[OpenAI] ←', { type: event.type });
//     }

//     switch (event.type) {

//       // ── Session ready ──────────────────────────────────────────────────
//       case 'session.created':
//         logger.info('[OpenAI] Session created', {
//           id: event.session?.id,
//           model: event.session?.model,
//         });
//         break;

//       case 'session.updated':
//         logger.info('[OpenAI] Session updated OK', {
//           output_audio_format: event.session?.output_audio_format,
//           voice: event.session?.voice,
//         });
//         break;

//       // ── Audio output ───────────────────────────────────────────────────
//       case 'response.audio.delta':
//         if (event.delta) {
//           this._bytesSent += event.delta.length;
//           this._onAudioDelta(event.delta);
//         } else {
//           logger.warn('[OpenAI] audio delta with no payload');
//         }
//         break;

//       case 'response.audio.done':
//         logger.info('[OpenAI] Audio stream done', {
//           totalDeltas: this._deltaCount,
//           totalBase64Bytes: this._bytesSent,
//         });
//         // Reset for next turn
//         this._deltaCount = 0;
//         this._bytesSent = 0;
//         break;

//       // ── Turn lifecycle ─────────────────────────────────────────────────
//       case 'response.created':
//         this._onTurnStart();
//         break;

//       case 'response.done':
//         logger.info('[OpenAI] response.done', {
//           status: event.response?.status,
//           usage: event.response?.usage,
//         });
//         this._onTurnEnd();
//         break;

//       // ── Interrupt ack ──────────────────────────────────────────────────
//       case 'response.cancelled':
//         logger.info('[OpenAI] Response cancelled (interrupt ack)');
//         this._onInterruptAck();
//         break;

//       // ── VAD ───────────────────────────────────────────────────────────
//       case 'input_audio_buffer.speech_started':
//         logger.info('[OpenAI] VAD: speech started');
//         break;

//       case 'input_audio_buffer.speech_stopped':
//         logger.info('[OpenAI] VAD: speech stopped');
//         break;

//       case 'input_audio_buffer.committed':
//         logger.info('[OpenAI] Audio buffer committed');
//         break;

//       // ── Transcription (informational) ─────────────────────────────────
//       case 'conversation.item.input_audio_transcription.completed':
//         logger.info('[OpenAI] 🎤 Human said', { text: event.transcript });
//         break;

//       case 'response.audio_transcript.delta':
//         // Accumulate silently — log on done
//         break;

//       case 'response.audio_transcript.done':
//         logger.info('[OpenAI] 🤖 AI said', { text: event.transcript });
//         break;

//       // ── Errors ────────────────────────────────────────────────────────
//       case 'error':
//         logger.error('[OpenAI] API error', { error: event.error });
//         this._onError(new Error(event.error?.message || 'OpenAI error'));
//         break;

//       default:
//         logger.debug('[OpenAI] unhandled event', { type: event.type });
//         break;
//     }
//   }

//   // ─────────────────────────────────────────────
//   // Public API
//   // ─────────────────────────────────────────────

//   sendAudio(base64Payload) {
//     if (!this._ready) return;
//     this._send({
//       type: 'input_audio_buffer.append',
//       audio: base64Payload,
//     });
//   }

//   interrupt() {
//     if (!this._ready) return;
//     logger.info('[OpenAI] Sending interrupt (cancel)');
//     this._send({ type: 'response.cancel' });
//     this._send({ type: 'input_audio_buffer.clear' });
//   }

//   close() {
//     if (this._closed) return;
//     this._closed = true;
//     this._ready = false;
//     if (this._ws) {
//       this._ws.removeAllListeners();
//       this._ws.close();
//     }
//   }

//   _send(obj) {
//     if (!this._ws || this._ws.readyState !== WebSocket.OPEN) return;
//     try {
//       this._ws.send(JSON.stringify(obj));
//     } catch (err) {
//       logger.error('[OpenAI] Send error', { error: err.message });
//     }
//   }
// }

//********************************************************************************************************* */
//Proper working version but without robust interrupt handling. version 0.4
// import WebSocket from 'ws';
// import config from '../config/index.js';
// import logger from '../utils/logger.js';

// const OPENAI_WS_URL = 'wss://api.openai.com/v1/realtime';

// // Supported models (2025):
// //   gpt-4o-realtime-preview            ← stable alias
// //   gpt-4o-realtime-preview-2024-12-17 ← pinned
// //   gpt-realtime                       ← latest GA

// export class OpenAIRealtimeService {
//   /**
//    * @param {object} callbacks
//    * @param {(delta: string) => void}  callbacks.onAudioDelta    — base64 audio chunk ready
//    * @param {() => void}               callbacks.onAudioDone     — ALL audio chunks sent (response.audio.done)
//    * @param {() => void}               callbacks.onTurnStart     — response.created
//    * @param {() => void}               callbacks.onTurnEnd       — response.done
//    * @param {() => void}               callbacks.onInterruptAck  — response.cancelled
//    * @param {(err: Error) => void}      callbacks.onError
//    */
//   constructor({ onAudioDelta, onAudioDone, onTurnStart, onTurnEnd, onInterruptAck, onError }) {
//     this._onAudioDelta   = onAudioDelta;
//     this._onAudioDone    = onAudioDone;
//     this._onTurnStart    = onTurnStart;
//     this._onTurnEnd      = onTurnEnd;
//     this._onInterruptAck = onInterruptAck;
//     this._onError        = onError;

//     this._ws     = null;
//     this._ready  = false;
//     this._closed = false;

//     this._deltaCount  = 0;
//     this._bytesSent   = 0;
//   }

//   // ═══════════════════════════════════════════════════════════════════
//   // Connect
//   // ═══════════════════════════════════════════════════════════════════

//   async connect() {
//     return new Promise((resolve, reject) => {
//       const url = `${OPENAI_WS_URL}?model=${encodeURIComponent(config.openai.model)}`;
//       logger.info('[OpenAI] Connecting', { url });

//       this._ws = new WebSocket(url, {
//         headers: {
//           Authorization: `Bearer ${config.openai.apiKey}`,
//           'OpenAI-Beta': 'realtime=v1',
//         },
//       });

//       this._ws.once('open', () => {
//         logger.info('[OpenAI] WebSocket open');
//         this._configureSession();
//         this._ready = true;
//         resolve();
//       });

//       this._ws.on('message', (raw) => this._handleMessage(raw));

//       this._ws.once('error', (err) => {
//         logger.error('[OpenAI] WS error', { error: err.message });
//         this._onError(err);
//         if (!this._ready) reject(err);
//       });

//       this._ws.once('close', () => {
//         logger.info('[OpenAI] WS closed');
//         this._ready = false;
//       });
//     });
//   }

//   // ═══════════════════════════════════════════════════════════════════
//   // Session configuration
//   // ═══════════════════════════════════════════════════════════════════

//   _configureSession() {
//     const maxTokens = config.call.maxTurnTokens === 'inf'
//       ? 'inf'
//       : parseInt(config.call.maxTurnTokens, 10);

//     const sessionCfg = {
//       type: 'session.update',
//       session: {
//         modalities:           ['audio', 'text'],
//         instructions:         config.openai.systemPrompt,
//         voice:                config.openai.voice,
//         input_audio_format:   'g711_ulaw',  // Twilio mulaw 8kHz — no transcode needed
//         output_audio_format:  'g711_ulaw',  // Twilio mulaw 8kHz — no transcode needed
//         turn_detection: {
//           type:                 'server_vad',
//           threshold:            0.5,
//           prefix_padding_ms:    300,
//           silence_duration_ms:  config.call.silenceTimeoutMs,
//           create_response:      true,
//         },
//         input_audio_transcription: { model: 'whisper-1' },
//         max_response_output_tokens: maxTokens,
//       },
//     };

//     logger.info('[OpenAI] Sending session.update', {
//       model:               config.openai.model,
//       voice:               config.openai.voice,
//       output_audio_format: 'g711_ulaw',
//       maxTokens,
//     });

//     this._send(sessionCfg);
//   }

//   // ═══════════════════════════════════════════════════════════════════
//   // Inbound events from OpenAI
//   // ═══════════════════════════════════════════════════════════════════

//   _handleMessage(raw) {
//     let event;
//     try {
//       event = JSON.parse(raw.toString());
//     } catch {
//       logger.warn('[OpenAI] Non-JSON message');
//       return;
//     }

//     // Suppress noisy audio delta logs after first 3
//     if (event.type === 'response.audio.delta') {
//       this._deltaCount++;
//       if (this._deltaCount <= 3 || this._deltaCount % 25 === 0) {
//         logger.debug('[OpenAI] audio.delta', { count: this._deltaCount, bytes: event.delta?.length ?? 0 });
//       }
//     } else {
//       logger.info('[OpenAI] ←', { type: event.type });
//     }

//     switch (event.type) {

//       // ── Session ───────────────────────────────────────────────────
//       case 'session.created':
//         logger.info('[OpenAI] Session created', { id: event.session?.id, model: event.session?.model });
//         break;

//       case 'session.updated':
//         logger.info('[OpenAI] Session configured', {
//           output_audio_format: event.session?.output_audio_format,
//           voice: event.session?.voice,
//         });
//         break;

//       // ── Audio output ──────────────────────────────────────────────
//       case 'response.audio.delta':
//         if (event.delta) {
//           this._bytesSent += event.delta.length;
//           this._onAudioDelta(event.delta);
//         }
//         break;

//       case 'response.audio.done':
//         // ★ THIS is the reliable signal that all audio is dispatched.
//         // CallSession uses this (via onAudioDone) to send the end-of-turn mark.
//         logger.info('[OpenAI] ✅ Audio stream complete', {
//           totalDeltas: this._deltaCount,
//           totalBytes:  this._bytesSent,
//         });
//         this._onAudioDone();
//         this._deltaCount = 0;
//         this._bytesSent  = 0;
//         break;

//       // ── Turn lifecycle ────────────────────────────────────────────
//       case 'response.created':
//         this._onTurnStart();
//         break;

//       case 'response.done':
//         logger.info('[OpenAI] response.done', {
//           status: event.response?.status,
//           usage:  event.response?.usage,
//         });
//         this._onTurnEnd();
//         break;

//       // ── Interrupt ─────────────────────────────────────────────────
//       case 'response.cancelled':
//         logger.info('[OpenAI] Response cancelled');
//         this._onInterruptAck();
//         break;

//       // ── VAD ───────────────────────────────────────────────────────
//       case 'input_audio_buffer.speech_started':
//         logger.info('[OpenAI] 🎙️  VAD: speech started');
//         break;

//       case 'input_audio_buffer.speech_stopped':
//         logger.info('[OpenAI] 🔇 VAD: speech stopped');
//         break;

//       case 'input_audio_buffer.committed':
//         logger.info('[OpenAI] Audio buffer committed');
//         break;

//       // ── Transcripts (informational) ───────────────────────────────
//       case 'conversation.item.input_audio_transcription.completed':
//         logger.info('[OpenAI] 🎤 Human said', { text: event.transcript });
//         break;

//       case 'response.audio_transcript.done':
//         logger.info('[OpenAI] 🤖 AI said', { text: event.transcript });
//         break;

//       // ── Errors ────────────────────────────────────────────────────
//       case 'error':
//         logger.error('[OpenAI] API error', { error: event.error });
//         this._onError(new Error(event.error?.message || 'OpenAI error'));
//         break;

//       // ── Silently ignore known-noisy events ────────────────────────
//       case 'response.audio_transcript.delta':
//       case 'conversation.item.input_audio_transcription.delta':
//       case 'response.output_item.added':
//       case 'response.output_item.done':
//       case 'response.content_part.added':
//       case 'response.content_part.done':
//       case 'conversation.item.created':
//       case 'rate_limits.updated':
//         break;

//       default:
//         logger.debug('[OpenAI] unhandled', { type: event.type });
//     }
//   }

//   // ═══════════════════════════════════════════════════════════════════
//   // Public API
//   // ═══════════════════════════════════════════════════════════════════

//   sendAudio(base64Payload) {
//     if (!this._ready) return;
//     this._send({ type: 'input_audio_buffer.append', audio: base64Payload });
//   }

//   interrupt() {
//     if (!this._ready) return;
//     logger.info('[OpenAI] Sending interrupt');
//     this._send({ type: 'response.cancel' });
//     this._send({ type: 'input_audio_buffer.clear' });
//   }

//   close() {
//     if (this._closed) return;
//     this._closed = true;
//     this._ready  = false;
//     if (this._ws) {
//       this._ws.removeAllListeners();
//       this._ws.close();
//     }
//   }

//   _send(obj) {
//     if (!this._ws || this._ws.readyState !== WebSocket.OPEN) return;
//     try {
//       this._ws.send(JSON.stringify(obj));
//     } catch (err) {
//       logger.error('[OpenAI] Send error', { error: err.message });
//     }
//   }
// }

//********************************************************************************************************* */
// not working
// import WebSocket from 'ws';
// import config from '../config/index.js';
// import logger from '../utils/logger.js';

// const OPENAI_WS_URL = 'wss://api.openai.com/v1/realtime';

// // Supported models (2025):
// //   gpt-4o-realtime-preview            ← stable alias
// //   gpt-4o-realtime-preview-2024-12-17 ← pinned
// //   gpt-realtime                       ← latest GA

// export class OpenAIRealtimeService {
//   /**
//    * @param {object} callbacks
//    * @param {(delta: string) => void}  callbacks.onAudioDelta    — base64 audio chunk ready
//    * @param {() => void}               callbacks.onAudioDone     — ALL audio chunks sent (response.audio.done)
//    * @param {() => void}               callbacks.onTurnStart     — response.created
//    * @param {() => void}               callbacks.onTurnEnd       — response.done
//    * @param {() => void}               callbacks.onInterruptAck  — response.cancelled
//    * @param {(err: Error) => void}      callbacks.onError
//    */
//   constructor({ onAudioDelta, onAudioDone, onTurnStart, onTurnEnd, onInterruptAck, onError }) {
//     this._onAudioDelta   = onAudioDelta;
//     this._onAudioDone    = onAudioDone;
//     this._onTurnStart    = onTurnStart;
//     this._onTurnEnd      = onTurnEnd;
//     this._onInterruptAck = onInterruptAck;
//     this._onError        = onError;

//     this._ws     = null;
//     this._ready  = false;
//     this._closed = false;

//     this._deltaCount  = 0;
//     this._bytesSent   = 0;
//   }

//   // ═══════════════════════════════════════════════════════════════════
//   // Connect
//   // ═══════════════════════════════════════════════════════════════════

//   async connect() {
//     return new Promise((resolve, reject) => {
//       const url = `${OPENAI_WS_URL}?model=${encodeURIComponent(config.openai.model)}`;
//       logger.info('[OpenAI] Connecting', { url });

//       this._ws = new WebSocket(url, {
//         headers: {
//           Authorization: `Bearer ${config.openai.apiKey}`,
//           'OpenAI-Beta': 'realtime=v1',
//         },
//       });

//       this._ws.once('open', () => {
//         logger.info('[OpenAI] WebSocket open');
//         this._configureSession();
//         this._ready = true;
//         resolve();
//       });

//       this._ws.on('message', (raw) => this._handleMessage(raw));

//       this._ws.once('error', (err) => {
//         logger.error('[OpenAI] WS error', { error: err.message });
//         this._onError(err);
//         if (!this._ready) reject(err);
//       });

//       this._ws.once('close', () => {
//         logger.info('[OpenAI] WS closed');
//         this._ready = false;
//       });
//     });
//   }

//   // ═══════════════════════════════════════════════════════════════════
//   // Session configuration
//   // ═══════════════════════════════════════════════════════════════════

//   _configureSession() {
//     const maxTokens = config.call.maxTurnTokens === 'inf'
//       ? 'inf'
//       : parseInt(config.call.maxTurnTokens, 10);

//     const sessionCfg = {
//       type: 'session.update',
//       session: {
//         modalities:           ['audio', 'text'],
//         instructions:         config.openai.systemPrompt,
//         voice:                config.openai.voice,
//         input_audio_format:   'g711_ulaw',  // Twilio mulaw 8kHz — no transcode needed
//         output_audio_format:  'g711_ulaw',  // Twilio mulaw 8kHz — no transcode needed
//         turn_detection: {
//           type:                 'server_vad',
//           threshold:            0.5,
//           prefix_padding_ms:    300,
//           silence_duration_ms:  config.call.silenceTimeoutMs,
//           create_response:      true,
//         },
//         input_audio_transcription: { model: 'whisper-1' },
//         max_response_output_tokens: maxTokens,
//       },
//     };

//     logger.info('[OpenAI] Sending session.update', {
//       model:               config.openai.model,
//       voice:               config.openai.voice,
//       output_audio_format: 'g711_ulaw',
//       maxTokens,
//     });

//     this._send(sessionCfg);
//   }

//   // ═══════════════════════════════════════════════════════════════════
//   // Inbound events from OpenAI
//   // ═══════════════════════════════════════════════════════════════════

//   _handleMessage(raw) {
//     let event;
//     try {
//       event = JSON.parse(raw.toString());
//     } catch {
//       logger.warn('[OpenAI] Non-JSON message');
//       return;
//     }

//     // Suppress noisy audio delta logs after first 3
//     if (event.type === 'response.audio.delta') {
//       this._deltaCount++;
//       if (this._deltaCount <= 3 || this._deltaCount % 25 === 0) {
//         logger.debug('[OpenAI] audio.delta', { count: this._deltaCount, bytes: event.delta?.length ?? 0 });
//       }
//     } else {
//       logger.info('[OpenAI] ←', { type: event.type });
//     }

//     switch (event.type) {

//       // ── Session ───────────────────────────────────────────────────
//       case 'session.created':
//         logger.info('[OpenAI] Session created', { id: event.session?.id, model: event.session?.model });
//         break;

//       case 'session.updated':
//         logger.info('[OpenAI] Session configured', {
//           output_audio_format: event.session?.output_audio_format,
//           voice: event.session?.voice,
//         });
//         break;

//       // ── Audio output ──────────────────────────────────────────────
//       case 'response.audio.delta':
//         if (event.delta) {
//           this._bytesSent += event.delta.length;
//           this._onAudioDelta(event.delta);
//         }
//         break;

//       case 'response.audio.done':
//         // ★ THIS is the reliable signal that all audio is dispatched.
//         // CallSession uses this (via onAudioDone) to send the end-of-turn mark.
//         logger.info('[OpenAI] ✅ Audio stream complete', {
//           totalDeltas: this._deltaCount,
//           totalBytes:  this._bytesSent,
//         });
//         this._onAudioDone(this._bytesSent);
//         this._deltaCount = 0;
//         this._bytesSent  = 0;
//         break;

//       // ── Turn lifecycle ────────────────────────────────────────────
//       case 'response.created':
//         this._onTurnStart();
//         break;

//       case 'response.done':
//         logger.info('[OpenAI] response.done', {
//           status: event.response?.status,
//           usage:  event.response?.usage,
//         });
//         this._onTurnEnd();
//         break;

//       // ── Interrupt ─────────────────────────────────────────────────
//       case 'response.cancelled':
//         logger.info('[OpenAI] Response cancelled');
//         this._onInterruptAck();
//         break;

//       // ── VAD ───────────────────────────────────────────────────────
//       case 'input_audio_buffer.speech_started':
//         logger.info('[OpenAI] 🎙️  VAD: speech started');
//         break;

//       case 'input_audio_buffer.speech_stopped':
//         logger.info('[OpenAI] 🔇 VAD: speech stopped');
//         break;

//       case 'input_audio_buffer.committed':
//         logger.info('[OpenAI] Audio buffer committed');
//         break;

//       // ── Transcripts (informational) ───────────────────────────────
//       case 'conversation.item.input_audio_transcription.completed':
//         logger.info('[OpenAI] 🎤 Human said', { text: event.transcript });
//         break;

//       case 'response.audio_transcript.done':
//         logger.info('[OpenAI] 🤖 AI said', { text: event.transcript });
//         break;

//       // ── Errors ────────────────────────────────────────────────────
//       case 'error':
//         logger.error('[OpenAI] API error', { error: event.error });
//         this._onError(new Error(event.error?.message || 'OpenAI error'));
//         break;

//       // ── Silently ignore known-noisy events ────────────────────────
//       case 'response.audio_transcript.delta':
//       case 'conversation.item.input_audio_transcription.delta':
//       case 'response.output_item.added':
//       case 'response.output_item.done':
//       case 'response.content_part.added':
//       case 'response.content_part.done':
//       case 'conversation.item.created':
//       case 'rate_limits.updated':
//         break;

//       default:
//         logger.debug('[OpenAI] unhandled', { type: event.type });
//     }
//   }

//   // ═══════════════════════════════════════════════════════════════════
//   // Public API
//   // ═══════════════════════════════════════════════════════════════════

//   sendAudio(base64Payload) {
//     if (!this._ready) return;
//     this._send({ type: 'input_audio_buffer.append', audio: base64Payload });
//   }

//   interrupt() {
//     if (!this._ready) return;
//     logger.info('[OpenAI] Sending interrupt');
//     this._send({ type: 'response.cancel' });
//     this._send({ type: 'input_audio_buffer.clear' });
//   }

//   close() {
//     if (this._closed) return;
//     this._closed = true;
//     this._ready  = false;
//     if (this._ws) {
//       this._ws.removeAllListeners();
//       this._ws.close();
//     }
//   }

//   _send(obj) {
//     if (!this._ws || this._ws.readyState !== WebSocket.OPEN) return;
//     try {
//       this._ws.send(JSON.stringify(obj));
//     } catch (err) {
//       logger.error('[OpenAI] Send error', { error: err.message });
//     }
//   }
// }

//********************************************************************************************************* */

// import WebSocket from 'ws';
// import config from '../config/index.js';
// import logger from '../utils/logger.js';

// const OPENAI_WS_URL = 'wss://api.openai.com/v1/realtime';

// // Supported models (2025):
// //   gpt-4o-realtime-preview            ← stable alias
// //   gpt-4o-realtime-preview-2024-12-17 ← pinned
// //   gpt-realtime                       ← latest GA

// export class OpenAIRealtimeService {
//   /**
//    * @param {object} callbacks
//    * @param {(delta: string) => void}        onAudioDelta       — base64 audio chunk
//    * @param {(totalBytes: number) => void}   onAudioDone        — all chunks sent
//    * @param {() => void}                     onTurnStart        — response.created
//    * @param {() => void}                     onTurnEnd          — response.done
//    * @param {() => void}                     onInterruptAck     — response.cancelled
//    * @param {() => void}                     onVadSpeechStarted — human voice detected by OpenAI VAD
//    * @param {(err: Error) => void}            onError
//    */
//   constructor({ onAudioDelta, onAudioDone, onTurnStart, onTurnEnd, onInterruptAck, onVadSpeechStarted, onError }) {
//     this._onAudioDelta        = onAudioDelta;
//     this._onAudioDone         = onAudioDone;
//     this._onTurnStart         = onTurnStart;
//     this._onTurnEnd           = onTurnEnd;
//     this._onInterruptAck      = onInterruptAck;
//     this._onVadSpeechStarted  = onVadSpeechStarted;
//     this._onError             = onError;

//     this._ws     = null;
//     this._ready  = false;
//     this._closed = false;

//     this._deltaCount = 0;
//     this._bytesSent  = 0;
//   }

//   // ═══════════════════════════════════════════════════════════════════
//   // Connect
//   // ═══════════════════════════════════════════════════════════════════

//   async connect() {
//     return new Promise((resolve, reject) => {
//       const url = `${OPENAI_WS_URL}?model=${encodeURIComponent(config.openai.model)}`;
//       logger.info('[OpenAI] Connecting', { url });

//       this._ws = new WebSocket(url, {
//         headers: {
//           Authorization: `Bearer ${config.openai.apiKey}`,
//           'OpenAI-Beta': 'realtime=v1',
//         },
//       });

//       this._ws.once('open', () => {
//         logger.info('[OpenAI] WebSocket open');
//         this._configureSession();
//         this._ready = true;
//         resolve();
//       });

//       this._ws.on('message', (raw) => this._handleMessage(raw));

//       this._ws.once('error', (err) => {
//         logger.error('[OpenAI] WS error', { error: err.message });
//         this._onError(err);
//         if (!this._ready) reject(err);
//       });

//       this._ws.once('close', () => {
//         logger.info('[OpenAI] WS closed');
//         this._ready = false;
//       });
//     });
//   }

//   // ═══════════════════════════════════════════════════════════════════
//   // Session configuration
//   // ═══════════════════════════════════════════════════════════════════

//   _configureSession() {
//     const maxTokens = config.call.maxTurnTokens === 'inf'
//       ? 'inf'
//       : parseInt(config.call.maxTurnTokens, 10);

//     const sessionCfg = {
//       type: 'session.update',
//       session: {
//         modalities:          ['audio', 'text'],
//         instructions:        config.openai.systemPrompt,
//         voice:               config.openai.voice,
//         input_audio_format:  'g711_ulaw',
//         output_audio_format: 'g711_ulaw',
//         turn_detection: {
//           type:                'server_vad',
//           threshold:           0.6,           // slightly higher = less sensitive to echo
//           prefix_padding_ms:   300,
//           silence_duration_ms: config.call.silenceTimeoutMs,
//           create_response:     true,
//         },
//         input_audio_transcription: { model: 'whisper-1' },
//         max_response_output_tokens: maxTokens,
//       },
//     };

//     logger.info('[OpenAI] Sending session.update', {
//       model:               config.openai.model,
//       voice:               config.openai.voice,
//       output_audio_format: 'g711_ulaw',
//       maxTokens,
//     });

//     this._send(sessionCfg);
//   }

//   // ═══════════════════════════════════════════════════════════════════
//   // Inbound events from OpenAI
//   // ═══════════════════════════════════════════════════════════════════

//   _handleMessage(raw) {
//     let event;
//     try {
//       event = JSON.parse(raw.toString());
//     } catch {
//       logger.warn('[OpenAI] Non-JSON message');
//       return;
//     }

//     if (event.type === 'response.audio.delta') {
//       this._deltaCount++;
//       if (this._deltaCount <= 3 || this._deltaCount % 25 === 0) {
//         logger.debug('[OpenAI] audio.delta', { count: this._deltaCount, bytes: event.delta?.length ?? 0 });
//       }
//     } else {
//       logger.info('[OpenAI] ←', { type: event.type });
//     }

//     switch (event.type) {

//       // ── Session ───────────────────────────────────────────────────
//       case 'session.created':
//         logger.info('[OpenAI] Session created', { id: event.session?.id, model: event.session?.model });
//         break;

//       case 'session.updated':
//         logger.info('[OpenAI] Session configured', {
//           output_audio_format: event.session?.output_audio_format,
//           voice: event.session?.voice,
//         });
//         break;

//       // ── Audio output ──────────────────────────────────────────────
//       case 'response.audio.delta':
//         if (event.delta) {
//           this._bytesSent += event.delta.length;
//           this._onAudioDelta(event.delta);
//         }
//         break;

//       case 'response.audio.done':
//         logger.info('[OpenAI] ✅ Audio stream complete', {
//           totalDeltas: this._deltaCount,
//           totalBytes:  this._bytesSent,
//         });
//         this._onAudioDone(this._bytesSent);
//         this._deltaCount = 0;
//         this._bytesSent  = 0;
//         break;

//       // ── Turn lifecycle ────────────────────────────────────────────
//       case 'response.created':
//         this._onTurnStart();
//         break;

//       case 'response.done':
//         logger.info('[OpenAI] response.done', {
//           status: event.response?.status,
//           usage:  event.response?.usage,
//         });
//         this._onTurnEnd();
//         break;

//       // ── Interrupt ─────────────────────────────────────────────────
//       case 'response.cancelled':
//         logger.info('[OpenAI] Response cancelled');
//         this._onInterruptAck();
//         break;

//       // ── VAD ── THE KEY INTERRUPT SIGNAL ──────────────────────────
//       case 'input_audio_buffer.speech_started':
//         logger.info('[OpenAI] 🎙️  VAD: speech started');
//         // This fires when OpenAI detects real human speech in the audio stream.
//         // CallSession uses this to trigger interrupts during SPEAKING state.
//         this._onVadSpeechStarted();
//         break;

//       case 'input_audio_buffer.speech_stopped':
//         logger.info('[OpenAI] 🔇 VAD: speech stopped');
//         break;

//       case 'input_audio_buffer.committed':
//         logger.info('[OpenAI] Audio buffer committed');
//         break;

//       // ── Transcripts ───────────────────────────────────────────────
//       case 'conversation.item.input_audio_transcription.completed':
//         logger.info('[OpenAI] 🎤 Human said', { text: event.transcript });
//         break;

//       case 'response.audio_transcript.done':
//         logger.info('[OpenAI] 🤖 AI said', { text: event.transcript });
//         break;

//       // ── Errors ────────────────────────────────────────────────────
//       case 'error':
//         logger.error('[OpenAI] API error', { error: event.error });
//         this._onError(new Error(event.error?.message || 'OpenAI error'));
//         break;

//       // ── Silently ignore noisy housekeeping events ─────────────────
//       case 'response.audio_transcript.delta':
//       case 'conversation.item.input_audio_transcription.delta':
//       case 'response.output_item.added':
//       case 'response.output_item.done':
//       case 'response.content_part.added':
//       case 'response.content_part.done':
//       case 'conversation.item.created':
//       case 'rate_limits.updated':
//         break;

//       default:
//         logger.debug('[OpenAI] unhandled', { type: event.type });
//     }
//   }

//   // ═══════════════════════════════════════════════════════════════════
//   // Public API
//   // ═══════════════════════════════════════════════════════════════════

//   sendAudio(base64Payload) {
//     if (!this._ready) return;
//     this._send({ type: 'input_audio_buffer.append', audio: base64Payload });
//   }

//   interrupt() {
//     if (!this._ready) return;
//     logger.info('[OpenAI] Sending interrupt');
//     this._send({ type: 'response.cancel' });
//     this._send({ type: 'input_audio_buffer.clear' });
//   }

//   close() {
//     if (this._closed) return;
//     this._closed = true;
//     this._ready  = false;
//     if (this._ws) {
//       this._ws.removeAllListeners();
//       this._ws.close();
//     }
//   }

//   _send(obj) {
//     if (!this._ws || this._ws.readyState !== WebSocket.OPEN) return;
//     try {
//       this._ws.send(JSON.stringify(obj));
//     } catch (err) {
//       logger.error('[OpenAI] Send error', { error: err.message });
//     }
//   }
// }

//********************************************************************************************************* */
// without human interrupt featuree

import WebSocket from 'ws';
import config from '../config/index.js';
import logger from '../utils/logger.js';

const OPENAI_WS_URL = 'wss://api.openai.com/v1/realtime';

export class OpenAIRealtimeService {
  /**
   * @param {object} callbacks
   * @param {(delta: string) => void}  onAudioDelta  — base64 audio chunk
   * @param {() => void}               onAudioDone   — response.audio.done
   * @param {() => void}               onTurnStart   — response.created
   * @param {() => void}               onTurnEnd     — response.done
   * @param {(err: Error) => void}     onError
   */
  constructor({ onAudioDelta, onAudioDone, onTurnStart, onTurnEnd, onError }) {
    this._onAudioDelta = onAudioDelta;
    this._onAudioDone  = onAudioDone;
    this._onTurnStart  = onTurnStart;
    this._onTurnEnd    = onTurnEnd;
    this._onError      = onError;

    this._ws         = null;
    this._ready      = false;
    this._closed     = false;
    this._deltaCount = 0;
    this._bytesSent  = 0;
  }

  // ─── Connect ─────────────────────────────────────────────────────

  async connect() {
    return new Promise((resolve, reject) => {
      const url = `${OPENAI_WS_URL}?model=${encodeURIComponent(config.openai.model)}`;
      logger.info('[OpenAI] Connecting', { url });

      this._ws = new WebSocket(url, {
        headers: {
          Authorization: `Bearer ${config.openai.apiKey}`,
          'OpenAI-Beta': 'realtime=v1',
        },
      });

      this._ws.once('open', () => {
        logger.info('[OpenAI] WebSocket open');
        this._configureSession();
        this._ready = true;
        resolve();
      });

      this._ws.on('message', (raw) => this._handleMessage(raw));

      this._ws.once('error', (err) => {
        logger.error('[OpenAI] WS error', { error: err.message });
        this._onError(err);
        if (!this._ready) reject(err);
      });

      this._ws.once('close', () => {
        logger.info('[OpenAI] WS closed');
        this._ready = false;
      });
    });
  }

  // ─── Session config ───────────────────────────────────────────────

  _configureSession() {
    const maxTokens = config.call.maxTurnTokens === 'inf'
      ? 'inf'
      : parseInt(config.call.maxTurnTokens, 10);

    this._send({
      type: 'session.update',
      session: {
        modalities:                ['audio', 'text'],
        instructions:              config.openai.systemPrompt,
        voice:                     config.openai.voice,
        input_audio_format:        'g711_ulaw',
        output_audio_format:       'g711_ulaw',
        turn_detection: {
          type:                'server_vad',
          threshold:           0.5,
          prefix_padding_ms:   300,
          silence_duration_ms: config.call.silenceTimeoutMs,
          create_response:     true,
        },
        input_audio_transcription: { model: 'whisper-1' },
        max_response_output_tokens: maxTokens,
      },
    });

    logger.info('[OpenAI] Session configured', {
      model: config.openai.model, voice: config.openai.voice, maxTokens,
    });
  }

  // ─── Inbound events ───────────────────────────────────────────────

  _handleMessage(raw) {
    let event;
    try { event = JSON.parse(raw.toString()); }
    catch { logger.warn('[OpenAI] Non-JSON message'); return; }

    if (event.type === 'response.audio.delta') {
      this._deltaCount++;
      if (this._deltaCount <= 3 || this._deltaCount % 25 === 0)
        logger.debug('[OpenAI] audio.delta', { count: this._deltaCount, bytes: event.delta?.length ?? 0 });
    } else {
      logger.info('[OpenAI] ←', { type: event.type });
    }

    switch (event.type) {

      case 'session.created':
        logger.info('[OpenAI] Session created', { id: event.session?.id, model: event.session?.model });
        break;

      case 'session.updated':
        logger.info('[OpenAI] Session updated', {
          output_audio_format: event.session?.output_audio_format,
          voice: event.session?.voice,
        });
        break;

      case 'response.audio.delta':
        if (event.delta) {
          this._bytesSent += event.delta.length;
          this._onAudioDelta(event.delta);
        }
        break;

      case 'response.audio.done':
        logger.info('[OpenAI] ✅ Audio stream complete', {
          totalDeltas: this._deltaCount, totalBytes: this._bytesSent,
        });
        this._onAudioDone();
        this._deltaCount = 0;
        this._bytesSent  = 0;
        break;

      case 'response.created':
        this._onTurnStart();
        break;

      case 'response.done':
        logger.info('[OpenAI] response.done', {
          status: event.response?.status,
          usage:  event.response?.usage,
        });
        this._onTurnEnd();
        break;

      case 'input_audio_buffer.speech_started':
        logger.info('[OpenAI] 🎙️  VAD: speech started');
        break;

      case 'input_audio_buffer.speech_stopped':
        logger.info('[OpenAI] 🔇 VAD: speech stopped');
        break;

      case 'input_audio_buffer.committed':
        logger.info('[OpenAI] Audio buffer committed');
        break;

      case 'conversation.item.input_audio_transcription.completed':
        logger.info('[OpenAI] 🎤 Human said', { text: event.transcript });
        break;

      case 'response.audio_transcript.done':
        logger.info('[OpenAI] 🤖 AI said', { text: event.transcript });
        break;

      case 'error':
        logger.error('[OpenAI] API error', { error: event.error });
        this._onError(new Error(event.error?.message || 'OpenAI error'));
        break;

      // Silence known-noisy housekeeping events
      case 'response.audio_transcript.delta':
      case 'conversation.item.input_audio_transcription.delta':
      case 'response.output_item.added':
      case 'response.output_item.done':
      case 'response.content_part.added':
      case 'response.content_part.done':
      case 'conversation.item.created':
      case 'rate_limits.updated':
      case 'response.cancelled':
        break;

      default:
        logger.debug('[OpenAI] unhandled', { type: event.type });
    }
  }

  // ─── Public API ───────────────────────────────────────────────────

  sendAudio(base64Payload) {
    if (!this._ready) return;
    this._send({ type: 'input_audio_buffer.append', audio: base64Payload });
  }

  close() {
    if (this._closed) return;
    this._closed = true;
    this._ready  = false;
    if (this._ws) { this._ws.removeAllListeners(); this._ws.close(); }
  }

  _send(obj) {
    if (!this._ws || this._ws.readyState !== WebSocket.OPEN) return;
    try { this._ws.send(JSON.stringify(obj)); }
    catch (err) { logger.error('[OpenAI] Send error', { error: err.message }); }
  }
}