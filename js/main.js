// Chuyển màn, bàn phím, HUD, phòng online và vòng lặp game.
'use strict';

const $ = (id) => document.getElementById(id);

// ---------- Lưu tiến trình ----------
const SAVE_KEY = 'cook-prototype';
let save = { stars: {}, best: {}, unlockAll: false };
try { save = { ...save, ...JSON.parse(localStorage.getItem(SAVE_KEY)) }; } catch { /* chưa có hoặc hỏng */ }
function persist() { try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch { /* bị chặn */ } }

const isUnlocked = (i) => i === 0 || save.unlockAll || (save.stars[MAPS[i - 1].id] || 0) >= 1;
const starText = (n) => '★'.repeat(n) + '☆'.repeat(3 - n);

// ---------- Trạng thái ----------
let localPlayers = 1;                          // chơi một máy: 1 hoặc 2 người
let room = { count: 1, you: 0, playing: false };  // thông tin phòng để hiển thị
let game = null, me = -1, mapIndex = 0;
let paused = false, finished = false, countdown = 0, lastTime = 0, sendTimer = 0;

const isHost = () => Net.role === 'host';
const isGuest = () => Net.role === 'guest';

// ---------- Chuyển màn ----------
function showScreen(name) {
  for (const s of ['home', 'maps', 'play']) $('screen-' + s).hidden = s !== name;
  if (name !== 'play') game = null;
  closeDialog();
  if (name === 'maps') {
    if (isHost()) {
      for (const g of Net.guests) { g.slot = 0; g.input = null; }
      Net.broadcast({ t: 'maps' });
      sendRoom();
    }
    renderMaps();
  }
}

function goHome(message = '') {
  Net.leave();
  showScreen('home');
  homeBusy(false, message);
}

function homeBusy(busy, message) {
  for (const id of ['btn-create', 'btn-join']) $(id).disabled = busy;
  $('home-msg').textContent = message;
}

function renderMaps() {
  const locked = isGuest();   // chỉ chủ phòng được chọn map
  $('map-list').replaceChildren(...MAPS.map((map, i) => {
    const open = isUnlocked(i);
    const card = document.createElement('button');
    card.className = 'map-card';
    card.disabled = locked || !open;
    card.innerHTML = `<canvas width="${COLS * TILE / 2}" height="${ROWS * TILE / 2}"></canvas>
      <strong>${i + 1}. ${map.name}</strong>
      <span>${open || locked ? starText(save.stars[map.id] || 0) : 'Cần 1 sao ở map trước'}</span>
      <small>Món: ${map.recipes.map((r) => RECIPES[r].name).join(', ')}</small>
      <small>Điểm cao nhất: ${save.best[map.id] || 0}</small>`;
    const c = card.querySelector('canvas').getContext('2d');
    c.scale(.5, .5);
    new Game(map, 1).grid.flat().forEach((t) => drawTile(c, t, false));
    card.onclick = () => startMap(i);
    return card;
  }));
  $('btn-unlock').hidden = save.unlockAll || locked;
  $('btn-maps-back').textContent = Net.role ? 'Rời phòng' : 'Quay lại';
  renderRoom();
}

function renderRoom() {
  $('room').hidden = !Net.role;
  if (!Net.role) return;
  $('room-code').textContent = Net.code;
  $('room-players').innerHTML = [0, 1, 2, 3].map((i) => i < room.count
    ? `<li style="background:${PLAYER_COLORS[i]}">P${i + 1}${i === room.you ? ' (bạn)' : ''}</li>`
    : '<li class="empty">Trống</li>').join('');
  $('room-note').textContent = isHost()
    ? (room.count > 1 ? 'Chọn map để bắt đầu cho cả phòng.' : 'Gửi mã phòng cho bạn bè, đủ người thì chọn map.')
    : (room.playing ? 'Phòng đang chơi dở, bạn sẽ vào ở ván sau.' : 'Chờ chủ phòng chọn map.');
  $('btn-copy').hidden = !isHost();
}

