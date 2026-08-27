#!/usr/bin/env node
/* 将 itinerary.json 加密为 data.js 密文（AES-256-GCM + PBKDF2-SHA256）
   用法：node encrypt.js <密码>
   生成：window.ITINERARY_ENC = { v, salt, iv, iter, ct }
   注意：ct = ciphertext || authTag 拼接后 base64，与浏览器 WebCrypto 兼容 */
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");

const BASE = __dirname;
const password = process.argv[2];
if (!password) {
  console.error("用法: node encrypt.js <密码>");
  process.exit(1);
}

const data = fs.readFileSync(path.join(BASE, "itinerary.json"), "utf-8");
const salt = crypto.randomBytes(16);
const iv = crypto.randomBytes(12);
const iter = 100000;

const key = crypto.pbkdf2Sync(password, salt, iter, 32, "sha256");
const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
const ct = Buffer.concat([cipher.update(data, "utf-8"), cipher.final(), cipher.getAuthTag()]);

const enc = {
  v: 1,
  salt: salt.toString("base64"),
  iv: iv.toString("base64"),
  iter: iter,
  ct: ct.toString("base64")
};

const out = "// 自动生成（密文）：编辑 itinerary.json 后运行  node encrypt.js <密码>  重新生成\n"
  + "window.ITINERARY_ENC = " + JSON.stringify(enc) + ";\n";

fs.writeFileSync(path.join(BASE, "data.js"), out, "utf-8");
console.log("data.js (encrypted) written, ct length =", ct.length, "bytes");
