
// /**Working v4 latency 1s - 4s 
//  * speechService.js
//  *
//  * STT: mulaw 8kHz Buffer → WAV → Whisper → transcript text
//  * TTS: text → OpenAI TTS (mp3) → ffmpeg → mulaw 8kHz frames for Twilio
//  *
//  * WHY FFMPEG FOR TTS:
//  *   Twilio Media Streams require exactly: mulaw (G.711 μ-law), 8kHz, mono.
//  *   Any deviation — wrong sample rate, wrong encoding, wrong bit depth —
//  *   produces noise/distortion at the caller's end.
//  *   Pure-JS resampling introduces aliasing artifacts on speech fricatives.
//  *   ffmpeg handles this correctly with a proper anti-aliasing filter and
//  *   libmp3lame/mulaw encoder.
//  *
//  * FFMPEG COMMAND (TTS path):
//  *   ffmpeg -i pipe:0          ← mp3 from OpenAI TTS piped in
//  *     -ar 8000                ← resample to 8kHz (with sinc filter)
//  *     -ac 1                   ← mono
//  *     -acodec pcm_mulaw       ← G.711 μ-law encoding
//  *     -f mulaw                ← raw mulaw output (no container)
//  *     pipe:1                  ← output to stdout
//  *
//  * FFMPEG COMMAND (STT path, mulaw → WAV for Whisper):
//  *   ffmpeg -f mulaw -ar 8000 -ac 1 -i pipe:0
//  *     -f wav pipe:1
//  */

// import OpenAI        from 'openai';
// import { spawn }     from 'child_process';
// import { Readable }  from 'stream';
// import config        from '../config/index.js';
// import logger        from '../utils/logger.js';

// const openai = new OpenAI({ apiKey: config.openai.apiKey });

// // 160 bytes = 20ms of mulaw at 8kHz mono (Twilio's expected frame size)
// const TWILIO_FRAME_BYTES = 160;

// // ─────────────────────────────────────────────────────────────────────────────
// // Helpers
// // ─────────────────────────────────────────────────────────────────────────────

// /**
//  * Run an ffmpeg command, pipe inputBuf → stdin, collect stdout.
//  * @param {string[]} args    ffmpeg CLI arguments (without 'ffmpeg')
//  * @param {Buffer}   inputBuf  Data to pipe into stdin
//  * @returns {Promise<Buffer>}  stdout data
//  */
// function ffmpegConvert(args, inputBuf) {
//   return new Promise((resolve, reject) => {
//     const ff = spawn('ffmpeg', ['-loglevel', 'error', ...args]);

//     const stdoutChunks = [];
//     const stderrChunks = [];

//     ff.stdout.on('data', (d) => stdoutChunks.push(d));
//     ff.stderr.on('data', (d) => stderrChunks.push(d));

//     ff.on('close', (code) => {
//       if (code !== 0) {
//         const errMsg = Buffer.concat(stderrChunks).toString('utf8').trim();
//         reject(new Error(`ffmpeg exited ${code}: ${errMsg}`));
//       } else {
//         resolve(Buffer.concat(stdoutChunks));
//       }
//     });

//     ff.on('error', (err) => {
//       if (err.code === 'ENOENT') {
//         reject(new Error('ffmpeg not found — install it: https://ffmpeg.org/download.html'));
//       } else {
//         reject(err);
//       }
//     });

//     // Write input and close stdin so ffmpeg knows input is complete
//     ff.stdin.write(inputBuf);
//     ff.stdin.end();
//   });
// }

// /**
//  * Split a raw mulaw buffer into 160-byte Twilio frames.
//  * Pad the last frame with 0xFF (G.711 μ-law silence = 0xFF).
//  */
// function toTwilioFrames(mulawBuf) {
//   const SILENCE = 0xFF;
//   const frames  = [];
//   for (let i = 0; i < mulawBuf.length; i += TWILIO_FRAME_BYTES) {
//     const frame = Buffer.alloc(TWILIO_FRAME_BYTES, SILENCE);
//     mulawBuf.copy(frame, 0, i, Math.min(i + TWILIO_FRAME_BYTES, mulawBuf.length));
//     frames.push(frame);
//   }
//   return frames;
// }

// // ─────────────────────────────────────────────────────────────────────────────
// // STT — Whisper transcription
// // ─────────────────────────────────────────────────────────────────────────────

