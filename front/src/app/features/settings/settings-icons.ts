import { cxChevronRightPath } from '@creatix/components';

export const settingsIcons = {
  gear: 'M10 2h4l.7 3 2 .9 2.7-1.4 2.1 3.6-2.2 2v3l2.2 2-2.1 3.6-2.7-1.4-2 .9-.7 3h-4l-.7-3-2-.9-2.7 1.4-2.1-3.6 2.2-2v-3l-2.2-2 2.1-3.6L7.3 6l2-.9z M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
  building: 'M3 21h18M5 21V3h10v18M15 9h5v12M8 7h1m3 0h1M8 11h1m3 0h1M8 15h1m3 0h1',
  shield: 'M12 3 21 7v5c0 5-5 8-9 10-4-2-9-5-9-10V7z M8 12l3 3 5-6',
  layers: 'm12 3 10 5-10 5L2 8z M2 12l10 5 10-5M2 16l10 5 10-5',
  brush: 'm13 13 8-9-2-2-9 8m3 3-3-3M10 10c-4-1-5 2-5 4 0 3-2 5-3 5 5 2 10-1 10-5',
  coins: 'M20 6c0 2-4 4-8 4S4 8 4 6s4-4 8-4 8 2 8 4z M4 6v12c0 2 4 4 8 4s8-2 8-4V6M4 12c0 2 4 4 8 4s8-2 8-4',
  cart: 'M2 3h3l3 12h12l2-9H6M9 21h.01M19 21h.01',
  sliders: 'M3 6h18M3 12h18M3 18h18M8 3v6m8 0v6m-6 0v6',
  palette: 'M12 3C4 3 2 8 2 12c0 6 5 9 9 9 2 0 2-2 1-3s0-3 2-3h3c6 0 7-12-5-12z M6 10h.01M9 6h.01M14 6h.01M18 10h.01',
  box: 'm12 2 9 5v10l-9 5-9-5V7z M3 7l9 5 9-5M12 12v10',
  ruler: 'm3 16 13-13 5 5L8 21z M7 12l3 3m1-7 3 3m1-7 3 3',
  users: 'M14 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0z M2 21v-2a8 8 0 0 1 16 0v2 M17 4a4 4 0 0 1 0 8m3 3a6 6 0 0 1 2 5v1',
  clock: 'M12 2a10 10 0 1 1 0 20 10 10 0 0 1 0-20z M12 6v6l4 2',
  pin: 'M12 22s8-8 8-13A8 8 0 0 0 4 9c0 5 8 13 8 13z M15 9a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
  exchange: 'M3 7h18l-4-4m4 4-4 4M21 17H3l4-4m-4 4 4 4',
  truck: 'M2 5h13v13H2z M15 9h4l3 4v5h-7M7 20h.01M19 20h.01',
  megaphone: 'M3 9h5l12-6v18L8 15H3z M8 15l2 6',
  undo: 'M3 10h10a7 7 0 1 1 0 14M3 10l5-5m-5 5 5 5',
  list: 'M3 4h18v16H3z M6 8h12M6 12h12M6 16h12',
  chevron: cxChevronRightPath,
  user: 'M16 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0z M4 21v-2a8 8 0 0 1 16 0v2',
  search: 'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0z M15 15l5 5',
};

export type SettingsIcon = keyof typeof settingsIcons;
