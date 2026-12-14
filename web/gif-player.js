// Lightweight, zero-dependency GIF89a decoder & variable-speed Canvas frame player
// Enables real-time audio-driven playback speed (0.30x calm verse -> 1.15x chorus beat-synced!)
(() => {
  const cache = new Map();
  const pending = new Map();

  function lzwDecode(minCodeSize, data, pixelCount) {
    const clearCode = 1 << minCodeSize;
    const eoiCode = clearCode + 1;
    let codeSize = minCodeSize + 1;
    let codeMask = (1 << codeSize) - 1;
    let nextCode = eoiCode + 1;

    const prefix = new Int32Array(4096);
    const suffix = new Uint8Array(4096);
    const stack = new Uint8Array(4096);
    const out = new Uint8Array(pixelCount);

    let outPos = 0;
    let bitBuf = 0;
    let bitCount = 0;
    let bytePos = 0;
    let prevCode = -1;
    let firstChar = 0;

    const readCode = () => {
      while (bitCount < codeSize) {
        if (bytePos >= data.length) return -1;
        bitBuf |= data[bytePos++] << bitCount;
        bitCount += 8;
      }
      const code = bitBuf & codeMask;
      bitBuf >>= codeSize;
      bitCount -= codeSize;
      return code;
    };

    while (outPos < pixelCount) {
      const code = readCode();
      if (code < 0 || code === eoiCode) break;

      if (code === clearCode) {
        codeSize = minCodeSize + 1;
        codeMask = (1 << codeSize) - 1;
        nextCode = eoiCode + 1;
        prevCode = -1;
        continue;
      }

      let cur = code;
      let stackPos = 0;

      if (cur >= nextCode) {
        if (prevCode < 0) break;
        stack[stackPos++] = firstChar;
        cur = prevCode;
      }

      while (cur >= clearCode) {
        if (stackPos >= 4096) break;
        stack[stackPos++] = suffix[cur];
        cur = prefix[cur];
      }

      firstChar = cur;
      stack[stackPos++] = cur;

      while (stackPos > 0 && outPos < pixelCount) {
        out[outPos++] = stack[--stackPos];
      }

      if (prevCode >= 0 && nextCode < 4096) {
        prefix[nextCode] = prevCode;
        suffix[nextCode] = firstChar;
        nextCode++;
        if (nextCode > codeMask && codeSize < 12) {
          codeSize++;
          codeMask = (1 << codeSize) - 1;
        }
      }
      prevCode = code;
    }

    return out;
  }

  function decodeGif(buffer) {
    const bytes = new Uint8Array(buffer);
    if (bytes.length < 14 || bytes[0] !== 0x47 || bytes[1] !== 0x49 || bytes[2] !== 0x46) {
      throw new Error("Invalid GIF header");
    }

    const width = bytes[6] | (bytes[7] << 8);
    const height = bytes[8] | (bytes[9] << 8);
    const packed = bytes[10];
    const hasGct = (packed & 0x80) !== 0;
    const gctSize = hasGct ? 1 << ((packed & 0x07) + 1) : 0;

    let pos = 13;
    let gct = null;
    if (hasGct) {
      gct = bytes.subarray(pos, pos + gctSize * 3);
      pos += gctSize * 3;
    }

    const compCanvas = document.createElement("canvas");
    compCanvas.width = width;
    compCanvas.height = height;
    const compCtx = compCanvas.getContext("2d", { willReadFrequently: true });

    let gce = { delayMs: 60, disposal: 0, transparentIndex: -1 };
    const frames = [];
    let totalMs = 0;

    const readSubBlocks = () => {
      const chunks = [];
      let total = 0;
      while (pos < bytes.length) {
        const len = bytes[pos++];
        if (len === 0) break;
        chunks.push(bytes.subarray(pos, pos + len));
        total += len;
        pos += len;
      }
      const joined = new Uint8Array(total);
      let off = 0;
      for (const c of chunks) {
        joined.set(c, off);
        off += c.length;
      }
      return joined;
    };

    while (pos < bytes.length) {
      const block = bytes[pos++];
      if (block === 0x3b) break; // Trailer

      if (block === 0x21) {
        const label = bytes[pos++];
        if (label === 0xf9) {
          const blkSize = bytes[pos++];
          if (blkSize === 4) {
            const p = bytes[pos];
            const delayCs = bytes[pos + 1] | (bytes[pos + 2] << 8);
            const tIdx = bytes[pos + 3];
            gce = {
              disposal: (p >> 2) & 0x07,
              delayMs: delayCs > 0 ? delayCs * 10 : 60,
              transparentIndex: (p & 0x01) ? tIdx : -1
            };
          }
          pos += blkSize;
          if (bytes[pos] === 0) pos++;
        } else {
          readSubBlocks();
        }
        continue;
      }

      if (block === 0x2c) {
        const left = bytes[pos] | (bytes[pos + 1] << 8);
        const top = bytes[pos + 2] | (bytes[pos + 3] << 8);
        const fw = bytes[pos + 4] | (bytes[pos + 5] << 8);
        const fh = bytes[pos + 6] | (bytes[pos + 7] << 8);
        const ip = bytes[pos + 8];
        pos += 9;

        const hasLct = (ip & 0x80) !== 0;
        const interlaced = (ip & 0x40) !== 0;
        let ct = gct;
        if (hasLct) {
          const lctSize = 1 << ((ip & 0x07) + 1);
          ct = bytes.subarray(pos, pos + lctSize * 3);
          pos += lctSize * 3;
        }

        const minCodeSize = bytes[pos++];
        const rawLzw = readSubBlocks();
        const indices = lzwDecode(minCodeSize, rawLzw, fw * fh);

        let prevSnapshot = null;
        if (gce.disposal === 3) {
          prevSnapshot = compCtx.getImageData(0, 0, width, height);
        }

        // Paint frame patch onto composite buffer
        const patchData = compCtx.getImageData(left, top, fw, fh);
        const dst = patchData.data;

        const writeRow = (srcRow, dstRow) => {
          const srcBase = srcRow * fw;
          const dstBase = dstRow * fw;
          for (let x = 0; x < fw; x++) {
            const cIdx = indices[srcBase + x];
            if (cIdx === gce.transparentIndex) continue;
            const pal = cIdx * 3;
            const o = (dstBase + x) * 4;
            dst[o] = ct[pal];
            dst[o + 1] = ct[pal + 1];
            dst[o + 2] = ct[pal + 2];
            dst[o + 3] = 255;
          }
        };

        if (!interlaced) {
          for (let y = 0; y < fh; y++) writeRow(y, y);
        } else {
          const passes = [
            [0, 8],
            [4, 8],
            [2, 4],
            [1, 2]
          ];
          let srcRow = 0;
          for (const [start, step] of passes) {
            for (let y = start; y < fh; y += step) {
              if (srcRow < fh) writeRow(srcRow++, y);
            }
          }
        }

        compCtx.putImageData(patchData, left, top);

        // Snapshot full frame onto its own offscreen canvas for fast 60fps drawing
        const frameCanvas = document.createElement("canvas");
        frameCanvas.width = width;
        frameCanvas.height = height;
        const fctx = frameCanvas.getContext("2d");
        fctx.drawImage(compCanvas, 0, 0);

        const delayMs = Math.max(20, gce.delayMs);
        frames.push({ canvas: frameCanvas, delayMs });
        totalMs += delayMs;

        // Apply disposal for next frame
        if (gce.disposal === 2) {
          compCtx.clearRect(left, top, fw, fh);
        } else if (gce.disposal === 3 && prevSnapshot) {
          compCtx.putImageData(prevSnapshot, 0, 0);
        }

        gce = { delayMs: 60, disposal: 0, transparentIndex: -1 };
      } else {
        break;
      }
    }

    return { width, height, frames, totalMs: Math.max(1, totalMs) };
  }

  async function load(url) {
    if (cache.has(url)) return cache.get(url);
    if (pending.has(url)) return pending.get(url);

    const p = fetch(url)
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.arrayBuffer();
      })
      .then((buf) => {
        const decoded = decodeGif(buf);
        cache.set(url, decoded);
        // Keep cache bounded to 18 decoded GIFs
        if (cache.size > 18) {
          const oldestKey = cache.keys().next().value;
          cache.delete(oldestKey);
        }
        pending.delete(url);
        return decoded;
      })
      .catch(() => {
        pending.delete(url);
        return null;
      });

    pending.set(url, p);
    return p;
  }

  window.FanGifPlayer = {
    load,
    getCached: (url) => cache.get(url) || null
  };
})();