// /**
//  * Convert raw mulaw 8kHz buffer → WAV via ffmpeg → send to Whisper.
//  * @param {Buffer} mulawBuf  Raw μ-law 8kHz mono bytes from Twilio
//  * @returns {Promise<string>} Transcript text (empty on failure/silence)
//  */
// export async function transcribe(mulawBuf) {
//   const durationMs = Math.round((mulawBuf.length / 8000) * 1000);
//   logger.debug('[Speech/STT] Converting mulaw → WAV via ffmpeg', {
//     mulawBytes: mulawBuf.length, durationMs,
//   });

//   let wavBuf;
//   try {
//     // Convert raw mulaw → WAV container so Whisper accepts it
//     wavBuf = await ffmpegConvert([
//       '-f',    'mulaw',   // input format
//       '-ar',   '8000',    // input sample rate
//       '-ac',   '1',       // input channels
//       '-i',    'pipe:0',  // input from stdin
//       '-f',    'wav',     // output format
//       'pipe:1',           // output to stdout
//     ], mulawBuf);
//   } catch (err) {
//     logger.error('[Speech/STT] ffmpeg WAV conversion failed', { error: err.message });
//     return '';
//   }

//   logger.debug('[Speech/STT] Sending to Whisper', { wavBytes: wavBuf.length });

//   try {
//     const file   = new File([wavBuf], 'audio.wav', { type: 'audio/wav' });
//     const result = await openai.audio.transcriptions.create({
//       file,
//       model:       'whisper-1',
//       language:    config.openai.language || undefined,
//       temperature: 0,
//     });

//     const text = (result.text ?? '').trim();
//     if (text) logger.info('[Speech/STT] 🎤 Transcript', { text });
//     return text;
//   } catch (err) {
//     logger.error('[Speech/STT] Whisper error', { error: err.message });
//     return '';
//   }
// }

// // ─────────────────────────────────────────────────────────────────────────────
// // TTS — OpenAI speech synthesis → mulaw frames
// // ─────────────────────────────────────────────────────────────────────────────

// /**
//  * Synthesise text to Twilio-compatible μ-law frames via ffmpeg.
//  *
//  * Pipeline:
//  *   OpenAI TTS → mp3 buffer
//  *   ffmpeg: mp3 → resample 8kHz → mono → pcm_mulaw → raw mulaw
//  *   Split into 160-byte frames
//  *
//  * @param {string}   text
//  * @returns {Promise<Buffer[]>}  160-byte μ-law frames (20ms each)
//  */
// export async function synthesize(text) {
//   if (!text?.trim()) return [];

//   logger.debug('[Speech/TTS] Request', { chars: text.length, preview: text.slice(0, 80) });

//   // Step 1: OpenAI TTS → mp3
//   let mp3Buf;
//   try {
//     const response = await openai.audio.speech.create({
//       model:           config.openai.ttsModel || 'tts-1',
//       voice:           config.openai.voice    || 'alloy',
//       input:           text,
//       response_format: 'mp3',   // mp3 — ffmpeg handles it perfectly
//     });

//     const rawChunks = [];
//     for await (const chunk of response.body) {
//       rawChunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
//     }
//     mp3Buf = Buffer.concat(rawChunks);

//     logger.debug('[Speech/TTS] MP3 received', { mp3Bytes: mp3Buf.length });
//   } catch (err) {
//     logger.error('[Speech/TTS] OpenAI TTS error', { error: err.message });
//     return [];
//   }

//   // Step 2: ffmpeg mp3 → mulaw 8kHz mono (raw)
//   let mulawBuf;
//   try {
//     mulawBuf = await ffmpegConvert([
//       '-i',      'pipe:0',    // input: mp3 from stdin
//       '-ar',     '8000',      // resample to 8kHz (ffmpeg uses sinc filter)
//       '-ac',     '1',         // force mono
//       '-acodec', 'pcm_mulaw', // G.711 μ-law encoder
//       '-f',      'mulaw',     // raw mulaw output (no WAV container)
//       'pipe:1',               // output to stdout
//     ], mp3Buf);

//     logger.debug('[Speech/TTS] ffmpeg mulaw output', { mulawBytes: mulawBuf.length });
//   } catch (err) {
//     logger.error('[Speech/TTS] ffmpeg mulaw conversion failed', { error: err.message });
//     return [];
//   }

//   if (!mulawBuf.length) {
//     logger.warn('[Speech/TTS] ffmpeg produced empty output');
//     return [];
//   }

//   // Step 3: split into 20ms Twilio frames
//   const frames = toTwilioFrames(mulawBuf);

//   logger.info('[Speech/TTS] 🔊 TTS done', {
//     frames:     frames.length,
//     durationMs: frames.length * 20,
//   });

//   return frames;
// }

// **********************************************************************************************************
// open ai 


// import OpenAI from 'openai';
// import { spawn } from 'child_process';
// import config from '../config/index.js';
// import logger from '../utils/logger.js';

