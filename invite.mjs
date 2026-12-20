import { createHmac } from 'node:crypto';
const [base, room] = process.argv.slice(2);
const secret = process.env.MEET_SIGN_SECRET;
if (!secret || !base || !/^[a-z0-9-]{1,80}$/.test(room || '')) {
  throw Error('Set MEET_SIGN_SECRET and supply a base URL and lowercase room slug');
}
const exp = Math.floor(Date.now() / 1000) + 10800;
const sig = createHmac('sha256', secret).update(`${room}|${exp}`).digest('base64url').slice(0, 16);
const link = new URL('/rooms/' + room, base);
link.searchParams.set('k', exp.toString(36) + '.' + sig);
console.log(link.href);
