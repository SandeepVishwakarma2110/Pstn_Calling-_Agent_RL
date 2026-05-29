
// // src/services/callSession.js
// // V7 NO DEADLOCK MODE
// // Production Grade
// // Twilio <-> OpenAI Realtime (STT + TTS)
// // LangGraph Backend Brain
// // Robust queueing + interruption + watchdog + recovery

// import WebSocket from 'ws';
// import config from '../config/index.js';
// import logger from '../utils/logger.js';
// import { runAgentTool } from './agentService.js';

// export class CallSession {
//   constructor(twilioWs) {
//     this.twilioWs = twilioWs;

//     this.streamSid = null;
//     this.callSid = null;
//     this.phone = null;

//     this.realtimeWs = null;
//     this.ready = false;
//     this.destroyed = false;

//     // state
//     this.processing = false;
//     this.speaking = false;
//     this.pendingTranscript = null;
//     this.lastTranscript = '';

//     // timers
//     this.processingTimer = null;
//     this.lastAudioAt = 0;

//     logger.info('[Session] created');
//   }

//   // ─────────────────────────────────────────────
//   // Twilio Events
//   // ─────────────────────────────────────────────

//   handleTwilioMessage(msg) {
//     if (this.destroyed) return;

//     try {
//       switch (msg.event) {
//         case 'start':
//           this.onStart(msg);
//           break;

//         case 'media':
//           this.onMedia(msg);
//           break;

//         case 'stop':
//           this.destroy();
//           break;

//         case 'mark':
//           break;
//       }
//     } catch (err) {
//       logger.error('[Session]', { error: err.message });
//     }
//   }

//   onStart(msg) {
//     this.streamSid = msg.streamSid || null;
//     this.callSid = msg.start?.customParameters?.callSid || null;
//     this.phone = msg.start?.customParameters?.from || null;

//     logger.info('[Session] started', {
//       callSid: this.callSid,
//       streamSid: this.streamSid,
//     });

//     this.connectRealtime();
//   }

//   onMedia(msg) {
//     if (
//       !this.ready ||
//       !this.realtimeWs ||
//       this.realtimeWs.readyState !== WebSocket.OPEN
//     ) {
//       return;
//     }

//     const payload = msg.media?.payload;
//     if (!payload) return;

//     this.sendRealtime({
//       type: 'input_audio_buffer.append',
//       audio: payload,
//     });
//   }

//   // ─────────────────────────────────────────────
//   // Realtime Connection
//   // ─────────────────────────────────────────────

//   connectRealtime() {
//     const url =
//       `wss://api.openai.com/v1/realtime?model=${config.openai.realtimeModel}`;

//     this.realtimeWs = new WebSocket(url, {
//       headers: {
//         Authorization: `Bearer ${config.openai.apiKey}`,
//       },
//     });

//     this.realtimeWs.on('open', () => this.onRealtimeOpen());

//     this.realtimeWs.on('message', (raw) =>
//       this.onRealtimeMessage(raw)
//     );

//     this.realtimeWs.on('close', () => {
//       logger.info('[Realtime] closed');
//       this.ready = false;
//       this.unlock();
//     });

//     this.realtimeWs.on('error', (err) => {
//       logger.error('[Realtime Socket]', {
//         error: err.message,
//       });
//       this.unlock();
//     });
//   }

//   onRealtimeOpen() {
//     logger.info('[Realtime] connected');

//         this.sendRealtime({
//           type: 'session.update',
//           session: {
//             voice: config.openai.voice,

//             input_audio_format: 'g711_ulaw',
//             output_audio_format: 'g711_ulaw',

//             input_audio_transcription: {
//               model: 'gpt-4o-mini-transcribe',
//             },

//             turn_detection: {
//               type: 'server_vad',
//               create_response: false,
//             },

//             instructions: `
//     You are only the speech engine.
//     Never answer user questions.
//     Never create autonomous replies.
//     Only speak backend text clearly and naturally.
//             `,
//           },
//         });
//     this.sendRealtime({
//       type: 'session.update',
//       session: {
//         // 🔥 REQUIRED IN GA API
//         type: 'realtime',

//         voice: config.openai.voice,

//         input_audio_format: 'g711_ulaw',
//         output_audio_format: 'g711_ulaw',

//         input_audio_transcription: {
//           model: 'gpt-4o-mini-transcribe',
//         },

//         turn_detection: {
//           type: 'server_vad',
//           create_response: false,
//         },

//         tool_choice: 'none',

//         instructions: `
// You are NOT an assistant.

// You must NEVER:
// - answer questions
// - generate replies
// - respond yourself

// You ONLY:
// - transcribe incoming speech
// - speak text explicitly sent by backend

// Wait for backend instructions.
// `,
//       },
//     });


// //   this.sendRealtime({
// //   type: 'session.update',
// //   session: {
// //     type: 'realtime',

// //     input_audio_format: 'g711_ulaw',
// //     output_audio_format: 'g711_ulaw',

// //     input_audio_transcription: {
// //       model: 'gpt-4o-mini-transcribe',
// //     },

