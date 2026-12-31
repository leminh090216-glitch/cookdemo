// Luật chơi thuần: không đụng tới bàn phím, DOM hay canvas.
// Mỗi khung hình gọi update(dt, inputs), nên sau này thay inputs bằng dữ liệu mạng được.
'use strict';

const DIRS = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
const SURFACES = new Set(['counter', 'board', 'stove']);

const partOf = (item) => item.ing + ':' + item.state;

class Game {
  constructor(map, playerCount) {
    this.map = map;
    this.orderScale = CONFIG.orderScale[playerCount - 1];
    this.goals = map.goals.map((g) => Math.round(g * CONFIG.goalScale[playerCount - 1] / 10) * 10);
    this.timeLeft = map.time;
    this.score = 0;
    this.served = 0;
    this.missed = 0;
    this.orders = [];
    this.nextOrderId = 1;
    this.orderTimer = 0;
    this.toasts = [];
    this.over = false;
    this.players = [];
    this.grid = map.layout.map((line, r) => [...line].map((ch, c) => {
      const p = 'abcd'.indexOf(ch);
      if (p >= 0) {
        if (p < playerCount) {
          this.players[p] = { id: p, x: (c + .5) * TILE, y: (r + .5) * TILE, dir: 'down', held: null, chopping: false, gone: false };
        }
        ch = '.';
      }
      return { ...TILES[ch], c, r, item: null };
    }));
  }

  get stars() { return this.goals.filter((g) => this.score >= g).length; }

  tileAt(x, y) {
    const row = this.grid[Math.floor(y / TILE)];
    return (row && row[Math.floor(x / TILE)]) || null;
  }

  // Ô thiết bị ngay trước mặt người chơi
  target(p) {
    const [dx, dy] = DIRS[p.dir];
    const t = this.tileAt(p.x + dx * 44, p.y + dy * 44);
    return t && t.type !== 'floor' ? t : null;
  }

  // inputs[i] = { x, y: -1..1, grab: vừa bấm, act: đang giữ }
  update(dt, inputs) {
    if (this.over) return;
    this.timeLeft = Math.max(0, this.timeLeft - dt);
    this.players.forEach((p, i) => this.updatePlayer(p, inputs[i], dt));
    this.updateStoves(dt);
    this.updateOrders(dt);
    for (const t of this.toasts) t.life -= dt;
    this.toasts = this.toasts.filter((t) => t.life > 0);
    if (this.timeLeft === 0) this.over = true;
  }

  move(p, { x, y }, dt) {
    if (!x && !y) return;
    // Đi chéo thì giữ hướng nhìn cũ nếu nó vẫn khớp
    const [dx, dy] = DIRS[p.dir];
    if (!((dx && dx === x) || (dy && dy === y))) {
      p.dir = x ? (x < 0 ? 'left' : 'right') : (y < 0 ? 'up' : 'down');
    }
    const step = CONFIG.playerSpeed * dt / Math.hypot(x, y);
    if (this.free(p.x + x * step, p.y)) p.x += x * step;
    if (this.free(p.x, p.y + y * step)) p.y += y * step;
  }

  updatePlayer(p, input, dt) {
    if (p.gone || !input) return;
    // Người chơi từ xa tự tính vị trí trên máy họ và gửi sang qua input.pos
    if (!input.pos) this.move(p, input, dt);
    else if (this.free(input.pos.x, input.pos.y)) Object.assign(p, input.pos);
    if (input.grab) this.grab(p);

    p.chopping = false;
    const t = this.target(p);
    if (input.act && !p.held && t && t.type === 'board' && t.item && this.canChop(t.item)) {
      p.chopping = true;
      t.item.progress += dt / CONFIG.chopTime;
      if (t.item.progress >= 1) { t.item.state = 'chopped'; t.item.progress = 0; }
    }
  }

  free(x, y) {
    const h = CONFIG.playerHalf;
    return [[-h, -h], [h, -h], [-h, h], [h, h]].every(([ox, oy]) => {
      const t = this.tileAt(x + ox, y + oy);
      return t && t.type === 'floor';
    });
  }

  canChop(item) { return !item.plate && item.state === 'raw' && !!INGREDIENTS[item.ing].chop; }
  canCook(item) { return !item.plate && (item.state === 'cooked' || INGREDIENTS[item.ing].cook === item.state); }

  grab(p) {
    const t = this.target(p);
    if (!t) return;
    const held = p.held;

    if (!held) {
      if (t.item) { p.held = t.item; t.item = null; p.held.progress = 0; }
      else if (t.type === 'crate') p.held = this.newIngredient(t.ing);
      else if (t.type === 'plates') p.held = { plate: true, parts: [], progress: 0 };
      return;
    }

    if (t.type === 'trash') {
      // Đĩa có đồ: chỉ đổ đồ đi, giữ lại đĩa
      if (held.plate && held.parts.length) held.parts = [];
      else p.held = null;
      return;
    }
    if (t.type === 'deliver') { this.deliver(p, t); return; }
    if (t.type === 'crate' && held.plate) {
      this.plateUp(held, this.newIngredient(t.ing), t);
      return;
    }
    if (!SURFACES.has(t.type)) return;

    if (!t.item) {
      if (t.type === 'stove' && !this.canCook(held)) {
        this.toast(t, held.plate ? 'Không đặt đĩa lên bếp' : 'Cần cắt trước');
        return;
      }
      if (t.type === 'board' && held.plate) return;
      t.item = held;
      held.progress = 0;
      p.held = null;
    } else if (t.item.plate && !held.plate) {
      if (this.plateUp(t.item, held, t)) p.held = null;
    } else if (held.plate && !t.item.plate) {
      if (this.plateUp(held, t.item, t)) t.item = null;
    }
  }

