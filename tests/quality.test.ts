import { describe, expect, it } from 'vitest'
import { guessQuality } from '../src/ui/settings'

describe('the first picture setting', () => {
  it('goes by the graphics card', () => {
    const cards = {
      'ANGLE (Intel, Intel(R) Iris(R) Xe Graphics (0x000046A8) Direct3D11 vs_5_0 ps_5_0, D3D11)': 'medium',
      'ANGLE (Intel, Intel(R) UHD Graphics 620 (0x00003EA0) Direct3D11 vs_5_0 ps_5_0, D3D11)': 'low',
      'ANGLE (AMD, AMD Radeon(TM) Graphics (0x000013C0) Direct3D11 vs_5_0 ps_5_0, D3D11)': 'low',
      'ANGLE (AMD, AMD Radeon 780M Graphics (0x000015BF) Direct3D11 vs_5_0 ps_5_0, D3D11)': 'medium',
      'ANGLE (Intel, Intel(R) Arc(TM) A770 Graphics (0x000056A0) Direct3D11 vs_5_0 ps_5_0, D3D11)': 'high',
      'ANGLE (AMD, AMD Radeon RX 9070 XT (0x00007550) Direct3D11 vs_5_0 ps_5_0, D3D11)': 'high',
      'ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 (0x00002503) Direct3D11 vs_5_0 ps_5_0, D3D11)': 'high',
      'ANGLE (NVIDIA, NVIDIA GeForce GTX 1650 (0x00001F82) Direct3D11 vs_5_0 ps_5_0, D3D11)': 'medium',
      'ANGLE (Apple, ANGLE Metal Renderer: Apple M1, Unspecified Version)': 'medium',
    }
    for (const [card, quality] of Object.entries(cards)) expect(guessQuality(card), card).toBe(quality)
  })
})
