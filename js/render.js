// Vẽ khu bếp. Mọi thứ đều thử drawArt trước, không có ảnh thì vẽ khối màu.
'use strict';

const TILE_LOOK = {
  floor:   { color: '#d4d5d8' },
  counter: { color: '#8b8f98' },
  board:   { color: '#b98d5c', label: 'Thớt' },
  stove:   { color: '#4a4d55', label: 'Bếp' },
  plates:  { color: '#7d93ad', label: 'Đĩa' },
  trash:   { color: '#5d6068', label: 'Rác' },
  deliver: { color: '#3c8d50', label: 'Trả món' },
};
const PLAYER_COLORS = ['#2f6fd0', '#d07a1f', '#2e8a57', '#a3458f'];

function text(ctx, str, x, y, size, color = '#fff', weight = 600) {
  ctx.font = `${weight} ${size}px system-ui, "Segoe UI", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = color;
  ctx.fillText(str, x, y);
}

function drawTile(ctx, t, labels = true) {
  const x = t.c * TILE, y = t.r * TILE;
  const key = 'tile:' + t.type + (t.ing ? ':' + t.ing : '');
  if (drawArt(ctx, key, x, y, TILE, TILE)) return;
  const look = t.type === 'crate'
    ? { color: INGREDIENTS[t.ing].color, label: INGREDIENTS[t.ing].name }
    : TILE_LOOK[t.type];
  ctx.fillStyle = look.color;
  ctx.fillRect(x, y, TILE, TILE);
  ctx.strokeStyle = t.type === 'floor' ? '#c4c5c9' : '#33353b';
  ctx.lineWidth = 1;
  ctx.strokeRect(x + .5, y + .5, TILE - 1, TILE - 1);
  if (labels && look.label) {
    text(ctx, look.label, x + TILE / 2, y + TILE - 11, 13, t.type === 'crate' ? '#1d1e21' : '#fff');
  }
}

// Đồ vật vẽ quanh tâm (x, y)
function drawItem(ctx, game, item, x, y) {
  if (item.plate) {
    const dish = game.dishOf(item);
    if (dish && drawArt(ctx, 'dish:' + dish, x - 18, y - 18, 36, 36)) return;
    if (!drawArt(ctx, 'item:plate', x - 18, y - 18, 36, 36)) {
      ctx.beginPath(); ctx.arc(x, y, 19, 0, Math.PI * 2);
      ctx.fillStyle = '#fff'; ctx.fill();
      ctx.strokeStyle = dish ? '#3c8d50' : '#7a7d85'; ctx.lineWidth = dish ? 4 : 2; ctx.stroke();
    }
    item.parts.forEach((part, i) => {
      const [ing, state] = part.split(':');
      const off = (i - (item.parts.length - 1) / 2) * 11;
      drawIngredient(ctx, ing, state, x + off, y, 13);
    });
    return;
  }
  drawIngredient(ctx, item.ing, item.state, x, y, 32);
}

// Khối thay thế: vuông = sống, 4 mảnh = đã cắt, tròn = chín, tròn đen = cháy
function drawIngredient(ctx, ing, state, x, y, s) {
  if (drawArt(ctx, `item:${ing}:${state}`, x - s / 2, y - s / 2, s, s)) return;
  ctx.fillStyle = state === 'burnt' ? '#1b1b1b' : INGREDIENTS[ing].color;
  ctx.strokeStyle = '#1d1e21';
  ctx.lineWidth = s > 20 ? 2 : 1;
  if (state === 'chopped') {
    const q = s * .42, g = s * .08;
    for (const [ox, oy] of [[-q - g, -q - g], [g, -q - g], [-q - g, g], [g, g]]) {
      ctx.fillRect(x + ox, y + oy, q, q);
      ctx.strokeRect(x + ox, y + oy, q, q);
    }
  } else if (state === 'raw') {
    ctx.fillRect(x - s / 2, y - s / 2, s, s);
    ctx.strokeRect(x - s / 2, y - s / 2, s, s);
  } else {
    ctx.beginPath(); ctx.arc(x, y, s / 2, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  }
}

function drawBar(ctx, x, y, value, color) {
  ctx.fillStyle = '#1d1e21'; ctx.fillRect(x + 6, y + 4, TILE - 12, 8);
  ctx.fillStyle = color; ctx.fillRect(x + 7, y + 5, (TILE - 14) * Math.min(1, value), 6);
}

function drawPlayer(ctx, game, p) {
  if (!drawArt(ctx, `player:${p.id}:${p.dir}`, p.x - 32, p.y - 32, 64, 64)) {
    const [dx, dy] = DIRS[p.dir];
    ctx.beginPath(); ctx.arc(p.x, p.y, 22, 0, Math.PI * 2);
    ctx.fillStyle = PLAYER_COLORS[p.id]; ctx.fill();
    ctx.strokeStyle = '#1d1e21'; ctx.lineWidth = 2; ctx.stroke();
    ctx.beginPath(); ctx.arc(p.x + dx * 17, p.y + dy * 17, 5, 0, Math.PI * 2);
    ctx.fillStyle = '#fff'; ctx.fill();
    text(ctx, 'P' + (p.id + 1), p.x, p.y, 14);
  }
  if (p.held) {
    const [dx, dy] = DIRS[p.dir];
    drawItem(ctx, game, p.held, p.x + dx * 26, p.y + dy * 26);
  }
}

// me: số thứ tự nhân vật của máy này khi chơi online, -1 nếu chơi chung máy
function render(ctx, game, me = -1) {
  const players = game.players.filter((p) => !p.gone);
  const tiles = game.grid.flat();
  for (const t of tiles) drawTile(ctx, t);

  for (const p of players) {
    const t = game.target(p);
    if (!t) continue;
    ctx.strokeStyle = PLAYER_COLORS[p.id];
    ctx.lineWidth = 4;
    const inset = 2 + p.id * 4; // hai người cùng nhìn một ô vẫn thấy cả hai viền
    ctx.strokeRect(t.c * TILE + inset, t.r * TILE + inset, TILE - inset * 2, TILE - inset * 2);
  }

  for (const t of tiles) {
    if (!t.item) continue;
    const x = t.c * TILE, y = t.r * TILE;
    drawItem(ctx, game, t.item, x + TILE / 2, y + TILE / 2);
    if (t.item.progress > 0) {
      const burning = t.type === 'stove' && t.item.state === 'cooked';
      drawBar(ctx, x, y, t.item.progress, burning ? '#e0483c' : '#57c274');
    }
  }

  for (const p of players) drawPlayer(ctx, game, p);
  if (me >= 0) {
    const p = game.players[me];
    text(ctx, 'Bạn', p.x, p.y + 32, 14, '#1d1e21', 700);
  }

  for (const t of game.toasts) {
    ctx.font = '600 16px system-ui, "Segoe UI", sans-serif';
    const w = ctx.measureText(t.text).width + 16;
    const x = Math.max(w / 2 + 4, Math.min(COLS * TILE - w / 2 - 4, (t.tile.c + .5) * TILE));
    const y = Math.max(18, t.tile.r * TILE - 8);
    ctx.fillStyle = '#1d1e21';
    ctx.fillRect(x - w / 2, y - 14, w, 28);
    text(ctx, t.text, x, y, 16);
  }
}