// ---------- Hộp thoại ----------
let dialogEscape = null;
function openDialog(html, buttons, onEscape = null) {
  down.clear(); pressed.clear();
  $('dialog').innerHTML = html;
  const row = document.createElement('div');
  row.className = 'row';
  buttons.forEach(([label, fn], i) => {
    const b = document.createElement('button');
    b.textContent = label;
    if (i === 0) b.className = 'primary';
    b.onclick = fn;
    row.append(b);
  });
  $('dialog').append(row);
  $('overlay').hidden = false;
  dialogEscape = onEscape;
  row.firstChild.focus();
}
function closeDialog() {
  $('overlay').hidden = true;
  dialogEscape = null;
  document.activeElement.blur();
}

function showHelp() {
  openDialog(`<h2>Cách chơi</h2>
    <ol>
      <li>Lấy nguyên liệu từ thùng, đặt lên thớt rồi giữ phím cắt.</li>
      <li>Món cần nấu: cho đồ đã cắt lên bếp, chờ chín rồi lấy ra trước khi cháy.</li>
      <li>Lấy đĩa, gom đủ thành phần rồi mang tới ô Trả món.</li>
      <li>Trả càng nhanh càng nhiều tiền thưởng. Đơn quá giờ bị trừ ${CONFIG.latePenalty} điểm.</li>
    </ol>
    <p><b>Online hoặc 1 người:</b> WASD hay mũi tên để đi, F hoặc K nhặt/đặt, giữ G hoặc L để cắt.</p>
    <p><b>2 người chung máy:</b> P1 dùng WASD, F, G. P2 dùng mũi tên, K, L.</p>
    <p>Vuông = sống, 4 mảnh = đã cắt, tròn = chín, tròn đen = cháy. Esc mở menu.</p>`,
    [['Đã hiểu', closeDialog]], closeDialog);
}

