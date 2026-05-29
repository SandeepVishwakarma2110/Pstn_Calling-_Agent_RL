// /**
//  * audioUtils.js
//  * Pure-JS audio conversion utilities for the Twilio ↔ OpenAI pipeline.
//  *
//  * Twilio uses:  mulaw 8kHz mono (base64 per frame)
//  * Whisper uses: WAV (any sample rate) — we wrap mulaw bytes in a WAV header
//  * OpenAI TTS:   PCM s16le 24kHz mono — we resample → 8kHz → mulaw for Twilio
//  */

// // ─────────────────────────────────────────────────────────────────────────────
// // mulaw ↔ linear PCM
// // ─────────────────────────────────────────────────────────────────────────────

// const MULAW_BIAS = 0x84;
// const MULAW_CLIP = 32635;

// /**
//  * Decode a single mulaw byte to a 16-bit signed integer.
//  */
// export function mulawDecode(mulaw) {
//   mulaw = ~mulaw & 0xFF;
//   const sign     = mulaw & 0x80;
//   const exponent = (mulaw >> 4) & 0x07;
//   const mantissa = mulaw & 0x0F;
//   let sample = ((mantissa << 1) + 33) << (exponent + 2);
//   sample -= 33;
//   return sign ? -sample : sample;
// }

// /**
//  * Encode a 16-bit signed integer to a mulaw byte.
//  */
// export function mulawEncode(sample) {
//   const sign = sample < 0 ? 0x80 : 0x00;
//   if (sign) sample = -sample;
//   if (sample > MULAW_CLIP) sample = MULAW_CLIP;
//   sample += MULAW_BIAS;

//   let exponent = 7;
//   for (let mask = 0x4000; (sample & mask) === 0 && exponent > 0; exponent--, mask >>= 1) {}

//   const mantissa = (sample >> (exponent + 3)) & 0x0F;
//   return (~(sign | (exponent << 4) | mantissa)) & 0xFF;
// }

// /**
//  * Compute RMS energy of a mulaw buffer (used for VAD).
//  * Returns a value roughly in [0, 32767].
//  */
// export function mulawRms(mulawBuf) {
//   let sumSq = 0;
//   for (let i = 0; i < mulawBuf.length; i++) {
//     const s = mulawDecode(mulawBuf[i]);
//     sumSq += s * s;
//   }
//   return Math.sqrt(sumSq / mulawBuf.length);
// }

// // ─────────────────────────────────────────────────────────────────────────────
// // WAV construction (mulaw-encoded)
// // ─────────────────────────────────────────────────────────────────────────────

// /**
//  * Wrap raw mulaw bytes in a WAV container.
//  * OpenAI Whisper accepts WAV with mulaw encoding (WAVE_FORMAT_MULAW = 7).
//  *
//  * @param {Buffer} mulawData  Raw mulaw 8kHz mono bytes
//  * @returns {Buffer}          Complete WAV file buffer
//  */
// export function mulawToWav(mulawData) {
//   const SAMPLE_RATE   = 8000;
//   const CHANNELS      = 1;
//   const BITS_PER_SAMPLE = 8;
//   const FORMAT_MULAW  = 7;

//   const dataSize   = mulawData.length;
//   const fmtSize    = 18; // extended fmt chunk for non-PCM
//   const headerSize = 4 + 8 + fmtSize + 8 + 8; // RIFF + fmt + fact + data headers
//   const totalSize  = headerSize + dataSize;

//   const wav = Buffer.alloc(totalSize);
//   let off = 0;

//   // RIFF chunk
//   wav.write('RIFF', off); off += 4;
//   wav.writeUInt32LE(totalSize - 8, off); off += 4;
//   wav.write('WAVE', off); off += 4;

