
const mongoose = require("mongoose");

const deliveryLocationSchema = new mongoose.Schema(
    {
        areaName: {
            type: String,
            required: true,
            trim: true,
            unique: true
        },

        deliveryFee: {
            type: Number,
            required: true,
            min: 0
        },

        isActive: {
            type: Boolean,
            default: true
        },

        createdBy: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true
        }
    },
    {
        timestamps: true
    }
);

module.exports = mongoose.model(
    "DeliveryLocation",
    deliveryLocationSchema
);
