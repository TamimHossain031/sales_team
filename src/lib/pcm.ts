/**
 * Downsamples Float32 mono audio samples from any AudioContext sample rate
 * to 16 kHz signed 16-bit little-endian PCM, encoded as base64.
 */
export function downsampleTo16kPcmBase64(
  samples: Float32Array,
  inputSampleRate: number,
): string {
  const targetRate = 16000;
  let output: Int16Array;

  if (inputSampleRate === targetRate) {
    output = new Int16Array(samples.length);
    for (let i = 0; i < samples.length; i++) {
      const s = Math.max(-1, Math.min(1, samples[i]));
      output[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
    }
  } else {
    const ratio = inputSampleRate / targetRate;
    const newLength = Math.max(1, Math.round(samples.length / ratio));
    output = new Int16Array(newLength);
    let offsetResult = 0;
    let offsetBuffer = 0;

    while (offsetResult < output.length) {
      const nextOffsetBuffer = Math.min(
        samples.length,
        Math.round((offsetResult + 1) * ratio),
      );
      let accum = 0;
      let count = 0;
      for (let i = offsetBuffer; i < nextOffsetBuffer; i++) {
        accum += samples[i];
        count++;
      }
      const avg = count > 0 ? accum / count : 0;
      const clamped = Math.max(-1, Math.min(1, avg));
      output[offsetResult] = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
      offsetResult++;
      offsetBuffer = nextOffsetBuffer;
    }
  }

  const bytes = new Uint8Array(output.buffer);
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}
