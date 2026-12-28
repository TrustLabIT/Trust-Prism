const sharp = require("sharp");

// 256 bits that say where a picture gets darker from left to right. Another size
// or compression barely changes them. Measured on our own posts: the same design
// differs by 0-23 bits, two different designs by 89 or more.
const SAME = 40;
const ALIKE = 70;

async function pictureHash(buffer) {
  const px = await sharp(buffer, { failOn: "none" }).rotate().flatten({ background: "#fff" }).greyscale()
    .resize(17, 16, { fit: "fill" }).raw().toBuffer();
  let bits = "";
  for (let y = 0; y < 16; y += 1) for (let x = 0; x < 16; x += 1) bits += px[y * 17 + x] > px[y * 17 + x + 1] ? "1" : "0";
  // a plain, empty picture looks like every other one
  if (bits.split("1").length - 1 < 12) return "";
  return BigInt("0b" + bits).toString(16).padStart(64, "0");
}

function distance(a, b) {
  if (!a || !b) return Infinity;
  let x = BigInt("0x" + a) ^ BigInt("0x" + b); let n = 0;
  while (x) { n += 1; x &= x - 1n; }
  return n;
}

module.exports = { pictureHash, distance, SAME, ALIKE };
