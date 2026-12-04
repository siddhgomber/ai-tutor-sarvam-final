/**
 * A recording (WebM/MP4 from MediaRecorder) as 16 kHz mono PCM16 WAV, so the server can cut long replies
 * and stories into pieces Saaras' REST endpoint accepts (it takes under 30 s per request). Returns the
 * original blob when the browser can't decode it; the server then sends it as it is.
 */
const RATE = 16_000;

export async function toWav16k(blob: Blob): Promise<Blob> {
  try {
    const Offline = globalThis.OfflineAudioContext;
    const Context = globalThis.AudioContext;
    if (!Offline || !Context || !blob.size) return blob;
    const decoder = new Context();
    let decoded: AudioBuffer;
    try {
      decoded = await decoder.decodeAudioData(await blob.arrayBuffer());
    } finally {
      void decoder.close();
    }
    const frames = Math.max(1, Math.ceil(decoded.duration * RATE));
    const offline = new Offline(1, frames, RATE);
    const source = offline.createBufferSource();
    source.buffer = decoded;
    source.connect(offline.destination);
    source.start();
    const mono = (await offline.startRendering()).getChannelData(0);
    return new Blob([wavBytes(mono)], { type: 'audio/wav' });
  } catch {
    return blob;
  }
}

function wavBytes(samples: Float32Array): ArrayBuffer {
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);
  const text = (at: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(at + i, s.charCodeAt(i));
  };
  text(0, 'RIFF');
  view.setUint32(4, 36 + samples.length * 2, true);
  text(8, 'WAVE');
  text(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, RATE, true);
  view.setUint32(28, RATE * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  text(36, 'data');
  view.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) {
    const x = Math.max(-1, Math.min(1, samples[i] ?? 0));
    view.setInt16(44 + i * 2, x < 0 ? x * 0x8000 : x * 0x7fff, true);
  }
  return buffer;
}