//   // fmt chunk (18 bytes for non-PCM)
//   wav.write('fmt ', off); off += 4;
//   wav.writeUInt32LE(fmtSize, off); off += 4;
//   wav.writeUInt16LE(FORMAT_MULAW, off); off += 2;        // wFormatTag
//   wav.writeUInt16LE(CHANNELS, off); off += 2;            // nChannels
//   wav.writeUInt32LE(SAMPLE_RATE, off); off += 4;         // nSamplesPerSec
//   wav.writeUInt32LE(SAMPLE_RATE * CHANNELS, off); off += 4; // nAvgBytesPerSec
//   wav.writeUInt16LE(CHANNELS, off); off += 2;            // nBlockAlign
//   wav.writeUInt16LE(BITS_PER_SAMPLE, off); off += 2;    // wBitsPerSample
//   wav.writeUInt16LE(0, off); off += 2;                   // cbSize (extra bytes)

//   // fact chunk (required for non-PCM)
//   wav.write('fact', off); off += 4;
//   wav.writeUInt32LE(4, off); off += 4;
//   wav.writeUInt32LE(dataSize, off); off += 4;            // dwSampleLength

//   // data chunk
//   wav.write('data', off); off += 4;
//   wav.writeUInt32LE(dataSize, off); off += 4;
//   mulawData.copy(wav, off);

//   return wav;
// }

// // ─────────────────────────────────────────────────────────────────────────────
// // PCM resampling + mulaw encoding (TTS output → Twilio)
// // ─────────────────────────────────────────────────────────────────────────────

// /**
//  * Resample s16le PCM from srcRate → 8000 Hz using linear interpolation.
//  *
//  * @param {Buffer} pcmBuf   s16le PCM input
//  * @param {number} srcRate  Source sample rate (e.g. 24000)
//  * @returns {Buffer}        s16le PCM at 8000 Hz
//  */
// export function resamplePcm(pcmBuf, srcRate) {
//   if (srcRate === 8000) return pcmBuf;

//   const srcSamples = pcmBuf.length / 2;
//   const ratio      = srcRate / 8000;
//   const dstSamples = Math.floor(srcSamples / ratio);
//   const out        = Buffer.alloc(dstSamples * 2);

//   for (let i = 0; i < dstSamples; i++) {
//     const srcPos = i * ratio;
//     const idx0   = Math.floor(srcPos);
//     const idx1   = Math.min(idx0 + 1, srcSamples - 1);
//     const frac   = srcPos - idx0;

//     const s0 = pcmBuf.readInt16LE(idx0 * 2);
//     const s1 = pcmBuf.readInt16LE(idx1 * 2);
//     const s  = Math.round(s0 + frac * (s1 - s0));

//     out.writeInt16LE(Math.max(-32768, Math.min(32767, s)), i * 2);
//   }

//   return out;
// }

// /**
//  * Convert s16le PCM buffer → mulaw Buffer.
//  *
//  * @param {Buffer} pcmBuf  16-bit signed LE PCM
//  * @returns {Buffer}       mulaw bytes
//  */
// export function pcmToMulaw(pcmBuf) {
//   const out = Buffer.alloc(pcmBuf.length / 2);
//   for (let i = 0; i < out.length; i++) {
//     out[i] = mulawEncode(pcmBuf.readInt16LE(i * 2));
//   }
//   return out;
// }

// /**
//  * Split a mulaw buffer into 20ms frames (160 bytes each at 8kHz).
//  * Used to stream TTS audio back to Twilio at the correct frame rate.
//  *
//  * @param {Buffer} mulawBuf
//  * @returns {Buffer[]}
//  */
// export function chunkMulawFrames(mulawBuf) {
//   const FRAME_SIZE = 160; // 20ms @ 8kHz
//   const frames = [];
//   for (let i = 0; i < mulawBuf.length; i += FRAME_SIZE) {
//     frames.push(mulawBuf.slice(i, i + FRAME_SIZE));
//   }
//   return frames;
// }

//********************************************************************************************************************** */

/**
 * audioUtils.js
 * Pure-JS G.711 μ-law ↔ PCM conversion + WAV wrapping + resampling.
 *
 * Reference: ITU-T G.711 / Sun Microsystems CCITT implementation.
 * This is the definitive correct version — previous version had wrong
 * bias (0x84 instead of 33) and wrong bit-shift in encode/decode.
 */

