"use strict";
const mongoose = require('mongoose');
const { Stock } = require('./models');
const fetch = require('node-fetch');
const crypto = require('crypto');

// Anonymize IP by hashing the last octet for privacy compliance (GDPR)
function anonymizeIP(ip) {
  if (!ip) return 'unknown';
  // Keep first 3 octets, hash the last one for privacy
  const parts = ip.split('.');
  if (parts.length === 4) {
    const lastOctet = parts[3];
    const hash = crypto.createHash('sha256').update(lastOctet).digest('hex').substring(0, 8);
    return `${parts[0]}.${parts[1]}.${parts[2]}.${hash}`;
  }
  // fallback for IPv6 or other formats: hash the whole thing
  return crypto.createHash('sha256').update(ip).digest('hex').substring(0, 8);
}

// In-memory fallback when MongoDB isn't available (so app & tests can run without DB)
const memoryStocks = new Map();
function memoryFind(symbol) {
  return memoryStocks.has(symbol) ? { symbol, likes: memoryStocks.get(symbol) } : null;
}
function memoryCreate(symbol, like, ip) {
  const likes = like ? [ip] : [];
  memoryStocks.set(symbol, likes);
  return { symbol, likes };
}
function memorySave(symbol, like, ip) {
  let entry = memoryFind(symbol);
  if (!entry) entry = memoryCreate(symbol, like, ip);
  else if (like && entry.likes.indexOf(ip) === -1) entry.likes.push(ip);
  memoryStocks.set(symbol, entry.likes);
  return entry;
}

async function findStock(symbol) {
  // if mongoose connected, use DB; otherwise use in-memory store
  if (mongoose.connection && mongoose.connection.readyState === 1) {
    return await Stock.findOne({ symbol }).exec();
  }
  return memoryFind(symbol);
}

async function createStock(symbol, like, ip) {
  if (mongoose.connection && mongoose.connection.readyState === 1) {
    const newStock = new Stock({ symbol, likes: like ? [ip] : [] });
    return await newStock.save();
  }
  return memoryCreate(symbol, like, ip);
}

async function saveStock(symbol, like, ip) {
  if (mongoose.connection && mongoose.connection.readyState === 1) {
    let stock = await findStock(symbol);
    if (!stock) stock = await createStock(symbol, like, ip);
    if (like && stock.likes.indexOf(ip) === -1) {
      stock.likes.push(ip);
      await stock.save();
    }
    return stock;
  }
  return memorySave(symbol, like, ip);
}

async function getStockPrice(symbol) {
  const res = await fetch(`https://stock-price-checker-proxy.freecodecamp.rocks/v1/stock/${symbol}/quote`);
  const data = await res.json();
  // proxy returns object with symbol and latestPrice
  return { symbol: data.symbol, price: data.latestPrice };
}

module.exports = function (app) {
  app.route('/api/stock-prices').get(async function (req, res) {
    try {
      let { stock, like } = req.query;
      let ip = req.ip || req.connection.remoteAddress || '127.0.0.1';
      ip = anonymizeIP(ip); // anonymize for privacy
      const likeFlag = (like === 'true' || like === true || like === 'on');

      // normalize stock param to array or single
      if (Array.isArray(stock)) {
        // two stocks comparison
        const s1 = stock[0].toUpperCase();
        const s2 = stock[1].toUpperCase();

        const [price1, price2] = await Promise.all([getStockPrice(s1), getStockPrice(s2)]);

        const [db1, db2] = await Promise.all([saveStock(s1, likeFlag, ip), saveStock(s2, likeFlag, ip)]);

        const rel1 = (db1.likes ? db1.likes.length : 0) - (db2.likes ? db2.likes.length : 0);
        const rel2 = (db2.likes ? db2.likes.length : 0) - (db1.likes ? db1.likes.length : 0);

        return res.json({ stockData: [
          { stock: price1.symbol, price: price1.price, rel_likes: rel1 },
          { stock: price2.symbol, price: price2.price, rel_likes: rel2 }
        ]});
      }

      // single stock (string)
      if (typeof stock === 'string') {
        const symbol = stock.toUpperCase();
        const priceInfo = await getStockPrice(symbol);
        const db = await saveStock(symbol, likeFlag, ip);
        return res.json({ stockData: { stock: priceInfo.symbol, price: priceInfo.price, likes: (db.likes || []).length } });
      }

      // no stock provided
      res.status(400).json({ error: 'stock query parameter is required' });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'Server error' });
    }
  });
};