// const openai = new OpenAI({
//   apiKey: config.openai.apiKey,
// });

// const TWILIO_FRAME_BYTES = 160; // 20ms @ 8kHz μ-law

// // ─────────────────────────────────────────────
// // Helpers
// // ─────────────────────────────────────────────

// function ffmpegConvert(args, inputBuf) {
//   return new Promise((resolve, reject) => {
//     const ff = spawn('ffmpeg', ['-loglevel', 'error', ...args]);

//     const out = [];
//     const err = [];

//     ff.stdout.on('data', (d) => out.push(d));
//     ff.stderr.on('data', (d) => err.push(d));

//     ff.on('close', (code) => {
//       if (code !== 0) {
//         return reject(
//           new Error(Buffer.concat(err).toString('utf8') || `ffmpeg exit ${code}`)
//         );
//       }

//       resolve(Buffer.concat(out));
//     });

//     ff.on('error', reject);

//     ff.stdin.write(inputBuf);
//     ff.stdin.end();
//   });
// }

// function toTwilioFrames(buf) {
//   const frames = [];

//   for (let i = 0; i < buf.length; i += TWILIO_FRAME_BYTES) {
//     const frame = Buffer.alloc(TWILIO_FRAME_BYTES, 0xff); // silence pad
//     buf.copy(frame, 0, i, Math.min(i + TWILIO_FRAME_BYTES, buf.length));
//     frames.push(frame);
//   }

//   return frames;
// }

// // ─────────────────────────────────────────────
// // STT
// // ─────────────────────────────────────────────

// export async function transcribe(mulawBuf) {
//   try {
//     const wavBuf = await ffmpegConvert(
//       [
//         '-f', 'mulaw',
//         '-ar', '8000',
//         '-ac', '1',
//         '-i', 'pipe:0',
//         '-f', 'wav',
//         'pipe:1',
//       ],
//       mulawBuf
//     );

//     const file = new File([wavBuf], 'audio.wav', {
//       type: 'audio/wav',
//     });

//     const result = await openai.audio.transcriptions.create({
//       file,
//       model: 'whisper-1',
//       language: config.openai.language || undefined,
//       temperature: 0,
//     });

//     const text = (result.text || '').trim();

//     if (text) {
//       logger.info('[STT]', { text });
//     }

//     return text;
//   } catch (err) {
//     logger.error('[STT] failed', { error: err.message });
//     return '';
//   }
// }

// // ─────────────────────────────────────────────
// // Legacy full TTS (optional)
// // ─────────────────────────────────────────────

// export async function synthesize(text) {
//   const chunks = [];

//   for await (const frame of synthesizeText(text)) {
//     chunks.push(frame);
//   }

//   return chunks;
// }

// // ─────────────────────────────────────────────
// // NEW: text → streamed frames
// // ─────────────────────────────────────────────

// export async function* synthesizeText(text) {
//   if (!text?.trim()) return;

//   try {
//     const response = await openai.audio.speech.create({
//       model: config.openai.ttsModel || 'tts-1',
//       voice: config.openai.voice || 'alloy',
//       input: text,
//       response_format: 'mp3',
//     });

//     const mp3 = [];

//     for await (const c of response.body) {
//       mp3.push(Buffer.isBuffer(c) ? c : Buffer.from(c));
//     }

//     const mp3Buf = Buffer.concat(mp3);

//     const mulawBuf = await ffmpegConvert(
//       [
//         '-i', 'pipe:0',
//         '-ar', '8000',
//         '-ac', '1',
//         '-acodec', 'pcm_mulaw',
//         '-f', 'mulaw',
//         'pipe:1',
//       ],
//       mp3Buf
//     );

//     const frames = toTwilioFrames(mulawBuf);

//     for (const frame of frames) {
//       yield frame;
//     }
//   } catch (err) {
//     logger.error('[TTS] failed', { error: err.message });
//   }
// }

// // ─────────────────────────────────────────────
// // NEW: stream text chunks from graph.stream()
// // into spoken audio immediately
// // ─────────────────────────────────────────────

// export async function* synthesizeStream(textIterator) {
//   let buffer = '';

//   for await (const chunk of textIterator) {
//     buffer += chunk;

//     // speak on punctuation / sentence boundary
//     if (!/[.!?]\s*$/.test(buffer) && buffer.length < 80) {
//       continue;
//     }

//     const speak = buffer.trim();
//     buffer = '';

//     for await (const frame of synthesizeText(speak)) {
//       yield frame;
//     }
//   }

//   if (buffer.trim()) {
//     for await (const frame of synthesizeText(buffer.trim())) {
//       yield frame;
//     }
//   }
// }

