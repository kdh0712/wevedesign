import type { PostcodeData } from '../lib/site-address';

// Kakao's address search (postcode.map.kakao.com/guide): free, without a key. Its script is loaded the first time it is
// needed, so the screens that never search an address do not wait for it.

const SCRIPT_URL = 'https://t1.kakaocdn.net/mapjsapi/bundle/postcode/prod/postcode.v2.js';
const LOAD_TIMEOUT_MS = 10_000;

type PostcodeOptions = {
  oncomplete: (data: PostcodeData) => void;
  onresize?: (size: { height: number }) => void;
  width?: string;
  height?: string;
};
export type PostcodeConstructor = new (options: PostcodeOptions) => { embed: (element: HTMLElement, options?: { q?: string }) => void };

const constructorNow = () => (window as unknown as { kakao?: { Postcode?: PostcodeConstructor } }).kakao?.Postcode;

let loading: Promise<PostcodeConstructor> | null = null;

// A failed load is forgotten, so the next press tries again.
export function loadPostcode(): Promise<PostcodeConstructor> {
  const ready = constructorNow();
  if (ready) return Promise.resolve(ready);
  loading ??= new Promise<PostcodeConstructor>((resolve, reject) => {
    const script = document.createElement('script');
    const finish = () => {
      window.clearTimeout(timer);
      const loaded = constructorNow();
      if (loaded) return resolve(loaded);
      script.remove();
      loading = null;
      reject(new Error('postcode'));
    };
    const timer = window.setTimeout(finish, LOAD_TIMEOUT_MS);
    script.src = SCRIPT_URL;
    script.async = true;
    script.onload = finish;
    script.onerror = finish;
    document.head.append(script);
  });
  return loading;
}
