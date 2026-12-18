
const mongoose = require("mongoose");

const contributionLocationRequestSchema = new mongoose.Schema(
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

        // Existing delivery information
        currentDetails: {
            areaName: String,
            recipientName: String,
            recipientPhone: String,
            deliveryAddress: String,
            landmark: String
        },

        // Requested delivery information
        requestedDeliveryLocation: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "DeliveryLocation",
            required: true
        },

        requestedAreaName: {
            type: String,
            required: true,
            trim: true
        },

        requestedRecipientName: {
            type: String,
            required: true,
            trim: true
        },

        requestedRecipientPhone: {
            type: String,
            required: true,
            trim: true
        },

        requestedDeliveryAddress: {
            type: String,
            required: true,
            trim: true
        },

        requestedLandmark: {
            type: String,
            trim: true,
            default: ""
        },

        reason: {
            type: String,
            trim: true,
            default: ""
        },

        // Refund preference
        refundMethod: {
            type: String,
            enum: ["original_payment", "bank_account"],
            required: true
        },

        bankDetails: {
            accountName: {
                type: String,
                trim: true,
                default: ""
            },

            accountNumber: {
                type: String,
                trim: true,
                default: ""
            },

            bankName: {
                type: String,
                trim: true,
                default: ""
            }
        },

        // Financial adjustment calculated during admin review
        oldDeliveryFee: {
            type: Number,
            default: 0,
            min: 0
        },

        newDeliveryFee: {
            type: Number,
            default: 0,
            min: 0
        },

        refundAmount: {
            type: Number,
            default: 0,
            min: 0
        },

        additionalDeliveryAmount: {
            type: Number,
            default: 0,
            min: 0
        },

        // Refund processing
        refundStatus: {
            type: String,
            enum: [
                "not_applicable",
                "pending",
                "processing",
                "successful",
                "failed"
            ],
            default: "not_applicable"
        },

        refundReference: {
            type: String,
            default: null,
            trim: true
        },

        refundProcessedAt: {
            type: Date,
            default: null
        },

        refundNote: {
            type: String,
            default: "",
            trim: true
        },

        // Additional delivery payment
        additionalPaymentStatus: {
            type: String,
            enum: ["not_applicable", "pending", "paid"],
            default: "not_applicable"
        },

        // Request review
        status: {
            type: String,
            enum: ["pending", "approved", "rejected"],
            default: "pending"
        },

        reviewedBy: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            default: null
        },

        reviewedAt: {
            type: Date,
            default: null
        },

        adminNote: {
            type: String,
            trim: true,
            default: ""
        }
    },
    {
        timestamps: true
    }
);

// Only one pending request per contribution order.
contributionLocationRequestSchema.index(
    { contributionOrder: 1 },
    {
        unique: true,
        partialFilterExpression: {
            status: "pending"
        }
    }
);

// Customer request history.
contributionLocationRequestSchema.index({
    customer: 1,
    createdAt: -1
});

// Admin review list.
contributionLocationRequestSchema.index({
    status: 1,
    createdAt: -1
});

module.exports = mongoose.model(
    "ContributionLocationRequest",
    contributionLocationRequestSchema
);