// ************************************************************************************************************
// open ai v2

// src/services/speechService.js

// import OpenAI from 'openai';
// import { spawn } from 'child_process';
// import config from '../config/index.js';
// import logger from '../utils/logger.js';

// const openai = new OpenAI({
//   apiKey: config.openai.apiKey,
// });

// const TWILIO_FRAME_BYTES = 160; // 20ms @ 8kHz μ-law

// // ─────────────────────────────────────────────
// // Helpers
// // ─────────────────────────────────────────────

// function ffmpegConvert(args, inputBuf) {
//   return new Promise((resolve, reject) => {
//     const ff = spawn('ffmpeg', ['-loglevel', 'error', ...args]);

//     const out = [];
//     const err = [];

//     ff.stdout.on('data', (d) => out.push(d));
//     ff.stderr.on('data', (d) => err.push(d));

//     ff.on('close', (code) => {
//       if (code !== 0) {
//         return reject(
//           new Error(Buffer.concat(err).toString('utf8') || `ffmpeg exit ${code}`)
//         );
//       }

//       resolve(Buffer.concat(out));
//     });

//     ff.on('error', reject);

//     ff.stdin.write(inputBuf);
//     ff.stdin.end();
//   });
// }

// function toTwilioFrames(buf) {
//   const frames = [];

//   for (let i = 0; i < buf.length; i += TWILIO_FRAME_BYTES) {
//     const frame = Buffer.alloc(TWILIO_FRAME_BYTES, 0xff);
//     buf.copy(frame, 0, i, Math.min(i + TWILIO_FRAME_BYTES, buf.length));
//     frames.push(frame);
//   }

//   return frames;
// }

// // ─────────────────────────────────────────────
// // STT
// // ─────────────────────────────────────────────

// export async function transcribe(mulawBuf) {
//   try {
//     const wavBuf = await ffmpegConvert(
//       [
//         '-f', 'mulaw',
//         '-ar', '8000',
//         '-ac', '1',
//         '-i', 'pipe:0',
//         '-f', 'wav',
//         'pipe:1',
//       ],
//       mulawBuf
//     );

//     const file = new File([wavBuf], 'audio.wav', {
//       type: 'audio/wav',
//     });

//     const result = await openai.audio.transcriptions.create({
//       file,
//       model: 'whisper-1',
//       language: config.openai.language || undefined,
//       temperature: 0,
//     });

//     const text = (result.text || '').trim();

//     if (text) logger.info('[STT]', { text });

//     return text;
//   } catch (err) {
//     logger.error('[STT] failed', { error: err.message });
//     return '';
//   }
// }

// // ─────────────────────────────────────────────
// // FULL sentence TTS (stable)
// // ─────────────────────────────────────────────

// export async function synthesize(text) {
//   if (!text?.trim()) return [];

//   try {
//     logger.info('[TTS] synth start', {
//       chars: text.length,
//       preview: text.slice(0, 60),
//     });

//     const response = await openai.audio.speech.create({
//       model: config.openai.ttsModel || 'tts-1',
//       voice: config.openai.voice || 'alloy',
//       input: text,
//       response_format: 'mp3',
//     });

//     const mp3 = [];

//     for await (const c of response.body) {
//       mp3.push(Buffer.isBuffer(c) ? c : Buffer.from(c));
//     }

//     const mp3Buf = Buffer.concat(mp3);

//     logger.info('[TTS] mp3 ready', {
//       bytes: mp3Buf.length,
//     });

//     const mulawBuf = await ffmpegConvert(
//       [
//         '-i', 'pipe:0',
//         '-ar', '8000',
//         '-ac', '1',
//         '-acodec', 'pcm_mulaw',
//         '-f', 'mulaw',
//         'pipe:1',
//       ],
//       mp3Buf
//     );

//     logger.info('[TTS] mulaw ready', {
//       bytes: mulawBuf.length,
//     });

//     const frames = toTwilioFrames(mulawBuf);

//     logger.info('[TTS] frames ready', {
//       count: frames.length,
//     });

//     return frames;
//   } catch (err) {
//     logger.error('[TTS] failed', { error: err.message });
//     return [];
//   }
// }

// // ─────────────────────────────────────────────
// // Sentence chunk streaming text -> full TTS chunk
// // SAFE for Twilio
// // ─────────────────────────────────────────────

// export async function* synthesizeStream(textIterator) {
//   let buffer = '';

//   for await (const chunk of textIterator) {
//     buffer += chunk;

//     const shouldSpeak =
//       /[.!?]\s*$/.test(buffer) ||
//       buffer.length >= 120;

