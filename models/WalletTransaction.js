
const mongoose = require("mongoose");

const walletTransactionSchema = new mongoose.Schema(
    {
        wallet: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Wallet",
            required: true
        },

        user: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true
        },

        type: {
            type: String,
            enum: [
                "funding",
                "purchase",
                "contribution",
                "refund",
                "reversal"
            ],
            required: true
        },

        description: {
            type: String,
            required: true,
            trim: true
        },

        amount: {
            type: Number,
            required: true,
            min: 0.01
        },

        reference: {
            type: String,
            required: true,
            unique: true
        },

        status: {
            type: String,
            enum: ["pending", "successful", "failed", "reversed"],
            default: "pending"
        },

        balanceBefore: {
            type: Number,
            default: 0
        },

        balanceAfter: {
            type: Number,
            default: 0
        }
    },
    {
        timestamps: true
    }
);

module.exports = mongoose.model(
    "WalletTransaction",
    walletTransactionSchema
);