// ─────────────────────────────────────────────────────────────────────────────
// G.711 μ-law ↔ 16-bit signed PCM (correct ITU-T algorithm)
// ─────────────────────────────────────────────────────────────────────────────

// Segment boundaries for 14-bit magnitude values (after bias addition)
// const SEG_END = [0xFF, 0x1FF, 0x3FF, 0x7FF, 0xFFF, 0x1FFF, 0x3FFF, 0x7FFF];

// /**
//  * Encode a 16-bit signed PCM sample to a G.711 μ-law byte.
//  * @param {number} pcm  16-bit signed integer (-32768 .. 32767)
//  * @returns {number}    8-bit μ-law byte (0-255)
//  */
// export function mulawEncode(pcm) {
//   // Step 1: scale 16-bit → 14-bit and capture sign
//   pcm >>= 2;
//   const sign = (pcm < 0) ? 0x80 : 0x00;
//   if (sign) pcm = -pcm;

//   // Step 2: add bias and clip to 13 bits
//   pcm += 33;                         // BIAS = 33 (0x21) — NOT 0x84
//   if (pcm > 0x1FFF) pcm = 0x1FFF;   // clip at 13 bits

//   // Step 3: find segment (exponent)
//   let exponent = 7;
//   for (let mask = 0x1000; exponent > 0 && (pcm & mask) === 0; exponent--, mask >>= 1);

//   // Step 4: extract 4-bit mantissa
//   const mantissa = (pcm >> (exponent + 1)) & 0x0F;

//   // Step 5: combine and invert all bits (G.711 spec)
//   return (~(sign | (exponent << 4) | mantissa)) & 0xFF;
// }

// /**
//  * Decode a G.711 μ-law byte to a 16-bit signed PCM sample.
//  * @param {number} ulaw  8-bit μ-law byte
//  * @returns {number}     16-bit signed PCM sample
//  */
// export function mulawDecode(ulaw) {
//   // Step 1: invert all bits
//   ulaw = (~ulaw) & 0xFF;

//   // Step 2: extract sign, exponent, mantissa
//   const sign     = ulaw & 0x80;
//   const exponent = (ulaw >> 4) & 0x07;
//   const mantissa = ulaw & 0x0F;

//   // Step 3: reconstruct 14-bit magnitude and remove bias
//   let sample = ((mantissa << 1) | 1) << (exponent + 1);
//   sample -= 33;

//   // Step 4: scale back to 16-bit
//   sample <<= 2;

//   return sign ? -sample : sample;
// }

// /**
//  * Compute RMS energy of a mulaw buffer (used for local VAD).
//  * @param {Buffer} buf  Raw μ-law bytes
//  * @returns {number}    RMS value in linear PCM scale (~0–32767)
//  */
// export function mulawRms(buf) {
//   let sumSq = 0;
//   for (let i = 0; i < buf.length; i++) {
//     const s = mulawDecode(buf[i]);
//     sumSq += s * s;
//   }
//   return Math.sqrt(sumSq / buf.length);
// }

// // ─────────────────────────────────────────────────────────────────────────────
// // WAV container (for Whisper — wraps raw μ-law in WAVE_FORMAT_MULAW header)
// // ─────────────────────────────────────────────────────────────────────────────

// /**
//  * Wrap raw μ-law bytes in a WAV container for Whisper.
//  * @param {Buffer} mulawData  Raw μ-law 8kHz mono
//  * @returns {Buffer}          Complete WAV file
//  */
// export function mulawToWav(mulawData) {
//   const SAMPLE_RATE    = 8000;
//   const CHANNELS       = 1;
//   const BITS_PER_SAMP  = 8;
//   const FORMAT_MULAW   = 7;           // WAVE_FORMAT_MULAW
//   const dataSize       = mulawData.length;

