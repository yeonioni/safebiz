import { cp, mkdir, writeFile } from 'node:fs/promises';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '';
const legacyRole = () => {
  try {
    return JSON.parse(Buffer.from(key.split('.')[1], 'base64url')).role;
  } catch {
    return null;
  }
};

if (Boolean(url) !== Boolean(key)) throw new Error('Supabase URL과 공개 키를 함께 설정해 주세요.');
if (process.env.VERCEL === '1' && !url) throw new Error('Vercel에 Supabase URL과 공개 키를 설정해 주세요.');
if (key && !key.startsWith('sb_publishable_') && legacyRole() !== 'anon') {
  throw new Error('Supabase publishable 키 또는 legacy anon 키를 사용해 주세요.');
}
if (url && new URL(url).protocol !== 'https:' && !['localhost', '127.0.0.1'].includes(new URL(url).hostname)) {
  throw new Error('Supabase URL은 HTTPS가 필요합니다.');
}

await mkdir(new URL('../dist/', import.meta.url), { recursive: true });
await cp(new URL('../public/', import.meta.url), new URL('../dist/', import.meta.url), { recursive: true });
await writeFile(new URL('../dist/runtime-config.mjs', import.meta.url),
  `export default ${JSON.stringify(url ? { url, key } : null)};\n`);