// //     turn_detection: {
// //       type: 'server_vad',
// //       create_response: false,
// //     },

// //     instructions: `
// // You are NOT an assistant.

// // You must NEVER:
// // - answer questions
// // - generate replies

// // You ONLY:
// // - transcribe incoming speech
// // - speak text explicitly sent by backend
// // `,
// //   },
// // });
//     this.ready = true;
//   }

//   // ─────────────────────────────────────────────
//   // Realtime Events
//   // ─────────────────────────────────────────────

//   async onRealtimeMessage(raw) {
//     let msg;

//     try {
//       msg = JSON.parse(raw.toString());
//     } catch {
//       return;
//     }

//     const noisy = [
//       'response.audio.delta',
//       'conversation.item.input_audio_transcription.delta',
//       'input_audio_buffer.appended',
//     ];

//     if (msg.type === 'error') {
//       logger.error('[Realtime Error]', msg);
//       this.unlock();
//       return;
//     }

//     if (!noisy.includes(msg.type)) {
//       logger.info('[Realtime]', { type: msg.type });
//     }

//     try {
//       switch (msg.type) {
//         // user interrupts assistant
//         case 'input_audio_buffer.speech_started':
//           this.handleUserInterrupt();
//           break;

//         // final transcript
//         case 'conversation.item.input_audio_transcription.completed':
//           await this.handleTranscript(
//             msg.transcript || ''
//           );
//           break;

//         // failed transcript
//         case 'conversation.item.input_audio_transcription.failed':
//           this.unlock();
//           break;

//         case 'response.text.done':
//           this.textDone = true;

//           // wait a bit to see if audio comes
//           setTimeout(() => {
//             if (!this.speaking) {
//               logger.warn('[Audio Missing] forcing retry');
//               this.retryAudio();
//             }
//           }, 250);
//           break;

//         // audio chunk
//         case 'response.audio.delta':
//           this.speaking = true;
//           this.audioStarted = true;
//           this.lastAudioAt = Date.now();
//           this.sendTwilioAudio(msg.delta);
//           break;

//         // audio finished
//         case 'response.audio.done':
//           this.finishResponse();
//           break;

//         // generic response finished
//         case 'response.done':
//         case 'response.completed':
//         case 'response.cancelled':
//           this.finishResponse();
//           break;
//       }
//     } catch (err) {
//       logger.error('[Realtime Event]', {
//         error: err.message,
//       });
//       this.unlock();
//     }
//   }

//   // ─────────────────────────────────────────────
//   // Interrupt Handling
//   // ─────────────────────────────────────────────

//   // handleUserInterrupt() {
//   //   if (this.speaking) {
//   //     logger.info('[Interrupt] caller spoke');

//   //     this.clearTwilioAudio();

//   //     this.sendRealtime({
//   //       type: 'response.cancel',
//   //     });

//   //     this.speaking = false;
//   //     this.unlock();
//   //   }
//   // }

//   handleUserInterrupt() {
//     // 🔥 ENV CONTROL
//     if (!config.call.interruptEnabled) return;

//     if (this.speaking) {
//       logger.info('[Interrupt] caller spoke');

//       this.clearTwilioAudio();

//       this.sendRealtime({
//         type: 'response.cancel',
//       });

//       this.speaking = false;
//       this.unlock();
//     }
//   }

//   // ─────────────────────────────────────────────
//   // Transcript Flow
//   // ─────────────────────────────────────────────

//   async handleTranscript(text) {
//     text = (text || '').trim();

//     if (!text) return;

//     logger.info('[User]', {
//       transcript: text,
//     });

//     this.lastTranscript = text;

//     // if already processing, queue latest request
//     if (this.processing) {
//       this.pendingTranscript = text;

//       logger.info('[Queue] stored latest utterance');
//       return;
//     }

//     await this.processTranscript(text);
//   }

//   async processTranscript(text) {
//     this.processing = true;
//     this.startWatchdog();

//     try {
//       const reply = await runAgentTool({
//         threadId: this.callSid,
//         phone: this.phone,
//         text,
//       });

//       const safeReply =
//         (reply || '').trim() ||
//         "I'm sorry, could you repeat that?";

//       logger.info('[Assistant]', {
//         preview: safeReply.slice(0, 150),
//       });

//       await this.speak(safeReply);
//     } catch (err) {
//       logger.error('[Brain]', {
//         error: err.message,
//       });

//       await this.speak(
//         "I'm sorry, I had trouble processing that. Please say it again."
//       );
//     }
//   }


//   async speak(text) {
//     const cleanText = (text || '').trim();

//     if (!cleanText) {
//       this.finishResponse();
//       return;
//     }
//     this.audioStarted = false;
//     this.textDone = false;
//     this.lastSpoken = cleanText;

//     logger.info('[Speak]', {
//       preview: cleanText.slice(0, 150),
//     });

//     this.sendRealtime({
//       type: 'response.create',
//       response: {
//         conversation: 'none',
//         modalities: ['audio', 'text'],