//     if (!shouldSpeak) continue;

//     const sentence = buffer.trim();
//     buffer = '';

//     const frames = await synthesize(sentence);

//     for (const frame of frames) {
//       yield frame;
//     }
//   }

//   if (buffer.trim()) {
//     const frames = await synthesize(buffer.trim());

//     for (const frame of frames) {
//       yield frame;
//     }
//   }
// }

//***************************************************************************************************** */

// open ai v3 with streaming TTS (experimental, may cause Twilio audio glitches if frames are delayed)

// src/services/speechService.js

import OpenAI from 'openai';
import { spawn } from 'child_process';
import config from '../config/index.js';
import logger from '../utils/logger.js';

const openai = new OpenAI({
  apiKey: config.openai.apiKey,
});

const TWILIO_FRAME_BYTES = 160; // 20ms @ 8kHz μ-law

// ─────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────

function ffmpegConvert(args, inputBuf) {
  return new Promise((resolve, reject) => {
    const ff = spawn('ffmpeg', ['-loglevel', 'error', ...args]);

    const out = [];
    const err = [];

    ff.stdout.on('data', (d) => out.push(d));
    ff.stderr.on('data', (d) => err.push(d));

    ff.on('close', (code) => {
      if (code !== 0) {
        return reject(
          new Error(Buffer.concat(err).toString('utf8') || `ffmpeg exit ${code}`)
        );
      }

      resolve(Buffer.concat(out));
    });

    ff.on('error', reject);

    ff.stdin.write(inputBuf);
    ff.stdin.end();
  });
}

function toTwilioFrames(buf) {
  const frames = [];

  for (let i = 0; i < buf.length; i += TWILIO_FRAME_BYTES) {
    const frame = Buffer.alloc(TWILIO_FRAME_BYTES, 0xff);
    buf.copy(frame, 0, i, Math.min(i + TWILIO_FRAME_BYTES, buf.length));
    frames.push(frame);
  }

  return frames;
}

// ─────────────────────────────────────────────
// STT
// ─────────────────────────────────────────────

export async function transcribe(mulawBuf) {
  try {
    const wavBuf = await ffmpegConvert(
      [
        '-f', 'mulaw',
        '-ar', '8000',
        '-ac', '1',
        '-i', 'pipe:0',
        '-f', 'wav',
        'pipe:1',
      ],
      mulawBuf
    );

    const file = new File([wavBuf], 'audio.wav', {
      type: 'audio/wav',
    });

    const result = await openai.audio.transcriptions.create({
      file,
      model: 'whisper-1',
      language: config.openai.language || undefined,
      temperature: 0,
    });

    const text = (result.text || '').trim();

    if (text) logger.info('[STT]', { text });

    return text;
  } catch (err) {
    logger.error('[STT] failed', { error: err.message });
    return '';
  }
}

// ─────────────────────────────────────────────
// Stable TTS
// Uses WAV output (better than MP3 for Twilio)
// ─────────────────────────────────────────────

export async function synthesize(text) {
  if (!text?.trim()) return [];

  try {
    logger.info('[TTS] start', {
      chars: text.length,
      preview: text.slice(0, 80),
    });

    const response = await openai.audio.speech.create({
      model: 'tts-1',
      voice: config.openai.voice || 'alloy',
      input: text,
      response_format: 'wav',
    });

    const wavChunks = [];

    for await (const chunk of response.body) {
      wavChunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    }

    const wavBuf = Buffer.concat(wavChunks);

    logger.info('[TTS] wav ready', {
      bytes: wavBuf.length,
    });

    const mulawBuf = await ffmpegConvert(
      [
        '-i', 'pipe:0',
        '-ar', '8000',
        '-ac', '1',
        '-acodec', 'pcm_mulaw',
        '-f', 'mulaw',
        'pipe:1',
      ],
      wavBuf
    );

    logger.info('[TTS] mulaw ready', {
      bytes: mulawBuf.length,
    });

    const frames = toTwilioFrames(mulawBuf);

    logger.info('[TTS] frames ready', {
      count: frames.length,
      frameBytes: frames[0]?.length || 0,
    });

    return frames;
  } catch (err) {
    logger.error('[TTS] failed', { error: err.message });
    return [];
  }
}

// ─────────────────────────────────────────────
// Stream text chunks safely
// Collect full text first (Twilio stable mode)
// ─────────────────────────────────────────────

export async function* synthesizeStream(textIterator) {
  let fullText = '';

  for await (const chunk of textIterator) {
    fullText += chunk;
  }

  const frames = await synthesize(fullText.trim());

  for (const frame of frames) {
    yield frame;
  }
}