//   // Header layout:
//   //  RIFF(4) + size(4) + WAVE(4)
//   //  fmt (4) + fmtSize(4=18) + fmt data(18)
//   //  fact(4) + factSize(4=4) + factData(4)
//   //  data(4) + dataSize(4) + pcmData
//   const hdrSize = 4 + 4 + 4 + 4 + 4 + 18 + 4 + 4 + 4 + 4 + 4;
//   const wav = Buffer.alloc(hdrSize + dataSize);
//   let p = 0;

//   const wStr   = (s)  => { wav.write(s, p, 'ascii');              p += s.length; };
//   const wU32   = (v)  => { wav.writeUInt32LE(v, p);               p += 4; };
//   const wU16   = (v)  => { wav.writeUInt16LE(v, p);               p += 2; };

//   wStr('RIFF');
//   wU32(wav.length - 8);
//   wStr('WAVE');

//   // fmt chunk (18 bytes for non-PCM formats)
//   wStr('fmt ');
//   wU32(18);
//   wU16(FORMAT_MULAW);
//   wU16(CHANNELS);
//   wU32(SAMPLE_RATE);
//   wU32(SAMPLE_RATE * CHANNELS * BITS_PER_SAMP / 8);  // byte rate
//   wU16(CHANNELS * BITS_PER_SAMP / 8);                // block align
//   wU16(BITS_PER_SAMP);
//   wU16(0);                                            // cbSize

//   // fact chunk (required for non-PCM)
//   wStr('fact');
//   wU32(4);
//   wU32(dataSize);

//   // data chunk
//   wStr('data');
//   wU32(dataSize);
//   mulawData.copy(wav, p);

//   return wav;
// }

// // ─────────────────────────────────────────────────────────────────────────────
// // PCM resampling (linear interpolation) + μ-law encoding
// // ─────────────────────────────────────────────────────────────────────────────

// /**
//  * Resample 16-bit signed PCM from srcRate → dstRate using linear interpolation.
//  * @param {Buffer} pcmBuf   s16le PCM input
//  * @param {number} srcRate  Source sample rate (e.g. 24000)
//  * @param {number} dstRate  Target sample rate (default: 8000)
//  * @returns {Buffer}        s16le PCM at dstRate
//  */
// export function resamplePcm(pcmBuf, srcRate, dstRate = 8000) {
//   if (srcRate === dstRate) return pcmBuf;

//   const srcSamples = pcmBuf.length / 2;
//   const ratio      = srcRate / dstRate;
//   const dstSamples = Math.floor(srcSamples / ratio);
//   const out        = Buffer.alloc(dstSamples * 2);

//   for (let i = 0; i < dstSamples; i++) {
//     const pos  = i * ratio;
//     const idx0 = Math.min(Math.floor(pos), srcSamples - 1);
//     const idx1 = Math.min(idx0 + 1,        srcSamples - 1);
//     const frac = pos - Math.floor(pos);

//     const s0 = pcmBuf.readInt16LE(idx0 * 2);
//     const s1 = pcmBuf.readInt16LE(idx1 * 2);
//     const s  = Math.round(s0 + frac * (s1 - s0));

//     out.writeInt16LE(Math.max(-32768, Math.min(32767, s)), i * 2);
//   }

//   return out;
// }

// /**
//  * Convert s16le PCM buffer → μ-law Buffer.
//  * @param {Buffer} pcmBuf  16-bit signed LE PCM at 8kHz
//  * @returns {Buffer}       μ-law bytes
//  */
// export function pcmToMulaw(pcmBuf) {
//   const out = Buffer.alloc(pcmBuf.length / 2);
//   for (let i = 0; i < out.length; i++) {
//     out[i] = mulawEncode(pcmBuf.readInt16LE(i * 2));
//   }
//   return out;
// }

// /**
//  * Split a μ-law buffer into 20ms frames (160 bytes @ 8kHz).
//  * Pads the last frame with silence (0x7F = zero amplitude in μ-law) if needed.
//  * @param {Buffer} mulawBuf
//  * @returns {Buffer[]}
//  */
// export function chunkMulawFrames(mulawBuf) {
//   const FRAME_BYTES = 160;  // 20ms @ 8kHz mono
//   const MULAW_ZERO  = 0x7F; // μ-law encoded zero (silence)
//   const frames = [];