//         instructions: `
// Read the following text EXACTLY as written.
// Do NOT modify, shorten, summarize, or paraphrase.
// Do NOT skip any words.

// You are a text-to-speech engine.

// STRICT RULES:
// - Speak EXACTLY the given text
// - Do NOT change wording
// - Do NOT summarize
// - Do NOT omit names
// - Do NOT rephrase
// - Do NOT improve grammar
// - Do NOT respond yourself

// Speak this EXACT text:
// "${cleanText}"
//       `,
//       },
//     });
//   }

// // async speak(text) {
// //   const cleanText = (text || '').trim();
// //   if (!cleanText) return;

// //   this.audioStarted = false;
// //   this.textDone = false;

// //   logger.info('[Speak]', {
// //     preview: cleanText.slice(0, 120),
// //   });

// //   this.sendRealtime({
// //     type: 'response.create',
// //     response: {
// //       conversation: 'none',

// //       modalities: ['audio', 'text'],

// //       audio: {
// //         voice: config.openai.voice
// //       },

// //       instructions: `
// // Speak EXACTLY this text.

// // "${cleanText}"
// //       `,
// //     },
// //   });
// // }


//   retryAudio() {
//     if (!this.lastSpoken) return;

//     logger.warn('[Retry Audio] re-triggering speech');

//     // force cancel any stuck response
//     this.sendRealtime({ type: 'response.cancel' });

//     setTimeout(() => {
//       this.sendRealtime({
//         type: 'response.create',
//         response: {
//           conversation: 'none',
//           modalities: ['audio', 'text'],

//           audio: {
//             voice: config.openai.voice,
//             format: 'g711_ulaw',
//           },
//           instructions: `
// Speak EXACTLY this text. Do not skip anything.

// "${this.lastSpoken}"
//         `,
//         },
//       });
//     }, 100);
//   }
//   // ─────────────────────────────────────────────
//   // Completion / Unlock
//   // ─────────────────────────────────────────────

//   finishResponse() {
//     this.speaking = false;
//     this.unlock();

//     // process queued utterance immediately
//     if (this.pendingTranscript) {
//       const next = this.pendingTranscript;
//       this.pendingTranscript = null;

//       logger.info('[Queue] processing queued utterance');

//       setTimeout(() => {
//         if (!this.destroyed) {
//           this.processTranscript(next);
//         }
//       }, 20);
//     }
//   }

//   unlock() {
//     this.processing = false;
//     this.clearWatchdog();
//   }

//   // ─────────────────────────────────────────────
//   // Watchdog (never deadlock)
//   // ─────────────────────────────────────────────

//   startWatchdog() {
//     this.clearWatchdog();

//     this.processingTimer = setTimeout(() => {
//       logger.warn('[Watchdog] forcing unlock');

//       this.finishResponse();
//     }, 20000); // 20 sec max lock
//   }

//   clearWatchdog() {
//     if (this.processingTimer) {
//       clearTimeout(this.processingTimer);
//       this.processingTimer = null;
//     }
//   }

//   // ─────────────────────────────────────────────
//   // Send Helpers
//   // ─────────────────────────────────────────────

//   sendRealtime(obj) {
//     if (
//       !this.realtimeWs ||
//       this.realtimeWs.readyState !== WebSocket.OPEN
//     ) {
//       return;
//     }

//     try {
//       this.realtimeWs.send(JSON.stringify(obj));
//     } catch (err) {
//       logger.error('[SendRealtime]', {
//         error: err.message,
//       });
//       this.unlock();
//     }
//   }

//   sendTwilioAudio(base64Mulaw) {
//     if (
//       !this.twilioWs ||
//       this.twilioWs.readyState !== WebSocket.OPEN
//     ) {
//       return;
//     }

//     try {
//       this.twilioWs.send(
//         JSON.stringify({
//           event: 'media',
//           streamSid: this.streamSid,
//           media: {
//             payload: base64Mulaw,
//           },
//         })
//       );
//     } catch (err) {
//       logger.error('[TwilioAudio]', {
//         error: err.message,
//       });
//       this.finishResponse();
//     }
//   }

//   clearTwilioAudio() {
//     if (
//       !this.twilioWs ||
//       this.twilioWs.readyState !== WebSocket.OPEN
//     ) {
//       return;
//     }

//     try {
//       this.twilioWs.send(
//         JSON.stringify({
//           event: 'clear',
//           streamSid: this.streamSid,
//         })
//       );
//     } catch { }
//   }

//   // ─────────────────────────────────────────────
//   // Cleanup
//   // ─────────────────────────────────────────────

//   destroy() {
//     if (this.destroyed) return;

//     this.destroyed = true;

//     this.clearWatchdog();

//     try {
//       this.realtimeWs?.close();
//     } catch { }

//     this.unlock();

//     logger.info('[Session] destroyed');
//   }
// }

///***********************************************************************************************8 */
// // src/services/callSession.js
// // V8 ULTRA STABLE

// import WebSocket from 'ws';
// import config from '../config/index.js';
// import logger from '../utils/logger.js';
// import { runAgentTool } from './agentService.js';

