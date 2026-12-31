// Phòng online qua WebRTC (thư viện PeerJS). Máy chủ phòng chạy luật chơi,
// khách gửi vị trí + phím bấm và nhận lại trạng thái game.
// PeerJS dùng server công cộng của họ để hai máy tìm thấy nhau.
'use strict';

const NET_VERSION = 1;          // tăng lên khi đổi luật, map hoặc định dạng tin nhắn
const ROOM_PREFIX = 'bep-coop-proto-';
const MAX_GUESTS = 3;
const SILENCE_LIMIT = 12000;    // ms không nghe gì thì coi như mất kết nối

const Net = {
  role: null,        // null | 'host' | 'guest'
  code: '',
  peer: null,
  guests: [],        // chủ phòng: [{ conn, slot, input, last }]
  host: null,        // khách: kết nối tới chủ phòng
  hostLast: 0,
  timer: 0,
  onGuests: () => {},        // chủ phòng: danh sách khách đổi (guest vừa rời, nếu có)
  onMessage: () => {},       // khách: tin từ chủ phòng
  onLost: () => {},          // mất phòng, kèm lý do

  createRoom(ok, fail, tries = 3) {
    if (!this.begin('host', fail)) return;
    this.code = String(Math.floor(100000 + Math.random() * 900000));
    const peer = this.peer = new Peer(ROOM_PREFIX + this.code);
    let opened = false;
    const failOpen = (msg) => { this.leave(); fail(msg); };
    const wait = setTimeout(() => { if (peer === this.peer && !opened) failOpen('Server ghép phòng không phản hồi.'); }, 15000);
    peer.on('open', () => {
      if (peer !== this.peer || opened) return;
      opened = true;
      clearTimeout(wait);
      this.timer = setInterval(() => this.hostTick(), 2000);
      ok();
    });
    peer.on('error', (e) => {
      if (peer !== this.peer || opened) return;   // phòng đã mở thì lỗi lẻ không làm sập phòng
      clearTimeout(wait);
      if (e.type === 'unavailable-id' && tries > 1) { this.leave(); this.createRoom(ok, fail, tries - 1); }
      else failOpen('Không tạo được phòng, kiểm tra mạng rồi thử lại.');
    });
    peer.on('disconnected', () => {
      // Mất server ghép phòng: người đang chơi không sao, nối lại để người mới vào được
      setTimeout(() => { if (peer === this.peer && opened && peer.disconnected && !peer.destroyed) peer.reconnect(); }, 3000);
    });
    peer.on('connection', (conn) => conn.on('open', () => this.accept(conn)));
  },

  joinRoom(code, ok, fail) {
    if (!this.begin('guest', fail)) return;
    this.code = code;
    const peer = this.peer = new Peer();
    let joined = false;
    const failJoin = (msg) => { if (peer === this.peer && !joined) { this.leave(); fail(msg); } };
    setTimeout(() => failJoin('Không kết nối được tới phòng. Mạng của một trong hai máy có thể đang chặn.'), 20000);
    peer.on('error', (e) => failJoin(e.type === 'peer-unavailable'
      ? 'Không tìm thấy phòng ' + code + '.' : 'Không vào được phòng, kiểm tra mạng rồi thử lại.'));
    peer.on('open', () => {
      if (peer !== this.peer || this.host) return;
      const conn = this.host = peer.connect(ROOM_PREFIX + code, { reliable: true, serialization: 'json', metadata: { v: NET_VERSION } });
      conn.on('data', (m) => {
        if (peer !== this.peer || !m) return;
        this.hostLast = Date.now();
        if (m.t === 'reject') { failJoin(m.why === 'full' ? 'Phòng đã đủ 4 người.' : 'Hai máy đang dùng hai phiên bản game khác nhau.'); return; }
        if (!joined) {
          joined = true;
          this.timer = setInterval(() => this.guestTick(), 2000);
          ok();
        }
        if (m.t !== 'ping') this.onMessage(m);
      });
      conn.on('close', () => { if (joined) this.lost(peer, 'Chủ phòng đã rời đi.'); });
    });
  },

  begin(role, fail) {
    this.leave();
    if (typeof Peer === 'undefined') { fail('Không tải được thư viện kết nối, kiểm tra mạng rồi tải lại trang.'); return false; }
    this.role = role;
    return true;
  },

  leave() {
    clearInterval(this.timer);
    const peer = this.peer;
    this.peer = this.host = this.role = null;
    this.guests = [];
    this.code = '';
    if (peer) peer.destroy();
  },

  lost(peer, why) {
    if (peer !== this.peer) return;
    this.leave();
    this.onLost(why);
  },

  // ---------- Chủ phòng ----------
  accept(conn) {
    if (this.role !== 'host' || conn.provider !== this.peer) { conn.close(); return; }
    const why = !conn.metadata || conn.metadata.v !== NET_VERSION ? 'version'
      : this.guests.length >= MAX_GUESTS ? 'full' : null;
    if (why) {
      conn.send({ t: 'reject', why });
      setTimeout(() => conn.close(), 1000);
      return;
    }
    const guest = { conn, slot: 0, input: null, last: Date.now() };   // slot 0: chưa vào ván
    this.guests.push(guest);
    conn.on('data', (m) => {
      guest.last = Date.now();
      if (!m || m.t !== 'p' || !guest.slot) return;
      if (!Number.isFinite(m.x) || !Number.isFinite(m.y) || !Object.keys(DIRS).includes(m.dir)) return;
      const grab = !!m.grab || !!(guest.input && guest.input.grab);   // không để rơi lần bấm nào
      guest.input = { pos: { x: m.x, y: m.y, dir: m.dir }, act: !!m.act, grab };
    });
    conn.on('close', () => this.drop(guest));
    this.onGuests(null);
  },

  drop(guest) {
    if (!this.guests.includes(guest)) return;
    this.guests = this.guests.filter((g) => g !== guest);
    guest.conn.close();
    this.onGuests(guest);
  },

  hostTick() {
    this.broadcast({ t: 'ping' });
    for (const g of [...this.guests]) if (Date.now() - g.last > SILENCE_LIMIT) this.drop(g);
  },

  broadcast(msg) { for (const g of this.guests) if (g.conn.open) g.conn.send(msg); },

  // Trạng thái game: chỉ gửi cho người trong ván, bỏ qua khi đường truyền đang nghẽn
  sendState(state, force) {
    for (const g of this.guests) {
      if (!g.slot || !g.conn.open) continue;
      const dc = g.conn.dataChannel;
      if (force || !dc || dc.bufferedAmount < 32000) g.conn.send({ t: 's', s: state });
    }
  },

  // ---------- Khách ----------
  guestTick() {
    this.toHost({ t: 'ping' });
    if (Date.now() - this.hostLast > SILENCE_LIMIT) this.lost(this.peer, 'Mất kết nối với chủ phòng.');
  },

  toHost(msg) { if (this.host && this.host.open) this.host.send(msg); },
};

addEventListener('pagehide', () => Net.leave());
