'use strict';
/* Blackjack – állapotgép + húzás (drag) vezérlés */
const $ = id => document.getElementById(id);
const SUITS = ['♠','♥','♦','♣'], RANKS = ['A','2','3','4','5','6','7','8','9','10','J','Q','K'];
const START = 50, DECKS = 6, CUT = 78;               // kezdő bankroll, 6 paklis shoe, cut card
const RM = matchMedia('(prefers-reduced-motion: reduce)');
const sleep = ms => new Promise(r => setTimeout(r, RM.matches ? 0 : ms));
const rnd = n => crypto.getRandomValues(new Uint32Array(1))[0] % n;
const money = n => '$' + (Number.isInteger(n) ? n : n.toFixed(2));
const shoeEl = $('shoe'), pZone = $('pZone');
/* ---- Nyelvek (HU / EN) ---- */
const I18N = {
  hu: {bankroll: 'Egyenleg', dealer: 'Osztó', you: 'Te', wager: 'Tét:', clear: 'Törlés', deal: 'Osztás',
    stand: 'Megáll', dbl: 'Duplázás', shoe: 'Pakli', soft: 'Soft ', bustTag: 'BESOKALLT',
    keys: 'Billentyűk: L – lapkérés · M – megáll · D – duplázás · Enter – osztás',
    overTitle: 'Egyenleg: $0', overText: 'Elfogyott az egyenleged. Indulhat egy új játék $50-ról?', again: 'Újrakezdés', drag: 'Húzz lapot ↓',
    start: 'Tedd meg a tétet, majd nyomd meg az Osztás gombot.', newGame: 'Új játék! Tedd meg a tétet.',
    reshuffle: 'Új pakli megkeverve…', dealing: 'Osztás…', yourTurn: 'Húzz lapot a pakliból, vagy válassz: Megáll / Duplázás',
    hint: 'Húzd a lapot a kezed fölé (lapkérés)!', bust: 'Besokalltál ({p}) · −{m}', bj: 'BLACKJACK! 3:2 · +{m}',
    dbj: 'Az osztónak blackjackje van · −{m}', dbust: 'Az osztó besokallt · +{m}', win: 'Nyertél · +{m}',
    push: 'DÖNTETLEN · a tét visszajár', lose: 'Vesztettél · −{m}'},
  en: {bankroll: 'Bankroll', dealer: 'Dealer', you: 'You', wager: 'Wager:', clear: 'Clear', deal: 'Deal',
    stand: 'Stand', dbl: 'Double Down', shoe: 'Shoe', soft: 'Soft ', bustTag: 'BUST',
    keys: 'Keys: H – Hit · S – Stand · D – Double Down · Enter – Deal',
    overTitle: 'Bankroll: $0', overText: 'You are out of money. Start a new game with $50?', again: 'Play again', drag: 'HIT ↓ drag',
    start: 'Place your wager, then press Deal.', newGame: 'New game! Place your wager.',
    reshuffle: 'Shuffling a new shoe…', dealing: 'Dealing…', yourTurn: 'Drag a card from the shoe (Hit), or choose Stand / Double Down',
    hint: 'Drag the card over your hand (Hit)!', bust: 'BUST ({p}) · −{m}', bj: 'BLACKJACK! 3:2 · +{m}',
    dbj: 'Dealer has blackjack · −{m}', dbust: 'Dealer busts · +{m}', win: 'You win · +{m}',
    push: 'PUSH · wager returned', lose: 'You lose · −{m}'}
};
let lang = 'hu', said = ['start', '', {}];
try { const s = localStorage.getItem('bj-lang'); if (Object.hasOwn(I18N, s)) lang = s; } catch {}
const tr = (k, v = {}) => I18N[lang][k].replace(/\{(\w+)\}/g, (_, n) => v[n]);
// phase: bet → deal → player → dealer → done → bet.  busy = zárolt (animáció / feldolgozás)
const S = {bank: START, wager: 5, last: 5, phase: 'bet', busy: false, settled: true, hide: false, shoe: [], p: [], d: []};

function shuffle() {                                 // Fisher–Yates, crypto RNG
  S.shoe = [];
  for (let i = 0; i < DECKS; i++) for (const s of SUITS) for (const r of RANKS) S.shoe.push({r, s});
  for (let i = S.shoe.length - 1; i > 0; i--) { const j = rnd(i + 1); [S.shoe[i], S.shoe[j]] = [S.shoe[j], S.shoe[i]]; }
}
function score(h) {                                  // soft/hard összeg
  let t = 0, a = 0;
  for (const c of h) { if (c.r === 'A') { a++; t += 11; } else t += ['10','J','Q','K'].includes(c.r) ? 10 : +c.r; }
  while (t > 21 && a) { t -= 10; a--; }
  return {t, soft: a > 0};
}
const nat = h => h.length === 2 && score(h).t === 21;  // natural blackjack
function label(h, hide) {
  if (!h.length) return '';
  if (hide) return score([h[0]]).t;
  const s = score(h);
  return s.t > 21 ? tr('bustTag') : nat(h) ? 'BLACKJACK' : (s.soft && s.t < 21 ? tr('soft') : '') + s.t;
}
const totals = () => { $('pTot').textContent = label(S.p); $('dTot').textContent = label(S.d, S.hide); };