// export class CallSession {
//   constructor(twilioWs) {
//     this.twilioWs = twilioWs;

//     this.streamSid = null;
//     this.callSid = null;
//     this.phone = null;

//     this.realtimeWs = null;
//     this.ready = false;
//     this.destroyed = false;

//     this.processing = false;
//     this.speaking = false;

//     this.pendingTranscript = null;
//     this.lastTranscript = '';
//     this.lastSpoken = '';

//     this.audioStarted = false;
//     this.textDone = false;

//     this.processingTimer = null;

//     logger.info('[Session] created');
//   }

//   handleTwilioMessage(msg) {
//     if (this.destroyed) return;

//     try {
//       switch (msg.event) {
//         case 'start':
//           this.onStart(msg);
//           break;

//         case 'media':
//           this.onMedia(msg);
//           break;

//         case 'stop':
//           this.destroy();
//           break;
//       }
//     } catch (err) {
//       logger.error('[Session]', {
//         error: err.message,
//       });
//     }
//   }

//   onStart(msg) {
//     this.streamSid = msg.streamSid;
//     this.callSid =
//       msg.start?.customParameters?.callSid;

//     this.phone =
//       msg.start?.customParameters?.from;

//     logger.info('[Session] started', {
//       callSid: this.callSid,
//       streamSid: this.streamSid,
//     });

//     this.connectRealtime();
//   }

//   onMedia(msg) {
//     if (
//       !this.ready ||
//       !this.realtimeWs ||
//       this.realtimeWs.readyState !== WebSocket.OPEN
//     ) {
//       return;
//     }

//     const payload = msg.media?.payload;

//     if (!payload) return;

//     this.sendRealtime({
//       type: 'input_audio_buffer.append',
//       audio: payload,
//     });
//   }

//   connectRealtime() {

//     const url =
//       `wss://api.openai.com/v1/realtime?model=${config.openai.realtimeModel}`;

//     this.realtimeWs = new WebSocket(
//       url,
//       {
//         headers: {
//           Authorization:
//             `Bearer ${config.openai.apiKey}`,
//         }
//       }
//     );

//     this.realtimeWs.on(
//       'open',
//       ()=>this.onRealtimeOpen()
//     );

//     this.realtimeWs.on(
//       'message',
//       (raw)=>this.onRealtimeMessage(raw)
//     );

//     this.realtimeWs.on(
//       'close',
//       ()=>{
//         logger.info('[Realtime] closed');
//         this.ready=false;
//         this.unlock();
//       }
//     );

//     this.realtimeWs.on(
//       'error',
//       err=>{
//         logger.error(
//           '[Realtime Socket]',
//           {error:err.message}
//         );

//         this.unlock();
//       }
//     );
//   }

// //   onRealtimeOpen() {

// //     logger.info(
// //       '[Realtime] connected'
// //     );

// //     this.sendRealtime({
// //       type:'session.update',
// //       session:{

// //         type:'realtime',

// //         input_audio_transcription:{
// //           model:'gpt-4o-mini-transcribe'
// //         },

// //         turn_detection:{
// //           type:'server_vad',
// //           create_response:false
// //         },

// //         instructions:`
// // You are NOT an assistant.

// // Never answer users.

// // Never create responses.

// // Only:
// // - transcribe incoming speech
// // - speak backend text
// // `
// //       }
// //     });

// //     this.ready=true;
// //   }
// // onRealtimeOpen() {
// //   logger.info('[Realtime] connected');

// //   this.sendRealtime({
// //     type: 'session.update',
// //     session: {
// //       type: 'realtime',

// //       instructions: `
// // You are NOT an assistant.

// // Never answer users.
// // Never generate replies.

// // Only speak text explicitly provided by backend.
// // `
// //     }
// //   });

// //   this.ready = true;
// // }
// onRealtimeOpen() {

//     logger.info('[Realtime] connected');

//     this.sendRealtime({
//         type: 'session.update',
//         session: {

//             type: 'realtime',

//             audio: {
//                 input: {
//                     transcription: {
//                         model: 'gpt-4o-mini-transcribe'
//                     },

//                     turn_detection: {
//                         type: 'server_vad'
//                     }
//                 }
//             },

//             instructions: `
// You are NOT an assistant.

// Never answer users.
// Never generate responses.

// Only:
// - transcribe speech
// - speak backend text exactly
// `
//         }
//     });

//     this.ready=true;
// }
//  async onRealtimeMessage(raw){

//     let msg;

//     try{
//       msg=JSON.parse(raw.toString());
//     }
//     catch{
//       return;
//     }

//     if(
//       msg.type==="error"
//     ){
//       logger.error(
//         '[Realtime Error]',
//         msg
//       );

//       this.unlock();

//       return;
//     }

//     const noisy=[
//       'response.audio.delta',
//       'conversation.item.input_audio_transcription.delta'
//     ];

//     if(
//       !noisy.includes(
//         msg.type
//       )
//     ){
//       logger.info(
//         '[Realtime]',
//         {type:msg.type}
//       );
//     }

