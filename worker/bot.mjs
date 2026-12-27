/* Telegram bot: house or something else -> which one -> what size -> the PDF. It keeps nothing about people. */
import { MODELS } from './bot-data.mjs';
const HOUSES = ['mini', 'classic', 'square', 'tall', 'wide', 'long', 'aframe', 'chapel'], OTHER = ['tree', 'man', 'sled', 'well'];
const ICON = { tree: '🎄', man: '🍪', sled: '🛷', well: '🪣', chapel: '⛪', aframe: '⛺', mini: '☕' };
const ru = (n, a, b, c) => (n % 10 === 1 && n % 100 !== 11 ? a : n % 10 > 1 && n % 10 < 5 && (n % 100 < 12 || n % 100 > 14) ? b : c);
const TEXT = {
  ru: { hi: 'Здравствуйте! Я присылаю бесплатные трафареты пряничных домиков в натуральную величину.\n\nЧто будем печь?', house: '🏠 Домик', other: '🎄 Не только домик', pickH: 'Какой домик?', pickO: 'Что выберем?', back: '← Назад', size: 'Какой размер?', S: ['', 'Обычный', 'Большой', 'Гигантский'], O: ['', 'Маленький', 'Средний', 'Большой'],
    pages: n => `${n} ${ru(n, 'лист', 'листа', 'листов')} A4`, done: 'Печатайте в масштабе 100 %. Для проверки на листе есть линейка: ровно 5 см.', more: 'Другой размер', again: 'Выбрать другое', own: '✏️ Свои размеры, окна и двери', cmd: 'Выбрать трафарет', fail: 'Файл не отправился. Попробуйте ещё раз чуть позже.' },
  en: { hi: 'Hello! I send free true-size gingerbread house templates.\n\nWhat shall we bake?', house: '🏠 A house', other: '🎄 Something else', pickH: 'Which house?', pickO: 'Which one?', back: '← Back', size: 'What size?', S: ['', 'Standard', 'Big', 'Giant'], O: ['', 'Small', 'Medium', 'Large'],
    pages: n => `${n} A4 ${n === 1 ? 'sheet' : 'sheets'}`, done: 'Print at 100% scale. There is a ruler on the sheet to check: exactly 5 cm.', more: 'Another size', again: 'Choose something else', own: '✏️ Your own size, windows and doors', cmd: 'Choose a template', fail: 'The file could not be sent. Please try again a little later.' },
};
const lang = u => (/^(ru|uk|be|kk)/.test((u && u.language_code) || '') ? 'ru' : 'en');
const hex = async s => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map(b => b.toString(16).padStart(2, '0')).join('');
const btn = (text, callback_data) => ({ text, callback_data });
const rows = a => a.reduce((r, b, i) => (i % 2 ? r[r.length - 1].push(b) : r.push([b]), r), []);
const start = l => ({ text: TEXT[l].hi, reply_markup: { inline_keyboard: [[btn(TEXT[l].house, 'c:h'), btn(TEXT[l].other, 'c:o')]] } });
const list = (l, kind) => ({ text: kind === 'h' ? TEXT[l].pickH : TEXT[l].pickO, reply_markup: { inline_keyboard: [...rows((kind === 'h' ? HOUSES : OTHER).map(m => btn(`${ICON[m] || '🏠'} ${MODELS[m][l][0]}`, 'm:' + m))), [btn(TEXT[l].back, 'c:s')]] } });

export async function handleBot(req, env, tg) {
  const site = new URL(req.url).origin, token = (env.BOT_TOKEN || '').trim();
  if (!token) return new Response('bot is off', { status: 503 });
  const call = tg || (async (method, body) => { const r = await fetch(`https://api.telegram.org/bot${token}/${method}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }); const j = await r.json(); if (!j.ok) console.error(method, j.description); return j; });
  const key = await hex('hook ' + token);
  /* opening this page once connects the bot to this site; opening it again changes nothing */
  if (new URL(req.url).pathname === '/api/bot/setup') {
    const r = await call('setWebhook', { url: site + '/api/bot', secret_token: key, allowed_updates: ['message', 'callback_query'] });
    for (const l of ['en', 'ru']) await call('setMyCommands', { commands: [{ command: 'start', description: TEXT[l].cmd }], ...(l === 'ru' && { language_code: 'ru' }) });
    return new Response(r.ok ? 'ok' : 'telegram said no', { status: r.ok ? 200 : 502 });
  }
  if (req.method !== 'POST' || req.headers.get('x-telegram-bot-api-secret-token') !== key) return new Response('no', { status: 403 });
  const u = await req.json(), ok = new Response('ok');
  if (u.message) { if (u.message.chat.type === 'private') await call('sendMessage', { chat_id: u.message.chat.id, ...start(lang(u.message.from)) }); return ok; }
  const q = u.callback_query; if (!q || !q.message) return ok;
  const chat_id = q.message.chat.id, l = lang(q.from), t = TEXT[l], [what, a, b] = String(q.data).split(':');
  await call('answerCallbackQuery', { callback_query_id: q.id });
  const show = body => (q.message.text ? call('editMessageText', { chat_id, message_id: q.message.message_id, ...body }) : call('sendMessage', { chat_id, ...body }));
  const send = async (m, k) => {
    const [name, , sizes] = MODELS[m][l], s = sizes.find(x => x[0] === k); if (!s) return;
    const own = [{ text: t.own, url: `${site}/#${m}` }], again = btn(t.again, 'c:s');
    const r = await call('sendDocument', { chat_id, document: `${site}/bot/${m}${k ? '-' + k : ''}-${l}.pdf`, caption: `${name}, ${s[1]}\n${t.pages(s[2])}\n\n${t.done}`, reply_markup: { inline_keyboard: [k ? [btn(t.more, 'm:' + m), again] : [again], own] } });
    if (!r.ok) await call('sendMessage', { chat_id, text: t.fail });
  };
  if (what === 'c') await show(a === 'h' || a === 'o' ? list(l, a) : start(l));
  else if (what === 'm' && Object.hasOwn(MODELS, a)) {
    const [name, note, sizes] = MODELS[a][l], one = sizes[0][0] === 0, names = HOUSES.includes(a) ? t.S : t.O;
    await call('sendPhoto', { chat_id, photo: `${site}/bot/${a}.jpg`, caption: `${name}\n${note}${one ? '' : '\n\n' + t.size}`,
      ...(!one && { reply_markup: { inline_keyboard: [...sizes.map(([k, d]) => [btn(`${names[k]}: ${d}`, `s:${a}:${k}`)]), [btn(t.back, HOUSES.includes(a) ? 'c:h' : 'c:o')]] } }) });
    if (one) await send(a, 0);
  } else if (what === 's' && Object.hasOwn(MODELS, a)) await send(a, +b);
  return ok;
}
