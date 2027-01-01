/**
 * Unified Minimalist SVG Icon Registry (Zero OS Emoji).
 * All icons share a consistent 24x24 stroke-based paper-cut clinical aesthetic.
 */

const ICON_PATHS = {
  thermometer: `<path d="M14 14.76V5a2 2 0 1 0-4 0v9.76a4 4 0 1 0 4 0Z"/><line x1="12" y1="9" x2="12" y2="15"/>`,
  tray: `<path d="M3 13h18l-2 6H5l-2-6Z"/><path d="M7 13V8a1 1 0 0 1 1-1h8a1 1 0 0 1 1 1v5"/><line x1="9" y1="16" x2="15" y2="16"/>`,
  flipCorpse: `<path d="M4 12a8 8 0 0 1 14-5"/><polyline points="18 3 18 7 14 7"/><path d="M20 12a8 8 0 0 1-14 5"/><polyline points="6 21 6 17 10 17"/>`,
  smartphone: `<rect x="6" y="2" width="12" height="20" rx="3"/><line x1="10" y1="18" x2="14" y2="18"/>`,
  camera: `<path d="M4 8h3l2-2h6l2 2h3a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2Z"/><circle cx="12" cy="14" r="3.5"/>`,
  gallery: `<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8.5" cy="9.5" r="1.5"/><path d="m21 16-5-5-6 6-2-2-5 5"/>`,
  chat: `<path d="M4 6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H9l-5 3V6Z"/><line x1="8" y1="9" x2="16" y2="9"/><line x1="8" y1="13" x2="13" y2="13"/>`,
  phone: `<path d="M6.5 4h3l1.5 4-2 1.5a11 11 0 0 0 5.5 5.5L16 13l4 1.5v3a2 2 0 0 1-2 2A14 14 0 0 1 4.5 6a2 2 0 0 1 2-2Z"/>`,
  ereport: `<path d="M6 3h9l4 4v14a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1Z"/><polyline points="15 3 15 7 19 7"/><line x1="8" y1="11" x2="16" y2="11"/><line x1="8" y1="15" x2="14" y2="15"/>`,
  flash: `<polygon points="13 2 4 14 11 14 10 22 20 10 13 10 13 2"/>`,
  livePhoto: `<circle cx="12" cy="12" r="2.5"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="9.5" stroke-dasharray="2.5 2.5"/>`,
  uvLight: `<circle cx="12" cy="12" r="4"/><line x1="12" y1="2" x2="12" y2="5"/><line x1="12" y1="19" x2="12" y2="22"/><line x1="2" y1="12" x2="5" y2="12"/><line x1="19" y1="12" x2="22" y2="12"/><line x1="4.9" y1="4.9" x2="7.1" y2="7.1"/><line x1="16.9" y1="16.9" x2="19.1" y2="19.1"/>`,
  switchCam: `<path d="M17 7h2a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2h2l1.5-2h7L17 7Z"/><path d="M9 13a3 3 0 0 1 5.2-2"/><polyline points="15 9 15 11.5 12.5 11.5"/>`,
  close: `<line x1="6" y1="6" x2="18" y2="18"/><line x1="18" y1="6" x2="6" y2="18"/>`,
  back: `<polyline points="15 18 9 12 15 6"/>`,
  battery: `<rect x="2" y="7" width="18" height="10" rx="2"/><rect x="4.5" y="9.5" width="11" height="5" rx="0.5" fill="currentColor" stroke="none"/><line x1="22" y1="10" x2="22" y2="14"/>`,
  attach: `<path d="m21 11-8.5 8.5a4.5 4.5 0 0 1-6.4-6.4L14.5 4.7a3 3 0 0 1 4.2 4.2l-8.4 8.4a1.5 1.5 0 0 1-2.1-2.1L15 8.4"/>`,
  soundOn: `<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M18.8 5.5a9.5 9.5 0 0 1 0 13"/>`,
  soundOff: `<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="22" y1="9" x2="16" y2="15"/><line x1="16" y1="9" x2="22" y2="15"/>`,
};

export function iconSvg(name, size = 22) {
  const inner = ICON_PATHS[name] || ICON_PATHS.camera;
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`;
}

export const ICON_NAMES = Object.freeze(Object.keys(ICON_PATHS));