//   for (let i = 0; i < mulawBuf.length; i += FRAME_BYTES) {
//     const end   = Math.min(i + FRAME_BYTES, mulawBuf.length);
//     const frame = Buffer.alloc(FRAME_BYTES, MULAW_ZERO); // pre-fill with silence
//     mulawBuf.copy(frame, 0, i, end);
//     frames.push(frame);
//   }

//   return frames;
// }

//********************************************************************************************************************** */

/**
 * audioUtils.js
 * G.711 μ-law ↔ PCM + WAV wrapping + anti-aliased resampling.
 *
 * KEY FIXES vs previous version:
 *   1. resamplePcm: box-filter anti-aliasing before decimation (removes aliasing
 *      distortion that caused "strange sound after every word")
 *   2. MULAW_ZERO = 0xFF  (mulaw-encoded silence, not 0x7F which is mid-positive)
 *   3. mulawDecode: correct bias removal for accurate VAD RMS
 *
 * G.711 μ-law reference values (use to verify any change):
 *   mulawEncode(0)      === 0xFF  (silence)
 *   mulawEncode(32767)  === 0x80  (positive max)
 *   mulawEncode(-32767) === 0x00  (negative max)
 */

// ─────────────────────────────────────────────────────────────────────────────
// G.711 μ-law encode/decode (ITU-T G.711 standard, BIAS=132 on 16-bit values)
// ─────────────────────────────────────────────────────────────────────────────

// const MULAW_BIAS = 132;    // 0x84 — applied to 16-bit sample before segmenting
// const MULAW_CLIP = 32635;  // max unbiased value before clipping

// /**
//  * Encode a 16-bit signed PCM sample to a G.711 μ-law byte.
//  * Verified: encode(0)=0xFF, encode(32767)=0x80, encode(-32767)=0x00
//  *
//  * @param {number} sample  16-bit signed integer
//  * @returns {number}       8-bit μ-law byte (0–255)
//  */
// export function mulawEncode(sample) {
//   const sign = sample < 0 ? 0x80 : 0x00;
//   if (sign) sample = -sample;
//   if (sample > MULAW_CLIP) sample = MULAW_CLIP;

//   sample += MULAW_BIAS; // now in range [132, 32767]

//   // Find segment (exponent): highest set bit position in sample
//   let exponent = 7;
//   for (let mask = 0x4000; (sample & mask) === 0 && exponent > 0; exponent--, mask >>= 1);

//   const mantissa = (sample >> (exponent + 3)) & 0x0F;

//   // Combine sign + exponent + mantissa, then invert all bits (G.711 spec)
//   return (~(sign | (exponent << 4) | mantissa)) & 0xFF;
// }

// /**
//  * Decode a G.711 μ-law byte to a 16-bit signed PCM sample.
//  * @param {number} ulaw  8-bit μ-law byte
//  * @returns {number}     16-bit signed PCM sample (approximately original value)
//  */
// export function mulawDecode(ulaw) {
//   ulaw = (~ulaw) & 0xFF;
//   const sign     = ulaw & 0x80;
//   const exponent = (ulaw >> 4) & 0x07;
//   const mantissa = ulaw & 0x0F;

//   // Reconstruct sample and remove bias
//   let sample = (((mantissa << 1) + 33) << (exponent + 2)) - MULAW_BIAS;
//   if (sample < 0) sample = 0;

//   return sign ? -sample : sample;
// }

// /**
//  * Compute RMS energy of a μ-law buffer (used for local VAD).
//  * @param {Buffer} buf  Raw μ-law bytes
//  * @returns {number}    RMS in linear PCM scale (~0–32767)
//  */
// export function mulawRms(buf) {
//   let sumSq = 0;
//   for (let i = 0; i < buf.length; i++) {
//     const s = mulawDecode(buf[i]);
//     sumSq += s * s;
//   }
//   return Math.sqrt(sumSq / (buf.length || 1));
// }