// ---------- Bàn phím ----------
const KEYS = [
  { up: 'KeyW', down: 'KeyS', left: 'KeyA', right: 'KeyD', grab: 'KeyF', act: 'KeyG' },
  { up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight', grab: 'KeyK', act: 'KeyL' },
];
const down = new Set(), pressed = new Set();

addEventListener('keydown', (e) => {
  if (e.code === 'Escape' && !e.repeat) {
    if (dialogEscape) dialogEscape();
    else if (game && !finished && $('overlay').hidden) openMenu();
    return;
  }
  if (!game || !$('overlay').hidden || e.ctrlKey || e.metaKey || e.altKey) return;
  if (KEYS.some((k) => Object.values(k).includes(e.code))) {
    e.preventDefault();
    if (!e.repeat) pressed.add(e.code);
    down.add(e.code);
  }
});
addEventListener('keyup', (e) => down.delete(e.code));
addEventListener('blur', () => {
  down.clear();
  // Online thì không dừng cả phòng chỉ vì bấm sang cửa sổ gọi video
  if (game && !finished && !paused && !Net.role) pause();
});
document.addEventListener('visibilitychange', () => {
  // Tab bị ẩn thì trình duyệt ngừng vòng lặp, game của cả phòng đứng theo nên báo dừng luôn
  if (document.hidden && isHost() && game && !finished && !paused) pause();
});

// Bộ phím cho từng người chơi trên máy này
function readInputs() {
  const sets = !Net.role && localPlayers === 2 ? KEYS.map((k) => [k]) : [KEYS];
  const inputs = sets.map((ks) => {
    const held = (n) => ks.some((k) => down.has(k[n])) ? 1 : 0;
    return {
      x: held('right') - held('left'),
      y: held('down') - held('up'),
      grab: ks.some((k) => pressed.has(k.grab)),
      act: !!held('act'),
    };
  });
  pressed.clear();
  return inputs;
}

// ---------- Màn chơi ----------
const canvas = $('canvas'), ctx = canvas.getContext('2d');
canvas.width = COLS * TILE * 2;   // gấp đôi để chữ nét trên màn hình lớn
canvas.height = ROWS * TILE * 2;
ctx.scale(2, 2);

// Chủ phòng hoặc chơi một máy
function startMap(i) {
  let count = localPlayers;
  if (isHost()) {
    count = Net.guests.length + 1;
    Net.guests.forEach((g, n) => {
      g.slot = n + 1;
      g.input = null;
      g.conn.send({ t: 'start', map: i, count, you: g.slot });
    });
  }
  beginGame(i, count, isHost() ? 0 : -1);
}

function beginGame(i, count, mySlot) {
  showScreen('play');
  mapIndex = i;
  me = mySlot;
  game = new Game(MAPS[i], count);
  paused = finished = false;
  countdown = 3;
  sendTimer = 0;
  down.clear(); pressed.clear();
  $('keys').textContent = !Net.role && localPlayers === 2
    ? 'P1: WASD, F nhặt/đặt, giữ G cắt  |  P2: mũi tên, K nhặt/đặt, giữ L cắt'
    : 'WASD hoặc mũi tên: đi  |  F hoặc K: nhặt/đặt  |  Giữ G hoặc L: cắt';
}

function openMenu() {
  if (!isGuest()) { pause(); return; }
  // Khách mở menu thì cả phòng vẫn chơi tiếp
  openDialog('<h2>Menu</h2><p>Cả phòng vẫn đang chơi. Chỉ chủ phòng dừng được ván.</p>',
    [['Chơi tiếp', closeDialog], ['Rời phòng', () => goHome()]], closeDialog);
}

function pause() {
  paused = true;
  Net.broadcast({ t: 'pause', on: true });
  const resume = () => { paused = false; closeDialog(); Net.broadcast({ t: 'pause', on: false }); };
  openDialog('<h2>Tạm dừng</h2>', [
    ['Chơi tiếp', resume],
    ['Chơi lại', () => startMap(mapIndex)],
    ['Chọn map', () => showScreen('maps')],
  ], resume);
}

function finish() {
  finished = true;
  const id = game.map.id, stars = game.stars;
  save.stars[id] = Math.max(save.stars[id] || 0, stars);
  save.best[id] = Math.max(save.best[id] || 0, game.score);
  persist();
  let buttons;
  if (isGuest()) buttons = [['Rời phòng', () => goHome()]];
  else {
    buttons = [['Chơi lại', () => startMap(mapIndex)], ['Chọn map', () => showScreen('maps')]];
    if (MAPS[mapIndex + 1] && isUnlocked(mapIndex + 1)) buttons.unshift(['Map tiếp theo', () => startMap(mapIndex + 1)]);
  }
  openDialog(`<h2>Hết giờ</h2>
    <div class="stars" aria-label="${stars} trên 3 sao">${starText(stars)}</div>
    <p>Điểm: <b>${game.score}</b> (mốc sao: ${game.goals.join(' / ')})<br>
    Trả được ${game.served} món, lỡ ${game.missed} đơn</p>
    ${isGuest() ? '<p>Chờ chủ phòng chọn ván tiếp theo.</p>' : ''}`, buttons);
}

function renderHud() {
  const s = Math.ceil(game.timeLeft);
  $('hud-time').textContent = Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
  $('hud-score').textContent = game.score;
  const box = $('orders');
  const ids = game.orders.map((o) => o.id + o.recipe).join();
  if (box.dataset.ids !== ids || !ids) {
    box.dataset.ids = ids;
    box.innerHTML = game.orders.map((o) => `<div class="order"><strong>${RECIPES[o.recipe].name}</strong>
      ${RECIPES[o.recipe].parts.map((p) => {
        const [ing, state] = p.split(':');
        return `<span>${INGREDIENTS[ing].name}${INGREDIENTS[ing].chop ? ' ' + STATE_NAMES[state] : ''}</span>`;
      }).join('')}
      <div class="bar"><i></i></div></div>`).join('');
  }
  game.orders.forEach((o, i) => {
    const ratio = o.left / o.patience;
    box.children[i].classList.toggle('late', ratio < .3);
    box.children[i].querySelector('i').style.width = ratio * 100 + '%';
  });
}

function stepHost(dt, inputs) {
  if (isHost()) {
    for (const g of Net.guests) {
      if (!g.slot || !g.input) continue;
      inputs[g.slot] = { x: 0, y: 0, ...g.input };
    }
  }
  if (countdown > 0) { countdown -= dt; return; }
  game.update(dt, inputs);
  for (const g of Net.guests) if (g.input) g.input.grab = false;
  if (!isHost()) return;
  sendTimer -= dt;
  if (sendTimer <= 0 || game.over) {
    sendTimer = .05;
    Net.sendState(game.snapshot(), game.over);
  }
}

function stepGuest(dt, [input]) {
  game.smooth(dt);
  if (countdown > 0) { countdown -= dt; return; }
  const p = game.players[me];
  game.move(p, input, dt);
  sendTimer -= dt;
  if (sendTimer <= 0 || input.grab) {
    sendTimer = .05;
    Net.toHost({ t: 'p', x: p.x, y: p.y, dir: p.dir, act: input.act, grab: input.grab });
  }
}

function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(.05, (now - lastTime) / 1000);
  lastTime = now;
  if (!game || paused || finished) return;
  const inputs = readInputs();
  if (isGuest()) stepGuest(dt, inputs);
  else stepHost(dt, inputs);
  render(ctx, game, me);
  if (countdown > 0) {
    ctx.fillStyle = 'rgba(0,0,0,.5)';
    ctx.fillRect(0, 0, COLS * TILE, ROWS * TILE);
    text(ctx, String(Math.ceil(countdown)), COLS * TILE / 2, ROWS * TILE / 2, 120);
  }
  renderHud();
  if (game.over) finish();
}