//     switch(msg.type){

//       case 'input_audio_buffer.speech_started':

//         this.handleUserInterrupt();

//         break;

//       case 'conversation.item.input_audio_transcription.completed':

//         await this.handleTranscript(
//           msg.transcript||''
//         );

//         break;

//       case 'response.audio.delta':

//         this.audioStarted=true;
//         this.speaking=true;

//         this.sendTwilioAudio(
//           msg.delta
//         );

//         break;

//       case 'response.audio.done':

//         this.finishResponse();

//         break;

//       case 'response.text.done':

//         this.textDone=true;

//         setTimeout(()=>{

//           if(
//             this.textDone &&
//             !this.audioStarted
//           ){
//             this.retryAudio();
//           }

//         },300);

//         break;
//     }
//   }

//   handleUserInterrupt(){

//     if(
//       !config.call.interruptEnabled
//     ) return;

//     if(
//       this.speaking
//     ){

//       logger.info(
//         '[Interrupt]'
//       );

//       this.clearTwilioAudio();

//       this.sendRealtime({
//         type:'response.cancel'
//       });

//       this.speaking=false;

//       this.unlock();
//     }
//   }

//   async handleTranscript(text){

//     text=text.trim();

//     if(!text) return;

//     logger.info(
//       '[User]',
//       {transcript:text}
//     );

//     if(
//       this.processing
//     ){

//       this.pendingTranscript=text;

//       return;
//     }

//     await this.processTranscript(
//       text
//     );
//   }

//   async processTranscript(text){

//     this.processing=true;

//     this.startWatchdog();

//     try{

//       const reply=
//       await runAgentTool({

//         threadId:
//         this.callSid,

//         phone:
//         this.phone,

//         text

//       });

//       const safeReply=
//       reply?.trim()
//       ||
//       "Sorry, please repeat.";

//       logger.info(
//         '[Assistant]',
//         {
//           preview:
//           safeReply.slice(
//             0,
//             100
//           )
//         }
//       );

//       await this.speak(
//         safeReply
//       );

//     }
//     catch(err){

//       logger.error(
//         '[Brain]',
//         {
//           error:
//           err.message
//         }
//       );

//       await this.speak(
//         "Sorry, I had trouble understanding."
//       );
//     }
//   }

//   async speak(text){

//     const clean=
//     text.trim();

//     if(!clean){

//       this.finishResponse();

//       return;
//     }

//     this.audioStarted=false;
//     this.textDone=false;

//     this.lastSpoken=clean;

//     logger.info(
//       '[Speak]',
//       {
//         preview:
//         clean.slice(
//           0,
//           120
//         )
//       }
//     );

//     this.sendRealtime({

//       type:'response.create',

//       response:{

//         conversation:'none',

//         modalities:[
//           'audio',
//           'text'
//         ],

//         instructions:`
// Speak EXACTLY this text.

// Do not summarize.

// "${clean}"
// `
//       }
//     });

//   }

//   retryAudio(){

//     if(
//       !this.lastSpoken
//     ) return;

//     logger.warn(
//       '[Retry Audio]'
//     );

//     this.sendRealtime({
//       type:'response.cancel'
//     });

//     setTimeout(()=>{

//       this.sendRealtime({

//         type:'response.create',

//         response:{

//           conversation:'none',

//           modalities:[
//             'audio',
//             'text'
//           ],

//           instructions:`
// Speak EXACTLY:

// "${this.lastSpoken}"
// `
//         }
//       });

//     },150);
//   }

//   finishResponse(){

//     this.speaking=false;

//     this.unlock();

//     if(
//       this.pendingTranscript
//     ){

//       const next=
//       this.pendingTranscript;

//       this.pendingTranscript=
//       null;

//       setTimeout(
//         ()=>{

//         if(
//           !this.destroyed
//         ){

//           this.processTranscript(
//             next
//           );

//         }

//       },50);

//     }
//   }

//   unlock(){

//     this.processing=false;

//     this.clearWatchdog();
//   }

//   startWatchdog(){

//     this.clearWatchdog();

//     this.processingTimer=
//     setTimeout(()=>{

//       logger.warn(
//         '[Watchdog]'
//       );

//       this.finishResponse();

//     },20000);
//   }

//   clearWatchdog(){

//     if(
//       this.processingTimer
//     ){

//       clearTimeout(
//         this.processingTimer
//       );

//       this.processingTimer=null;
//     }
//   }

//   sendRealtime(obj){

//     if(
//       !this.realtimeWs ||
//       this.realtimeWs.readyState!==1
//     ) return;

//     this.realtimeWs.send(
//       JSON.stringify(obj)
//     );
//   }

//   sendTwilioAudio(payload){

//     if(
//       !this.twilioWs ||
//       this.twilioWs.readyState!==1
//     ) return;

//     this.twilioWs.send(
//       JSON.stringify({
//         event:'media',
//         streamSid:this.streamSid,
//         media:{
//           payload
//         }
//       })
//     );
//   }

