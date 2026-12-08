/**
 * One small, hand-drawn icon set (24-unit grid, 1.6 stroke, round joins) shared by
 * the server renderer and the client. Plain strings so both sides can inline them;
 * every icon inherits `currentColor` and is decorative unless the caller labels it.
 */
const svg = (body: string, size = 16) =>
  `<svg class="i" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;

const P = {
  search: '<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/>',
  theme: '<circle cx="12" cy="12" r="8.5"/><path d="M12 3.5a8.5 8.5 0 0 1 0 17z" fill="currentColor" stroke="none"/>',
  bookmark: '<path d="M7 3.5h10a.5.5 0 0 1 .5.5v16.2a.3.3 0 0 1-.5.2L12 16.8l-5 3.6a.3.3 0 0 1-.5-.2V4a.5.5 0 0 1 .5-.5z"/>',
  external: '<path d="M8 16 16.5 7.5M9.5 7.5h7v7"/>',
  link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
  list: '<path d="M4 6.5h16M4 12h16M4 17.5h16"/>',
  grid: '<rect x="4" y="4" width="6.5" height="6.5" rx="1"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1"/>',
  reels: '<rect x="6.5" y="3.5" width="11" height="17" rx="2"/><path d="M3.5 6v12M20.5 6v12"/>',
  paper: '<path d="M6.5 3.5h8l3 3v14h-11z"/><path d="M9.5 10.5h5M9.5 14h5M9.5 17.5h3"/>',
  release: '<path d="M12 20.5v-13M7 12l5-5 5 5"/><path d="M5 3.5h14"/>',
  thread: '<path d="M4.5 5.5h15v10h-8l-4.5 3.5v-3.5h-2.5z"/>',
  post: '<path d="M14.5 5.5l4 4L9 19H5v-4z"/><path d="M12.5 7.5l4 4"/>',
  book: '<path d="M4.5 5.5c2.8-1.2 5.3-1 7.5.8 2.2-1.8 4.7-2 7.5-.8v13c-2.8-1.2-5.3-1-7.5.8-2.2-1.8-4.7-2-7.5-.8z"/><path d="M12 6.3v13"/>',
  hash: '<path d="M9.5 4 8 20M16 4l-1.5 16M4.5 9h15M4 15h15"/>',
  flask: '<path d="M9.5 3.5h5M10.5 3.5v6L5 19a1 1 0 0 0 .9 1.5h12.2A1 1 0 0 0 19 19l-5.5-9.5v-6"/><path d="M7.5 15h9"/>',
  feed: '<path d="M4.5 5.5h15M4.5 10.5h15M4.5 15.5h9M4.5 20h6"/>',
  arrowRight: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  arrowLeft: '<path d="M19 12H5M11 6l-6 6 6 6"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  play: '<path d="M8 5.5v13l10-6.5z" fill="currentColor"/>',
  pause: '<path d="M8.5 5.5v13M15.5 5.5v13"/>',
  reset: '<path d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3M4.5 4v4h4"/>',
  dice: '<rect x="4" y="4" width="16" height="16" rx="3"/><circle cx="9" cy="9" r="1" fill="currentColor"/><circle cx="15" cy="15" r="1" fill="currentColor"/><circle cx="15" cy="9" r="1" fill="currentColor"/><circle cx="9" cy="15" r="1" fill="currentColor"/>',
  command: '<path d="M9 9V6.5A2.5 2.5 0 1 0 6.5 9H17.5A2.5 2.5 0 1 0 15 6.5v11a2.5 2.5 0 1 0 2.5-2.5h-11A2.5 2.5 0 1 0 9 17.5z"/>',
  status: '<path d="M3.5 12h4l2.5-6 4 12 2.5-6h4"/>',
  info: '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5.5M12 7.8v.2"/>',
  step: '<path d="M6 5.5v13l9-6.5zM18 5.5v13"/>',
  terminal: '<path d="M5 7.5 9.5 12 5 16.5M12 17h7"/>',
  chevronDown: '<path d="m6.5 9.5 5.5 5.5 5.5-5.5"/>',
  alert: '<path d="M10.7 4.7a1.5 1.5 0 0 1 2.6 0l7.4 13a1.5 1.5 0 0 1-1.3 2.3H4.6a1.5 1.5 0 0 1-1.3-2.3z"/><path d="M12 9.5v4.5M12 16.8v.2"/>',
  bulb: '<path d="M9.5 18h5M10.5 21h3"/><path d="M12 3.5a5.5 5.5 0 0 0-3.3 9.9c.5.4.8 1 .8 1.6V15h5c0-.6.3-1.2.8-1.6A5.5 5.5 0 0 0 12 3.5z"/>',
  sliders: '<path d="M4 7.5h9M17 7.5h3M4 16.5h3M11 16.5h9"/><circle cx="15" cy="7.5" r="2"/><circle cx="9" cy="16.5" r="2"/>',
  ruler: '<rect x="3.5" y="8" width="17" height="8" rx="1.5"/><path d="M7.5 8v3M11 8v4.5M14.5 8v3M18 8v4.5"/>',
  home: '<path d="M4 10.5 12 4l8 6.5V19a1 1 0 0 1-1 1h-4.5v-5.5h-5V20H5a1 1 0 0 1-1-1z"/>',
  compass: '<circle cx="12" cy="12" r="8.5"/><path d="m15.5 8.5-2 5-5 2 2-5z"/>',
  share: '<path d="M12 3.5v11M7.5 8 12 3.5 16.5 8"/><path d="M5 12.5V19a1.5 1.5 0 0 0 1.5 1.5h11A1.5 1.5 0 0 0 19 19v-6.5"/>',
  comment: '<path d="M12 19.5c4.7 0 8.5-3.3 8.5-7.5S16.7 4.5 12 4.5 3.5 7.8 3.5 12c0 1.6.5 3 1.4 4.2L4 20l4.3-1.2c1.1.4 2.4.7 3.7.7z"/>',
  up: '<path d="M12 5 5.5 13h4v6h5v-6h4z"/>',
  stack: '<rect x="7.5" y="3.5" width="13" height="13" rx="2"/><path d="M4.5 7.5v11a2 2 0 0 0 2 2h11"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  chevronLeft: '<path d="m14.5 6-6 6 6 6"/>',
  chevronRight: '<path d="m9.5 6 6 6-6 6"/>',
  sparkle: '<path d="M12 3.5c.6 4.3 2.2 5.9 6.5 6.5-4.3.6-5.9 2.2-6.5 6.5-.6-4.3-2.2-5.9-6.5-6.5 4.3-.6 5.9-2.2 6.5-6.5zM18.5 15.5c.3 1.9 1 2.6 3 3-2 .3-2.7 1-3 3-.3-2-1-2.7-3-3 2-.4 2.7-1.1 3-3z"/>',
  more: '<circle cx="6" cy="12" r="1.2" fill="currentColor"/><circle cx="12" cy="12" r="1.2" fill="currentColor"/><circle cx="18" cy="12" r="1.2" fill="currentColor"/>',
} as const;

export type IconName = keyof typeof P;
export const icon = (name: IconName, size = 16): string => svg(P[name], size);

/** The brand mark: a stepped line climbing out of a frame. Reads at 16px. */
export const MARK = `<svg class="mark" width="20" height="20" viewBox="0 0 20 20" aria-hidden="true"><rect x=".75" y=".75" width="18.5" height="18.5" rx="4.5" fill="currentColor"/><path d="M4.5 14h3.25v-3.25H11V7.5h4.5" fill="none" stroke="var(--bg)" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