// // ─────────────────────────────────────────────────────────────────────────────
// // WAV container for Whisper (WAVE_FORMAT_MULAW = 7)
// // ─────────────────────────────────────────────────────────────────────────────

// /**
//  * Wrap raw μ-law bytes in a WAV container for Whisper.
//  * @param {Buffer} mulawData  Raw μ-law 8kHz mono
//  * @returns {Buffer}          Complete WAV file
//  */
// export function mulawToWav(mulawData) {
//   const SAMPLE_RATE   = 8000;
//   const CHANNELS      = 1;
//   const BITS_PER_SAMP = 8;
//   const FORMAT_MULAW  = 7; // WAVE_FORMAT_MULAW
//   const dataSize      = mulawData.length;

//   // Header: RIFF(12) + fmt(4+4+18) + fact(4+4+4) + data(4+4) = 58 bytes
//   const wav = Buffer.alloc(58 + dataSize);
//   let p = 0;

//   const wStr = (s) => { wav.write(s, p, 'ascii');  p += s.length; };
//   const wU32 = (v) => { wav.writeUInt32LE(v, p);   p += 4; };
//   const wU16 = (v) => { wav.writeUInt16LE(v, p);   p += 2; };

//   wStr('RIFF');  wU32(wav.length - 8);  wStr('WAVE');
//   wStr('fmt ');  wU32(18);              // fmt chunk, 18 bytes for non-PCM
//   wU16(FORMAT_MULAW);                   // wFormatTag
//   wU16(CHANNELS);                       // nChannels
//   wU32(SAMPLE_RATE);                    // nSamplesPerSec
//   wU32(SAMPLE_RATE * CHANNELS);        // nAvgBytesPerSec
//   wU16(CHANNELS);                       // nBlockAlign
//   wU16(BITS_PER_SAMP);                 // wBitsPerSample
//   wU16(0);                              // cbSize (no extension)
//   wStr('fact'); wU32(4); wU32(dataSize); // fact chunk required for non-PCM
//   wStr('data'); wU32(dataSize);
//   mulawData.copy(wav, p);

//   return wav;
// }

// // ─────────────────────────────────────────────────────────────────────────────
// // Anti-aliased resampling + μ-law encoding
// // ─────────────────────────────────────────────────────────────────────────────

// /**
//  * Resample 16-bit signed PCM from srcRate → dstRate with anti-aliasing.
//  *
//  * WHY THIS MATTERS:
//  *   Simple point-sampling (taking every Nth sample) causes ALIASING — high
//  *   frequencies fold back into the audible range as distortion. This is the
//  *   "strange sound after every word" when TTS 24kHz is naively decimated to 8kHz.
//  *
//  *   Fix: box-filter anti-aliasing — average N consecutive input samples into
//  *   each output sample. This acts as a low-pass filter at fc ≈ dstRate/2,
//  *   preventing aliasing while keeping the implementation simple and fast.
//  *
//  * @param {Buffer} pcmBuf   s16le PCM input
//  * @param {number} srcRate  Source sample rate (e.g. 24000)
//  * @param {number} dstRate  Target sample rate (default: 8000)
//  * @returns {Buffer}        s16le PCM at dstRate
//  */
// export function resamplePcm(pcmBuf, srcRate, dstRate = 8000) {
//   if (srcRate === dstRate) return pcmBuf;

//   const srcSamples = pcmBuf.length / 2;
//   const ratio      = srcRate / dstRate;          // e.g. 3.0 for 24kHz→8kHz
//   const dstSamples = Math.floor(srcSamples / ratio);
//   const out        = Buffer.alloc(dstSamples * 2);
//   const step       = Math.round(ratio);          // samples per output point

//   for (let i = 0; i < dstSamples; i++) {
//     const start = i * step;
//     const end   = Math.min(start + step, srcSamples);

//     // BOX FILTER: average 'step' input samples → one output sample
//     // This low-pass filters at fc = srcRate / (2 * step) = 4kHz for 24→8kHz
//     let sum   = 0;
//     let count = 0;
//     for (let j = start; j < end; j++) {
//       sum += pcmBuf.readInt16LE(j * 2);
//       count++;
//     }