//   clearTwilioAudio(){

//     this.twilioWs.send(
//       JSON.stringify({
//         event:'clear',
//         streamSid:this.streamSid
//       })
//     );
//   }

//   destroy(){

//     if(
//       this.destroyed
//     ) return;

//     this.destroyed=true;

//     this.clearWatchdog();

//     try{
//       this.realtimeWs?.close();
//     }catch{}

//     logger.info(
//       '[Session] destroyed'
//     );
//   }
// }
//**************************************************************************************************************** */
// src/services/callSession.js
// gemini

// src/services/callSession.js
// V7 NO DEADLOCK MODE
// Production Grade
// Twilio <-> OpenAI Realtime (STT + TTS) GA Compliant
// LangGraph Backend Brain
// Robust queueing + interruption + watchdog + recovery

import WebSocket from 'ws';
import config from '../config/index.js';
import logger from '../utils/logger.js';
import { runAgentTool } from './agentService.js';

export class CallSession {
  constructor(twilioWs) {
    this.twilioWs = twilioWs;

    this.streamSid = null;
    this.callSid = null;
    this.phone = null;

    this.realtimeWs = null;
    this.ready = false;
    this.destroyed = false;

    // state
    this.processing = false;
    this.speaking = false;
    this.pendingTranscript = null;
    this.lastTranscript = '';

    // timers
    this.processingTimer = null;
    this.lastAudioAt = 0;

    logger.info('[Session] created');
  }

  // ─────────────────────────────────────────────
  // Twilio Events
  // ─────────────────────────────────────────────

  handleTwilioMessage(msg) {
    if (this.destroyed) return;

    try {
      switch (msg.event) {
        case 'start':
          this.onStart(msg);
          break;

        case 'media':
          this.onMedia(msg);
          break;

        case 'stop':
          this.destroy();
          break;

        case 'mark':
          break;
      }
    } catch (err) {
      logger.error('[Session]', { error: err.message });
    }
  }

  onStart(msg) {
    this.streamSid = msg.streamSid || null;
    this.callSid = msg.start?.customParameters?.callSid || null;
    this.phone = msg.start?.customParameters?.from || null;

    logger.info('[Session] started', {
      callSid: this.callSid,
      streamSid: this.streamSid,
    });

    this.connectRealtime();
  }

  onMedia(msg) {
    if (
      !this.ready ||
      !this.realtimeWs ||
      this.realtimeWs.readyState !== WebSocket.OPEN
    ) {
      return;
    }

    const payload = msg.media?.payload;
    if (!payload) return;

    this.sendRealtime({
      type: 'input_audio_buffer.append',
      audio: payload,
    });
  }

  // ─────────────────────────────────────────────
  // Realtime Connection
  // ─────────────────────────────────────────────

  connectRealtime() {
    const url = `wss://api.openai.com/v1/realtime?model=${config.openai.realtimeModel}`;

    this.realtimeWs = new WebSocket(url, {
      headers: {
        Authorization: `Bearer ${config.openai.apiKey}`,
      },
    });

    this.realtimeWs.on('open', () => this.onRealtimeOpen());

    this.realtimeWs.on('message', (raw) =>
      this.onRealtimeMessage(raw)
    );

    this.realtimeWs.on('close', () => {
      logger.info('[Realtime] closed');
      this.ready = false;
      this.unlock();
    });

    this.realtimeWs.on('error', (err) => {
      logger.error('[Realtime Socket]', {
        error: err.message,
      });
      this.unlock();
    });
  }

  //   onRealtimeOpen() {
  //     logger.info('[Realtime] connected');

  //     this.sendRealtime({
  //       type: 'session.update',
  //       session: {
  //         // 🔥 REQUIRED in GA API
  //         type: 'realtime',

  //         // 🔥 Audio configs are now strictly nested
  //         audio: {
  //           input: {
  //             format: 'g711_ulaw',
  //             transcription: {
  //               model: 'gpt-4o-mini-transcribe',
  //             },
  //           },
  //           output: {
  //             format: 'g711_ulaw',
  //             voice: config.openai.voice,
  //           },
  //         },

  //         turn_detection: {
  //           type: 'server_vad',
  //           create_response: false,
  //         },

  //         tool_choice: 'none',

  //         instructions: `
  // You are NOT an assistant.

  // You must NEVER:
  // - answer questions
  // - generate replies
  // - respond yourself

  // You ONLY:
  // - transcribe incoming speech
  // - speak text explicitly sent by backend

  // Wait for backend instructions.
  // `,
  //       },
  //     });

  //     this.ready = true;
  //   }

  // ─────────────────────────────────────────────
  // Realtime Events
  // ─────────────────────────────────────────────