function mk(c, down) {
  const e = document.createElement('div'); e.className = 'slot';
  e.innerHTML = `<div class="card${down ? ' down' : ''}"><div class="face front${c.s === '♥' || c.s === '♦' ? ' red' : ''}"><span>${c.r}</span><i>${c.s}</i><span>${c.r}</span></div><div class="face back"></div></div>`;
  return e;
}
async function give(hand, box, down = false) {       // lap a shoe-ból, repülő animációval
  const c = S.shoe.pop(); hand.push(c); if (down) S.hide = true;
  const el = mk(c, down); box.append(el); totals(); ui();
  const a = shoeEl.getBoundingClientRect(), b = el.getBoundingClientRect();
  await el.animate([{transform: `translate(${a.left - b.left}px,${a.top - b.top}px) rotate(-14deg) scale(.85)`, opacity: .3}, {transform: 'none', opacity: 1}],
    {duration: RM.matches ? 0 : 340, easing: 'cubic-bezier(.2,.8,.2,1)'}).finished;
}

let shown = START, tk = 0;                           // egyenleg count-up animáció
function setBank() {
  const from = shown, to = S.bank, t0 = performance.now(), id = ++tk; shown = to;
  const step = t => { const k = RM.matches ? 1 : Math.min(1, (t - t0) / 450);
    $('bank').textContent = money(Math.round((from + (to - from) * k) * 100) / 100);
    if (k < 1 && id === tk) requestAnimationFrame(step); };
  requestAnimationFrame(step);
}
function say(k, cls = '', v = {}) { said = [k, cls, v]; const b = $('banner'); b.textContent = tr(k, v); b.className = 'banner ' + cls; void b.offsetWidth; b.classList.add('pop'); }
const showWager = () => { $('bet').textContent = money(S.wager); };

function ui() {                                      // minden gomb állapota egy helyen
  const bet = S.phase === 'bet', play = S.phase === 'player' && !S.busy;
  $('betP').hidden = !bet; $('actP').hidden = bet;
  document.querySelectorAll('.chip').forEach(b => b.disabled = S.wager + +b.dataset.v > S.bank);
  $('deal').disabled = $('clear').disabled = S.wager < 1;
  $('max').disabled = S.wager >= Math.floor(S.bank);
  $('stand').disabled = !play; $('dbl').disabled = !(play && S.p.length === 2 && S.bank >= S.wager);
  shoeEl.classList.toggle('ready', play);
  $('shoeN').textContent = play ? tr('drag') : tr('shoe') + ' ' + S.shoe.length;
}

async function deal() {
  if (S.phase !== 'bet' || S.busy || S.wager < 1 || S.wager > S.bank) return;
  S.phase = 'deal'; S.busy = true; S.settled = false; S.hide = false; S.last = S.wager; S.bank -= S.wager;
  S.p = []; S.d = []; $('pHand').replaceChildren(); $('dHand').replaceChildren(); $('pHand').classList.remove('win');
  setBank(); totals(); ui();
  if (S.shoe.length < CUT) { shuffle(); say('reshuffle'); await sleep(700); }
  say('dealing');
  await give(S.p, $('pHand')); await give(S.d, $('dHand')); await give(S.p, $('pHand')); await give(S.d, $('dHand'), true);
  if (nat(S.p) || nat(S.d)) return settle();
  S.phase = 'player'; S.busy = false;
  say('yourTurn'); ui();
}
async function hit() {
  if (S.phase !== 'player' || S.busy) return;
  S.busy = true; ui();
  await give(S.p, $('pHand'));
  const t = score(S.p).t;
  if (t > 21) return settle();                       // bust
  if (t === 21) return dealerTurn();                 // 21-nél automatikus Stand
  S.busy = false; ui();
}
async function stand() {
  if (S.phase !== 'player' || S.busy) return;
  S.busy = true; ui(); await dealerTurn();
}
async function dbl() {
  if (S.phase !== 'player' || S.busy || S.p.length !== 2 || S.bank < S.wager) return;
  S.busy = true; S.bank -= S.wager; S.wager *= 2; setBank(); showWager(); ui();
  await give(S.p, $('pHand'));
  return score(S.p).t > 21 ? settle() : dealerTurn();
}
async function reveal() {
  S.hide = false; document.querySelector('#dHand .card.down')?.classList.remove('down'); totals(); await sleep(550);
}
async function dealerTurn() {                        // az osztó minden 17-nél megáll (S17)
  S.phase = 'dealer'; ui(); await reveal();
  while (score(S.d).t < 17) { await sleep(300); await give(S.d, $('dHand')); }
  return settle();
}
async function settle() {                            // a kifizetés körönként pontosan egyszer fut le
  if (S.settled) return; S.settled = true; S.phase = 'done'; ui();
  if (S.hide) await reveal();
  const p = score(S.p).t, d = score(S.d).t, w = S.wager; let pay = 0, k, cls; const v = {m: money(w)};
  if (p > 21) { k = 'bust'; v.p = p; cls = 'lose'; }
  else if (nat(S.p) && !nat(S.d)) { pay = w * 2.5; k = 'bj'; v.m = money(w * 1.5); cls = 'win'; }
  else if (nat(S.d) && !nat(S.p)) { k = 'dbj'; cls = 'lose'; }
  else if (d > 21) { pay = w * 2; k = 'dbust'; cls = 'win'; }
  else if (p > d) { pay = w * 2; k = 'win'; cls = 'win'; }
  else if (p === d) { pay = w; k = 'push'; cls = 'push'; }
  else { k = 'lose'; cls = 'lose'; }
  S.bank = Math.round((S.bank + pay) * 100) / 100; setBank();
  $('pHand').classList.toggle('win', cls === 'win'); say(k, cls, v);
  S.wager = Math.min(S.last, Math.floor(S.bank)); showWager();
  S.phase = 'bet'; S.busy = false; ui();
  if (S.bank < 1) setTimeout(() => { $('over').hidden = false; }, 1100);
}

