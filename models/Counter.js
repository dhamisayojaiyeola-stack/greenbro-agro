
const mongoose = require("mongoose");

const counterSchema = new mongoose.Schema({
    _id: {
        type: String,
        required: true
    },
    sequence: {
        type: Number,
        default: 142
    }
});

module.exports = mongoose.model("Counter", counterSchema);
