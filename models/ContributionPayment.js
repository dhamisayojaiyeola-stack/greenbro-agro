
const mongoose = require("mongoose");

const contributionPaymentSchema = new mongoose.Schema(
    {
        contributionOrder: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "ContributionOrder",
            required: true
        },

        customer: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true
        },

        amount: {
            type: Number,
            required: true,
            min: 0.01
        },

        foodContributionAmount: {
        type: Number,
        default: 0,
        min: 0
    },

        deliveryAmount: {
            type: Number,
            default: 0,
            min: 0
        },

        currency: {
            type: String,
            default: "NGN",
            uppercase: true,
            trim: true
        },

        paymentProvider: {
            type: String,
            enum: ["flutterwave"],
            default: "flutterwave"
        },

        // Our unique payment reference
        reference: {
            type: String,
            required: true,
            unique: true,
            trim: true
        },

        // Flutterwave transaction ID returned after payment
        transactionId: {
            type: String,
            default: null
        },

        status: {
            type: String,
            enum: ["pending", "successful", "failed"],
            default: "pending"
        },

        paymentType: {
            type: String,
            enum: ["initial", "monthly"],
            default: "initial"
        },

        paidAt: {
            type: Date,
            default: null
        },

        verifiedAt: {
            type: Date,
            default: null
        }
    },
    {
        timestamps: true
    }
);

// Contribution payment history
contributionPaymentSchema.index({
    contributionOrder: 1,
    createdAt: -1
});

contributionPaymentSchema.index({
    customer: 1,
    createdAt: -1
});

module.exports = mongoose.model(
    "ContributionPayment",
    contributionPaymentSchema
);