/* ---- Húzás: a shoe tetejéről a saját kéz fölé (Pointer Events: egér + érintés) ---- */
let drag = null;
const inside = (e, r, m = 24) => e.clientX > r.left - m && e.clientX < r.right + m && e.clientY > r.top - m && e.clientY < r.bottom + m;
shoeEl.addEventListener('pointerdown', e => {
  if (S.phase !== 'player' || S.busy || drag || e.button > 0) return;
  const r = shoeEl.getBoundingClientRect(), g = document.createElement('div');
  g.className = 'ghost'; Object.assign(g.style, {left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px'});
  document.body.append(g); shoeEl.setPointerCapture(e.pointerId);
  drag = {g, x: e.clientX, y: e.clientY, moved: false}; pZone.classList.add('drop');
});
shoeEl.addEventListener('pointermove', e => {
  if (!drag) return;
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
  if (Math.hypot(dx, dy) > 6) drag.moved = true;
  drag.g.style.transform = `translate(${dx}px,${dy}px) rotate(${dx / 20}deg)`;
  pZone.classList.toggle('hot', inside(e, pZone.getBoundingClientRect()));
});
const endDrag = e => {
  if (!drag) return;
  const {g, moved} = drag, ok = e.type === 'pointerup' && inside(e, pZone.getBoundingClientRect());
  drag = null; pZone.classList.remove('drop', 'hot');
  if (ok) { g.remove(); hit(); return; }
  if (!moved) say('hint');
  g.animate([{transform: g.style.transform || 'none'}, {transform: 'none'}], {duration: RM.matches ? 0 : 180}).finished.then(() => g.remove());
};
shoeEl.addEventListener('pointerup', endDrag); shoeEl.addEventListener('pointercancel', endDrag);

/* ---- Gombok, billentyűk ---- */
document.querySelectorAll('.chip').forEach(b => b.onclick = () => {
  const v = +b.dataset.v; if (S.phase === 'bet' && S.wager + v <= S.bank) { S.wager += v; showWager(); ui(); }
});
$('clear').onclick = () => { if (S.phase === 'bet') { S.wager = 0; showWager(); ui(); } };
$('max').onclick = () => { if (S.phase === 'bet') { S.wager = Math.floor(S.bank); showWager(); ui(); } };
$('deal').onclick = deal; $('stand').onclick = stand; $('dbl').onclick = dbl;
$('again').onclick = () => {
  Object.assign(S, {bank: START, wager: 5, last: 5, phase: 'bet', busy: false, settled: true, hide: false, p: [], d: []});
  $('over').hidden = true; $('pHand').replaceChildren(); $('dHand').replaceChildren(); $('pHand').classList.remove('win');
  totals(); setBank(); showWager(); say('newGame'); ui();
};
document.addEventListener('click', e => e.target.closest('button')?.blur());
addEventListener('keydown', e => {
  if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
  const k = e.key.toLowerCase();
  if (k === 'h' || k === 'l') hit(); else if (k === 's' || k === 'm') stand(); else if (k === 'd') dbl(); else if (k === 'enter') deal();
});

shuffle(); showWager(); say('start'); ui();

/* ---- Nyelvváltás (zászlók) ---- */
function applyLang() {
  document.documentElement.lang = lang;
  document.querySelectorAll('[data-i18n]').forEach(e => { e.textContent = tr(e.dataset.i18n); });
  document.querySelectorAll('.lang button').forEach(b => b.setAttribute('aria-pressed', b.dataset.lang === lang));
  $('banner').textContent = tr(said[0], said[2]); totals(); ui();
}
document.querySelectorAll('.lang button').forEach(b => b.onclick = () => {
  lang = b.dataset.lang; try { localStorage.setItem('bj-lang', lang); } catch {} applyLang();
});
applyLang();
