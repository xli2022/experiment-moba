const paths: Record<string, string> = {
  eye: '<path d="M1.5 12S5 4.5 12 4.5 22.5 12 22.5 12 19 19.5 12 19.5 1.5 12 1.5 12Z"/><circle cx="12" cy="12" r="3.65"/>',
  mic: '<rect x="9" y="2" width="6" height="13" rx="3"/><path d="M5 10v1a7 7 0 0 0 14 0v-1m-7 8v4m-4 0h8"/>',
  micOff:
    '<path d="M9 5a3 3 0 0 1 6 0v5M9 9v3a3 3 0 0 0 5 2M5 10v1a7 7 0 0 0 12 5m2-3v-3m-7 8v4m-4 0h8M2 2l20 20"/>',
  keyboard:
    '<rect x="1" y="5" width="22" height="14" rx="2"/><path d="M5 9h.25M8.4 9h.25m3.25 0h.25m3.25 0h.25m3.25 0h.25M5 12h.25m3.15 0h.25m3.25 0h.25m3.25 0h.25m3.25 0h.25M8 15.4h8"/>',
  sound: '<path d="M3 9h4l5-5v16l-5-5H3zM16 8a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14"/>',
  mute: '<path d="M3 9h4l5-5v16l-5-5H3zM16 9l6 6m0-6-6 6"/>',
  fullscreen: '<path d="M8 4H3v5m13-5h5v5M8 20H3v-5m13 5h5v-5"/>',
  close: '<path d="M5 5l14 14M19 5 5 19"/>',
  pause: '<path stroke-width="3.5" d="M8 5v14m8-14v14"/>',
  sword: '<path d="M4 20 9 15m-3-3 6 6M8 14 16.5 3.5 21 3l-.5 4.5L10 16M3 19l2 2"/>',
  swords:
    '<path d="M2 2l4.5.9L18 16l-2 2L2.9 6.5zM14 20l6-6m-3 3 5 5M14.5 8.5l3-5.6L22 2l-.9 4.5-5.2 4.4M9.2 14.6 6 18m4 2-6-6m3 3-5 5"/>',
  group:
    '<circle cx="9" cy="8" r="4"/><path d="M1.5 20c.6-4.1 3.2-6 7.5-6s7 1.9 7.5 6zM16 4.5a3.6 3.6 0 0 1 0 7M18 14.4c2.9.9 4.2 2.7 4.5 5.6H20"/>',
  bow: '<path d="m4 20 17-17m-6 1.6L21 3l-1.6 6M3 4c6 1 6 6 11 7-1 4 4 4 6 10L4 20zM2 17l5 5"/>',
  shield: '<path d="M12 2 3 6v6c0 4 4 8 9 10 5-2 9-6 9-10V6zM12 6v12l5-6V8z"/>',
  target:
    '<circle cx="12" cy="12" r="8"/><path d="M12 1v6m0 10v6M1 12h6m10 0h6"/><circle cx="12" cy="12" r="1"/>',
  rotate: '<path d="m7 10 4-3-4-3m4 3C6 7 1 9 1 12s5 5 11 5 11-2 11-5c0-2-3-3.5-6-4.4"/>',
  check: '<path stroke-width="2.4" d="M4 12l5 5L20 6"/>',
  gem: '<path d="M2 9l5-6h10l5 6-10 12zM2 9h20M9 9l3 12 3-12-3-6z"/>',
  wing: '<path d="m3 20 3-11 16-5c-1 5-8 7-12 8l8-1c-2 3-5 4-9 5h5q-3 4-11 4z"/>',
  coin: '<circle cx="12" cy="12" r="9"/><path d="M12 6l4 6-4 6-4-6z"/>',
  copy: '<rect x="8" y="8" width="12" height="13" rx="1"/><path d="M5 16H3V3h12v2"/>',
  back: '<path d="M10 5l-7 7 7 7m-7-7h18"/>',
  flag: '<path d="M5 22V3c5-3 9 3 15 0v12c-6 3-10-3-15 0"/>',
  list: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  plus: '<path d="M5 12h14m-7-7v14"/>',
  home: '<path d="m2 11 10-9 10 9M5 9v12h14V9m-9 12v-8h4v8"/>',
  lock: '<rect x="5" y="10" width="14" height="11" rx="1"/><path d="M8 10V7a4 4 0 0 1 8 0v3m-4 4v3"/>',
};
export function icon(name: string) {
  return `<svg class="icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${paths[name]}</svg>`;
}