//     const avg = count > 0 ? Math.round(sum / count) : 0;
//     out.writeInt16LE(Math.max(-32768, Math.min(32767, avg)), i * 2);
//   }

//   return out;
// }

// /**
//  * Convert s16le PCM buffer → μ-law Buffer.
//  * @param {Buffer} pcmBuf  16-bit signed LE PCM at 8kHz
//  * @returns {Buffer}       μ-law bytes
//  */
// export function pcmToMulaw(pcmBuf) {
//   const out = Buffer.alloc(pcmBuf.length / 2);
//   for (let i = 0; i < out.length; i++) {
//     out[i] = mulawEncode(pcmBuf.readInt16LE(i * 2));
//   }
//   return out;
// }

// /**
//  * Split a μ-law buffer into 20ms frames (160 bytes @ 8kHz).
//  * Last frame is zero-padded with 0xFF (μ-law silence — NOT 0x7F!).
//  *
//  * μ-law silence = 0xFF  (mulawEncode(0) === 0xFF)
//  * 0x7F is a mid-amplitude positive sample — using it for padding causes audible clicks.
//  *
//  * @param {Buffer} mulawBuf
//  * @returns {Buffer[]}
//  */
// export function chunkMulawFrames(mulawBuf) {
//   const FRAME_BYTES = 160;   // 20ms × 8000 samples/s × 1 byte/sample
//   const MULAW_ZERO  = 0xFF;  // G.711 μ-law encoded silence (zero amplitude)
//   const frames      = [];

//   for (let i = 0; i < mulawBuf.length; i += FRAME_BYTES) {
//     const frame = Buffer.alloc(FRAME_BYTES, MULAW_ZERO); // pre-fill with silence
//     mulawBuf.copy(frame, 0, i, Math.min(i + FRAME_BYTES, mulawBuf.length));
//     frames.push(frame);
//   }

//   return frames;
// }
//********************************************************************************************************************** */

/**
 * audioUtils.js
 *
 * All audio FORMAT CONVERSION (mulaw↔PCM, resampling, WAV wrapping) is now
 * handled by ffmpeg inside speechService.js.
 *
 * This file only contains the LOCAL VAD helper (mulawRms) which needs to
 * quickly decode mulaw to compute energy level — it does NOT need studio
 * accuracy, just a fast approximation for speech detection.
 */

// ─────────────────────────────────────────────────────────────────────────────
// G.711 μ-law decode (approximation — used only for VAD energy calculation)
// ─────────────────────────────────────────────────────────────────────────────

const MULAW_BIAS = 132; // 0x84

/**
 * Decode a G.711 μ-law byte to an approximate 16-bit signed PCM sample.
 * Accuracy is sufficient for RMS energy comparison used in VAD.
 * @param {number} ulaw  8-bit μ-law byte
 * @returns {number}     Approximate 16-bit signed PCM sample
 */
function mulawDecode(ulaw) {
  ulaw = (~ulaw) & 0xFF;
  const sign     = ulaw & 0x80;
  const exponent = (ulaw >> 4) & 0x07;
  const mantissa = ulaw & 0x0F;
  let sample = (((mantissa << 1) + 33) << (exponent + 2)) - MULAW_BIAS;
  if (sample < 0) sample = 0;
  return sign ? -sample : sample;
}

/**
 * Compute RMS energy of a μ-law buffer.
 * Used by the VAD to distinguish speech frames from silence/echo.
 *
 * @param {Buffer} buf  Raw μ-law bytes (one Twilio media frame = 160 bytes)
 * @returns {number}    RMS value in approximate linear PCM scale (~0–32767)
 */
export function mulawRms(buf) {
  let sumSq = 0;
  for (let i = 0; i < buf.length; i++) {
    const s = mulawDecode(buf[i]);
    sumSq += s * s;
  }
  return Math.sqrt(sumSq / (buf.length || 1));
}