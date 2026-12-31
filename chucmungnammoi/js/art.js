// CHỖ GẮN ART. Bỏ ảnh vào thư mục assets/ rồi điền đường dẫn, ví dụ:
//   'tile:stove': 'assets/stove.png'
// Ô nào để null thì game tự vẽ khối màu thay thế.
// Kích thước hiển thị trong game: ô 64x64, đồ vật 36x36, nhân vật 64x64.
'use strict';

const ART = {
  'tile:floor': null,
  'tile:counter': null,
  'tile:board': null,
  'tile:stove': null,
  'tile:plates': null,
  'tile:trash': null,
  'tile:deliver': null,
  'tile:crate:lettuce': null,
  'tile:crate:tomato': null,
  'tile:crate:onion': null,
  'tile:crate:meat': null,
  'tile:crate:bun': null,

  'item:plate': null,
  'item:lettuce:raw': null,  'item:lettuce:chopped': null,
  'item:tomato:raw': null,   'item:tomato:chopped': null, 'item:tomato:cooked': null, 'item:tomato:burnt': null,
  'item:onion:raw': null,    'item:onion:chopped': null,  'item:onion:cooked': null,  'item:onion:burnt': null,
  'item:meat:raw': null,     'item:meat:chopped': null,   'item:meat:cooked': null,   'item:meat:burnt': null,
  'item:bun:raw': null,

  // Món hoàn chỉnh trên đĩa (đã gồm cả đĩa)
  'dish:salad': null, 'dish:burger': null, 'dish:steak': null, 'dish:soup': null,

  // Nhân vật: P1 tới P4 (số 0 tới 3), mỗi người 4 hướng
  'player:0:up': null, 'player:0:down': null, 'player:0:left': null, 'player:0:right': null,
  'player:1:up': null, 'player:1:down': null, 'player:1:left': null, 'player:1:right': null,
  'player:2:up': null, 'player:2:down': null, 'player:2:left': null, 'player:2:right': null,
  'player:3:up': null, 'player:3:down': null, 'player:3:left': null, 'player:3:right': null,
};

const artImages = {};
for (const [key, src] of Object.entries(ART)) {
  if (!src) continue;
  const img = new Image();
  img.onload = () => { artImages[key] = img; };
  img.onerror = () => console.warn('Không tải được ảnh:', key, src);
  img.src = src;
}

// Vẽ ảnh nếu có, trả về false để nơi gọi tự vẽ khối thay thế.
function drawArt(ctx, key, x, y, w, h) {
  const img = artImages[key];
  if (!img) return false;
  ctx.drawImage(img, x, y, w, h);
  return true;
}
