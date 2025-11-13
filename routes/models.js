const mongoose = require('mongoose');
const { Schema } = mongoose;

const stockSchema = new Schema({
    symbol: { type: String, required: true },
    // store list of client identifiers (e.g. IPs) who liked this stock
    likes: { type: [String], default: [] },

});

const Stock = mongoose.model('Stock', stockSchema);
module.exports = { Stock };