  onRealtimeOpen() {
    logger.info('[Realtime] connected');

    this.sendRealtime({
      type: 'session.update',
      session: {
        type: 'realtime',

        audio: {
          input: {
            // 🔥 FIX: Object format using MIME type 'audio/pcmu'
            format: {
              type: 'audio/pcmu'
            },
            transcription: {
              model: 'gpt-4o-mini-transcribe',
            },
            turn_detection: {
              type: 'server_vad',
              create_response: false,
            },
          },
          output: {
            // 🔥 FIX: Object format using MIME type 'audio/pcmu'
            format: {
              type: 'audio/pcmu'
            },
            voice: config.openai.voice,
          },
        },

        tool_choice: 'none',

        instructions: `
You are NOT an assistant.

You must NEVER:
- answer questions
- generate replies
- respond yourself

You ONLY:
- transcribe incoming speech
- speak text explicitly sent by backend

Wait for backend instructions.
`,
      },
    });

    this.ready = true;
  }


  async onRealtimeMessage(raw) {
    let msg;

    try {
      msg = JSON.parse(raw.toString());
    } catch {
      return;
    }

    const noisy = [
      'response.output_audio.delta',
      'conversation.item.input_audio_transcription.delta',
      'input_audio_buffer.appended',
    ];

    if (msg.type === 'error') {
      logger.error('[Realtime Error]', msg);
      this.unlock();
      return;
    }

    if (!noisy.includes(msg.type)) {
      logger.info('[Realtime]', { type: msg.type });
    }

    try {
      switch (msg.type) {
        case 'input_audio_buffer.speech_started':
          this.handleUserInterrupt();
          break;

        case 'conversation.item.input_audio_transcription.completed':
          await this.handleTranscript(msg.transcript || '');
          break;

        case 'conversation.item.input_audio_transcription.failed':
          this.unlock();
          break;

        case 'response.text.done':
          this.textDone = true;

          // wait a bit to see if audio comes
          setTimeout(() => {
            if (!this.speaking) {
              logger.warn('[Audio Missing] forcing retry');
              this.retryAudio();
            }
          }, 250);
          break;

        case 'response.output_audio.delta':
          this.speaking = true;
          this.audioStarted = true;
          this.lastAudioAt = Date.now();
          this.sendTwilioAudio(msg.delta);
          break;

        case 'response.output_audio.done':
        case 'response.done':
        case 'response.completed':
        case 'response.cancelled':
          this.finishResponse();
          break;
      }
    } catch (err) {
      logger.error('[Realtime Event]', {
        error: err.message,
      });
      this.unlock();
    }
  }

  // ─────────────────────────────────────────────
  // Interrupt Handling
  // ─────────────────────────────────────────────

  handleUserInterrupt() {
    if (!config.call.interruptEnabled) return;

    if (this.speaking) {
      logger.info('[Interrupt] caller spoke');

      this.clearTwilioAudio();

      this.sendRealtime({
        type: 'response.cancel',
      });

      this.speaking = false;
      this.unlock();
    }
  }

  // ─────────────────────────────────────────────
  // Transcript Flow
  // ─────────────────────────────────────────────

  async handleTranscript(text) {
    text = (text || '').trim();

    if (!text) return;

    logger.info('[User]', {
      transcript: text,
    });

    this.lastTranscript = text;

    // if already processing, queue latest request
    if (this.processing) {
      this.pendingTranscript = text;
      logger.info('[Queue] stored latest utterance');
      return;
    }

    await this.processTranscript(text);
  }

  async processTranscript(text) {
    this.processing = true;
    this.startWatchdog();

    try {
      const reply = await runAgentTool({
        threadId: this.callSid,
        phone: this.phone,
        text,
      });

      const safeReply =
        (reply || '').trim() ||
        "I'm sorry, could you repeat that?";

      logger.info('[Assistant]', {
        preview: safeReply.slice(0, 150),
      });

      await this.speak(safeReply);
    } catch (err) {
      logger.error('[Brain]', {
        error: err.message,
      });

      await this.speak(
        "I'm sorry, I had trouble processing that. Please say it again."
      );
    }
  }

  async speak(text) {
    const cleanText = (text || '').trim();

    if (!cleanText) {
      this.finishResponse();
      return;
    }

    this.audioStarted = false;
    this.textDone = false;
    this.lastSpoken = cleanText;

    logger.info('[Speak]', {
      preview: cleanText.slice(0, 150),
    });

    //     this.sendRealtime({
    //       type: 'response.create',
    //       response: {
    //         conversation: 'none',
    //         modalities: ['audio', 'text'],

    //         instructions: `
    // Read the following text EXACTLY as written.
    // Do NOT modify, shorten, summarize, or paraphrase.
    // Do NOT skip any words.

    // You are a text-to-speech engine.

    // STRICT RULES:
    // - Speak EXACTLY the given text
    // - Do NOT change wording
    // - Do NOT summarize
    // - Do NOT omit names
    // - Do NOT rephrase
    // - Do NOT improve grammar
    // - Do NOT respond yourself

    // Speak this EXACT text:
    // "${cleanText}"
    //       `,
    //       },
    //     });
    this.sendRealtime({
      type: 'response.create',
      response: {
        instructions: `
Read the following text EXACTLY as written.
Do NOT modify, shorten, summarize, or paraphrase.
Do NOT skip any words.

You are a text-to-speech engine.

STRICT RULES:
- Speak EXACTLY the given text
- Do NOT change wording
- Do NOT summarize
- Do NOT omit names
- Do NOT rephrase
- Do NOT improve grammar
- Do NOT respond yourself

Speak this EXACT text:
"${cleanText}"
      `,
      },
    });

  }

