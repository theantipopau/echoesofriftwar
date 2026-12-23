import { render } from './synth'

/** Makes sounds on a thread of its own, so that a long one never holds up a frame. */
self.onmessage = ({ data: key }: MessageEvent<string>) => {
  const wave = render(key)
  self.postMessage({ key, wave }, { transfer: [wave.buffer] })
}
