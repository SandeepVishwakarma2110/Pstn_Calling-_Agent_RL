/**
 * Lightweight ring-buffer for base64 audio payloads.
 * Keeps the last N chunks for potential re-send on reconnect.
 */
export class AudioBuffer {
  constructor(maxChunks = 50) {
    this._chunks = [];
    this._maxChunks = maxChunks;
  }

  push(base64Chunk) {
    this._chunks.push(base64Chunk);
    if (this._chunks.length > this._maxChunks) {
      this._chunks.shift();
    }
  }

  drain() {
    const all = this._chunks.slice();
    this._chunks = [];
    return all;
  }

  clear() {
    this._chunks = [];
  }

  get length() {
    return this._chunks.length;
  }
}
