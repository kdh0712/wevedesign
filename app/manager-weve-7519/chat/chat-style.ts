// 현장 대화방 on two screens: the staff app (ivory and ink) and the PC console (blue grey). Same parts, two sets of colors.
// Text sizes on buttons are marked important because globals.css gives every button `font: inherit` outside any layer.
export type ChatLook = 'phone' | 'pc';

export const CHAT_STYLE = {
  phone: {
    page: 'bg-[#fffdf8]',
    line: 'border-[#f1ebe0]',
    ink: 'text-[#171512]',
    soft: 'text-[#625d54]',
    accent: 'text-[#8f6f43]',
    own: 'bg-[#f6efe3] text-[#171512]',
    other: 'border border-[#eadfcd] bg-white text-[#171512]',
    row: 'active:bg-[#faf6ef]',
    rowOn: 'bg-[#f6efe3]',
    field: 'border-[#d8d1c5] bg-white text-[#171512] placeholder:text-[#8b8276]',
    main: 'bg-[#171512] text-[#fffdf8]',
    badge: 'bg-[#171512] text-[#f1c76a]',
  },
  pc: {
    page: 'bg-white',
    line: 'border-[#d5dde2]',
    ink: 'text-[#171512]',
    soft: 'text-[#60717d]',
    accent: 'text-[#267d8c]',
    own: 'bg-[#edf8fb] text-[#171512]',
    other: 'border border-[#d5dde2] bg-[#f7fafb] text-[#171512]',
    row: 'hover:bg-[#f7fafb]',
    rowOn: 'bg-[#edf2f5]',
    field: 'border-[#d5dde2] bg-white text-[#171512] placeholder:text-[#60717d]',
    main: 'bg-[#273541] text-white',
    badge: 'bg-[#b42318] text-white',
  },
} as const;

const zone = { timeZone: 'Asia/Seoul' } as const;
const timeFormat = new Intl.DateTimeFormat('ko-KR', { ...zone, hour: 'numeric', minute: '2-digit' });
const dayFormat = new Intl.DateTimeFormat('ko-KR', { ...zone, month: 'long', day: 'numeric', weekday: 'long' });
const keyFormat = new Intl.DateTimeFormat('en-CA', { ...zone, year: 'numeric', month: '2-digit', day: '2-digit' });

const written = (iso: string, format: Intl.DateTimeFormat) => {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? '' : format.format(date);
};
export const chatTime = (iso: string) => written(iso, timeFormat);
export const chatDay = (iso: string) => written(iso, dayFormat);
export const chatDayKey = (iso: string) => written(iso, keyFormat);

// In the list: the time today, 어제, or the day.
export function chatListTime(iso: string, now = new Date()): string {
  const day = chatDayKey(iso);
  if (!day) return '';
  if (day === keyFormat.format(now)) return chatTime(iso);
  if (day === keyFormat.format(new Date(now.getTime() - 86400000))) return '어제';
  const [year, month, date] = day.split('-');
  const short = `${Number(month)}/${Number(date)}`;
  return day.slice(0, 4) === keyFormat.format(now).slice(0, 4) ? short : `${year.slice(2)}/${short}`;
}
