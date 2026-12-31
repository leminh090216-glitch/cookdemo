// Toàn bộ số liệu cân bằng, công thức và map nằm ở đây.
'use strict';

const COLS = 15, ROWS = 9, TILE = 64;

const CONFIG = {
  playerSpeed: 230,      // px/giây
  playerHalf: 20,        // nửa cạnh va chạm
  chopTime: 1.5,         // giây giữ phím cắt
  cookTime: 6,           // giây để chín
  burnTime: 8,           // giây từ chín tới cháy
  maxOrders: 4,
  latePenalty: 10,
  // Theo số người chơi: [1, 2, 3, 4]
  orderScale: [1.5, 1, .8, .65],  // khoảng cách giữa các đơn
  goalScale: [.6, 1, 1.3, 1.6],   // mốc sao
};

// chop: cắt được. cook: trạng thái cần có để cho lên bếp.
const INGREDIENTS = {
  lettuce: { name: 'Xà lách', color: '#6fae4e', chop: true },
  tomato:  { name: 'Cà chua', color: '#d9503f', chop: true, cook: 'chopped' },
  onion:   { name: 'Hành',    color: '#c9a3d6', chop: true, cook: 'chopped' },
  meat:    { name: 'Thịt',    color: '#a8574a', chop: true, cook: 'chopped' },
  bun:     { name: 'Bánh mì', color: '#dba85a' },
};

const STATE_NAMES = { raw: 'sống', chopped: 'đã cắt', cooked: 'chín', burnt: 'cháy' };

// Mỗi phần: "nguyên liệu:trạng thái"
const RECIPES = {
  salad:  { name: 'Salad',        price: 20, parts: ['lettuce:chopped', 'tomato:chopped'] },
  burger: { name: 'Burger',       price: 40, parts: ['bun:raw', 'meat:cooked', 'lettuce:chopped'] },
  steak:  { name: 'Thịt áp chảo', price: 30, parts: ['meat:cooked', 'tomato:chopped'] },
  soup:   { name: 'Súp cà chua',  price: 35, parts: ['tomato:cooked', 'onion:cooked'] },
};

// Ký hiệu ô trong layout. a, b, c, d là vị trí xuất phát của người chơi.
const TILES = {
  '.': { type: 'floor' },
  'C': { type: 'counter' },
  'B': { type: 'board' },
  'S': { type: 'stove' },
  'P': { type: 'plates' },
  'X': { type: 'trash' },
  'D': { type: 'deliver' },
  'L': { type: 'crate', ing: 'lettuce' },
  'T': { type: 'crate', ing: 'tomato' },
  'O': { type: 'crate', ing: 'onion' },
  'M': { type: 'crate', ing: 'meat' },
  'R': { type: 'crate', ing: 'bun' },
};

const MAPS = [
  {
    id: 'tapsu', name: 'Bếp tập sự', time: 150, orderEvery: 16, patience: 70,
    goals: [50, 110, 170], recipes: ['salad'],
    layout: [
      'CCLCTCCBCBCCPCC',
      'C.............C',
      'C.............C',
      'C...CCCCCCC...C',
      'D..a.......b..C',
      'C...CCCCCCC...C',
      'C.............C',
      'C..c.......d..C',
      'CCCXCCCCCCCXCCC',
    ],
  },
  {
    id: 'burger', name: 'Quán burger', time: 180, orderEvery: 18, patience: 85,
    goals: [70, 160, 250], recipes: ['burger', 'salad'],
    layout: [
      'CCMCLCCBCBCCRCC',
      'C.............C',
      'C..a.......b..C',
      'C......C......C',
      'S......C......D',
      'S......C......D',
      'C......C......C',
      'C..c.......d..C',
      'CCXCTCCCCPCCCCC',
    ],
  },
  {
    // Nguyên liệu và thớt bên trái, bếp và đĩa bên phải: chuyền đồ qua quầy giữa.
    id: 'chiadoi', name: 'Bếp chia đôi', time: 210, orderEvery: 18, patience: 95,
    goals: [80, 180, 280], recipes: ['soup', 'steak', 'burger'],
    layout: [
      'CMCTCOCCCRCLCCC',
      'C......C......C',
      'C..a...C...b..C',
      'B......C......S',
      'C......C......S',
      'B......C......S',
      'C......C......C',
      'C..c.......d..P',
      'CCXCCCCCCCDDCCC',
    ],
  },
];