// ---------- Phòng online ----------
function sendRoom() {
  room = { count: Net.guests.length + 1, you: 0, playing: !!game };
  Net.guests.forEach((g, i) => g.conn.send({ t: 'room', count: room.count, you: i + 1, playing: room.playing }));
}

Net.onGuests = (left) => {
  if (left && left.slot && game) {
    const p = game.players[left.slot];
    p.gone = true;
    p.held = null;
  }
  sendRoom();
  renderRoom();
};

Net.onMessage = (m) => {
  if (m.t === 'room') {
    room = { count: Number(m.count), you: Number(m.you), playing: !!m.playing };
    renderRoom();
  } else if (m.t === 'start') {
    if (MAPS[m.map] && m.count >= 2 && m.count <= 4 && m.you >= 1 && m.you < m.count) beginGame(m.map, m.count, m.you);
  } else if (m.t === 'maps') {
    showScreen('maps');
  } else if (game && !finished && m.t === 's') {
    game.applySnapshot(m.s, me);
  } else if (game && !finished && m.t === 'pause') {
    paused = !!m.on;
    if (paused) openDialog('<h2>Chủ phòng đang tạm dừng</h2>', [['Rời phòng', () => goHome()]]);
    else closeDialog();
  }
};

Net.onLost = (why) => goHome(why);

function createRoom() {
  homeBusy(true, 'Đang tạo phòng...');
  Net.createRoom(() => { homeBusy(false, ''); showScreen('maps'); }, (msg) => homeBusy(false, msg));
}

function joinRoom() {
  const code = $('join-code').value.replace(/\D/g, '');
  if (code.length !== 6) { homeBusy(false, 'Mã phòng gồm 6 chữ số.'); $('join-code').focus(); return; }
  homeBusy(true, 'Đang vào phòng ' + code + '...');
  Net.joinRoom(code, () => { homeBusy(false, ''); showScreen('maps'); }, (msg) => homeBusy(false, msg));
}

// Mở qua web thì gửi cả link, mở từ file thì chỉ gửi được mã
async function copyInvite() {
  const link = location.protocol.startsWith('http') ? location.origin + location.pathname + '?room=' + Net.code : Net.code;
  try { await navigator.clipboard.writeText(link); $('btn-copy').textContent = 'Đã copy'; }
  catch { $('btn-copy').textContent = 'Không copy được, hãy đọc mã'; }
  setTimeout(() => { $('btn-copy').textContent = 'Copy lời mời'; }, 2000);
}

// ---------- Nút ----------
$('btn-create').onclick = createRoom;
$('join-form').onsubmit = (e) => { e.preventDefault(); joinRoom(); };
document.querySelectorAll('[data-players]').forEach((b) => {
  b.onclick = () => {
    Net.leave();
    homeBusy(false, '');
    localPlayers = Number(b.dataset.players);
    showScreen('maps');
  };
});
$('btn-help').onclick = showHelp;
$('btn-maps-back').onclick = () => goHome();
$('btn-unlock').onclick = () => { save.unlockAll = true; persist(); renderMaps(); };
$('btn-copy').onclick = copyInvite;
$('btn-pause').onclick = () => { if (game && !finished) openMenu(); };

showScreen('home');
const invited = new URLSearchParams(location.search).get('room');
if (invited) $('join-code').value = invited.replace(/\D/g, '').slice(0, 6);
requestAnimationFrame(frame);