  //   retryAudio() {
  //     if (!this.lastSpoken) return;

  //     logger.warn('[Retry Audio] re-triggering speech');

  //     // force cancel any stuck response
  //     this.sendRealtime({ type: 'response.cancel' });

  //     setTimeout(() => {
  //       this.sendRealtime({
  //         type: 'response.create',
  //         response: {
  //           conversation: 'none',
  //           modalities: ['audio', 'text'],

  //           // 🔥 Nested in GA for override configs
  //           audio: {
  //             output: {
  //               voice: config.openai.voice,
  //               format: 'g711_ulaw',
  //             },
  //           },

  //           instructions: `
  // Speak EXACTLY this text. Do not skip anything.

  // "${this.lastSpoken}"
  //         `,
  //         },
  //       });
  //     }, 100);
  //   }

  // ─────────────────────────────────────────────
  // Completion / Unlock
  // ─────────────────────────────────────────────
  retryAudio() {
    if (!this.lastSpoken) return;

    logger.warn('[Retry Audio] re-triggering speech');

    // force cancel any stuck response
    this.sendRealtime({ type: 'response.cancel' });

    setTimeout(() => {
      //       this.sendRealtime({
      //         type: 'response.create',
      //         response: {
      //           conversation: 'none',
      //           modalities: ['audio', 'text'],

      //           // 🔥 GA Nested Audio Config
      //           audio: {
      //             output: {
      //               voice: config.openai.voice,
      //               format: { 
      //                 type: 'audio/pcmu' // 🔥 Updated to object format
      //               } 
      //             },
      //           },

      //           instructions: `
      // Speak EXACTLY this text. Do not skip anything.

      // "${this.lastSpoken}"
      //         `,
      //         },
      //       });
      this.sendRealtime({
        type: 'response.create',
        response: {
          // 🔥 Removed modalities and conversation
          audio: {
            output: {
              voice: config.openai.voice,
              format: { type: 'audio/pcmu' }
            }
          },
          instructions: `
Speak EXACTLY this text. Do not skip anything.

"${this.lastSpoken}"
        `,
        },
      });

    }, 100);
  }

  finishResponse() {
    this.speaking = false;
    this.unlock();

    // process queued utterance immediately
    if (this.pendingTranscript) {
      const next = this.pendingTranscript;
      this.pendingTranscript = null;

      logger.info('[Queue] processing queued utterance');

      setTimeout(() => {
        if (!this.destroyed) {
          this.processTranscript(next);
        }
      }, 20);
    }
  }

  unlock() {
    this.processing = false;
    this.clearWatchdog();
  }

  // ─────────────────────────────────────────────
  // Watchdog (never deadlock)
  // ─────────────────────────────────────────────

  startWatchdog() {
    this.clearWatchdog();

    this.processingTimer = setTimeout(() => {
      logger.warn('[Watchdog] forcing unlock');
      this.finishResponse();
    }, 20000); // 20 sec max lock
  }

  clearWatchdog() {
    if (this.processingTimer) {
      clearTimeout(this.processingTimer);
      this.processingTimer = null;
    }
  }

  // ─────────────────────────────────────────────
  // Send Helpers
  // ─────────────────────────────────────────────

  sendRealtime(obj) {
    if (
      !this.realtimeWs ||
      this.realtimeWs.readyState !== WebSocket.OPEN
    ) {
      return;
    }

    try {
      this.realtimeWs.send(JSON.stringify(obj));
    } catch (err) {
      logger.error('[SendRealtime]', {
        error: err.message,
      });
      this.unlock();
    }
  }

  sendTwilioAudio(base64Mulaw) {
    if (
      !this.twilioWs ||
      this.twilioWs.readyState !== WebSocket.OPEN
    ) {
      return;
    }

    try {
      this.twilioWs.send(
        JSON.stringify({
          event: 'media',
          streamSid: this.streamSid,
          media: {
            payload: base64Mulaw,
          },
        })
      );
    } catch (err) {
      logger.error('[TwilioAudio]', {
        error: err.message,
      });
      this.finishResponse();
    }
  }

  clearTwilioAudio() {
    if (
      !this.twilioWs ||
      this.twilioWs.readyState !== WebSocket.OPEN
    ) {
      return;
    }

    try {
      this.twilioWs.send(
        JSON.stringify({
          event: 'clear',
          streamSid: this.streamSid,
        })
      );
    } catch { }
  }

  // ─────────────────────────────────────────────
  // Cleanup
  // ─────────────────────────────────────────────

  destroy() {
    if (this.destroyed) return;

    this.destroyed = true;
    this.clearWatchdog();

    try {
      this.realtimeWs?.close();
    } catch { }

    this.unlock();

    logger.info('[Session] destroyed');
  }
}