  newIngredient(ing) { return { ing, state: 'raw', progress: 0 }; }

  // Chỉ cho lên đĩa nếu còn ghép được thành một món của map này
  plateUp(plate, item, tile) {
    const parts = [...plate.parts, partOf(item)];
    const fits = !plate.parts.includes(partOf(item)) &&
      this.map.recipes.some((id) => parts.every((x) => RECIPES[id].parts.includes(x)));
    if (!fits) { this.toast(tile, 'Không ghép được'); return false; }
    plate.parts = parts;
    return true;
  }

  dishOf(plate) {
    return this.map.recipes.find((id) => {
      const need = RECIPES[id].parts;
      return need.length === plate.parts.length && need.every((x) => plate.parts.includes(x));
    }) || null;
  }

  deliver(p, tile) {
    const dish = p.held.plate ? this.dishOf(p.held) : null;
    if (!dish) { this.toast(tile, 'Món chưa xong'); return; }
    // orders luôn xếp theo thứ tự cũ trước
    const order = this.orders.find((o) => o.recipe === dish);
    if (!order) { this.toast(tile, 'Không ai gọi món này'); return; }
    const tip = Math.round(order.left / order.patience * 10);
    const gain = RECIPES[dish].price + tip;
    this.score += gain;
    this.served++;
    this.orders = this.orders.filter((o) => o !== order);
    p.held = null;
    this.toast(tile, '+' + gain);
  }

  updateStoves(dt) {
    for (const t of this.grid.flat()) {
      if (t.type !== 'stove' || !t.item || t.item.state === 'burnt') continue;
      const raw = t.item.state !== 'cooked';
      t.item.progress += dt / (raw ? CONFIG.cookTime : CONFIG.burnTime);
      if (t.item.progress >= 1) { t.item.state = raw ? 'cooked' : 'burnt'; t.item.progress = 0; }
    }
  }

  updateOrders(dt) {
    for (const o of this.orders) o.left -= dt;
    const late = this.orders.filter((o) => o.left <= 0).length;
    if (late) {
      this.orders = this.orders.filter((o) => o.left > 0);
      this.missed += late;
      this.score = Math.max(0, this.score - late * CONFIG.latePenalty);
    }
    this.orderTimer -= dt;
    if (this.orders.length === 0) this.orderTimer = Math.min(this.orderTimer, 1);
    if (this.orderTimer <= 0 && this.orders.length < CONFIG.maxOrders) {
      const list = this.map.recipes;
      this.orders.push({
        id: this.nextOrderId++,
        recipe: list[Math.floor(Math.random() * list.length)],
        patience: this.map.patience,
        left: this.map.patience,
      });
      this.orderTimer = this.map.orderEvery * this.orderScale;
    }
  }

  // ---------- Đồng bộ online ----------
  snapshot() {
    return {
      timeLeft: this.timeLeft, score: this.score, served: this.served, missed: this.missed, over: this.over,
      orders: this.orders,
      items: this.grid.flat().filter((t) => t.item).map((t) => [t.r, t.c, t.item]),
      toasts: this.toasts.map((t) => [t.tile.r, t.tile.c, t.text]),
      players: this.players.map(({ x, y, dir, held, gone }) => ({ x, y, dir, held, gone })),
    };
  }

  // me: người chơi trên máy này, tự giữ vị trí của mình để đi lại không bị trễ
  applySnapshot(s, me) {
    for (const k of ['timeLeft', 'score', 'served', 'missed']) this[k] = Number(s[k]) || 0;
    this.over = !!s.over;
    this.orders = s.orders;
    for (const t of this.grid.flat()) t.item = null;
    for (const [r, c, item] of s.items) this.grid[r][c].item = item;
    this.toasts = s.toasts.map(([r, c, text]) => ({ tile: this.grid[r][c], text }));
    s.players.forEach((sp, i) => {
      const p = this.players[i];
      p.held = sp.held;
      p.gone = sp.gone;
      if (i !== me) { p.dir = sp.dir; p.tx = sp.x; p.ty = sp.y; }
    });
  }

  // Trượt nhân vật của người khác tới vị trí mới nhất nhận được
  smooth(dt) {
    const k = Math.min(1, dt * 15);
    for (const p of this.players) {
      if (p.tx === undefined) continue;
      p.x += (p.tx - p.x) * k;
      p.y += (p.ty - p.y) * k;
    }
  }

  toast(tile, text) {
    this.toasts = this.toasts.filter((t) => t.tile !== tile);
    this.toasts.push({ tile, text, life: 1.4 });
  }
}
