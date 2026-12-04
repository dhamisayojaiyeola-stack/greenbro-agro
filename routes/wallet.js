
const express = require("express");
const router = express.Router();

const Wallet = require("../models/Wallet");
const WalletTransaction = require("../models/WalletTransaction");
const userAuth = require("../middleware/userauth");

// GET CUSTOMER WALLET
router.get("/", userAuth, async (req, res) => {
    try {
        let wallet = await Wallet.findOne({
            user: req.user._id
        });

        // Create a wallet automatically if one doesn't exist
        if (!wallet) {
            wallet = await Wallet.create({
                user: req.user._id
            });
        }

        res.json({
            success: true,
            wallet: {
                balance: wallet.balance,
                currency: wallet.currency,
                status: wallet.status
            }
        });

    } catch (error) {
        console.error("Wallet retrieval error:", error);

        res.status(500).json({
            success: false,
            message: "Unable to retrieve wallet."
        });
    }
});

// GET CUSTOMER TRANSACTION HISTORY
router.get("/transactions", userAuth, async (req, res) => {
    try {
        const wallet = await Wallet.findOne({
            user: req.user._id
        });

        if (!wallet) {
            return res.json({
                success: true,
                transactions: []
            });
        }

        const transactions = await WalletTransaction.find({
            wallet: wallet._id,
            user: req.user._id
        })
        .sort({ createdAt: -1 })
        .limit(50);

        res.json({
            success: true,
            transactions
        });

    } catch (error) {
        console.error("Transaction history error:", error);

        res.status(500).json({
            success: false,
            message: "Unable to retrieve transactions."
        });
    }
});

module.exports = router;
