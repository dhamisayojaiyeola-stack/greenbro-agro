
const mongoose = require("mongoose");

const contributionPackageSchema = new mongoose.Schema(
    {
        name: {
            type: String,
            required: true,
            trim: true
        },

        description: {
            type: String,
            default: ""
        },

        imageUrl: {
            type: String,
            default: ""
        },

        imagePublicId: {
            type: String,
            default: ""
        },

        items: [
            {
                // New manually entered food item fields
                itemName: {
                    type: String,
                    trim: true,
                    default: ""
                },

                unit: {
                    type: String,
                    trim: true,
                    default: ""
                },

                quantity: {
                    type: Number,
                    required: true,
                    min: 0.01
                },

                // Legacy fields retained for existing packages
                product: {
                    type: mongoose.Schema.Types.ObjectId,
                    ref: "Product"
                },

                variantUnit: {
                    type: String,
                    default: ""
                },

                variantSize: {
                    type: String,
                    default: ""
                },

                unitPrice: {
                    type: Number,
                    min: 0
                },

                subtotal: {
                    type: Number,
                    min: 0
                }
            }
        ],

        foodItemsTotal: {
            type: Number,
            default: 0,
            min: 0
        },

        adminCost: {
            type: Number,
            default: 0,
            min: 0
        },

        totalPrice: {
            type: Number,
            required: true,
            min: 0
        },

        contributionDuration: {
            type: Number,
            required: true,
            min: 1
        },

        monthlyContribution: {
            type: Number,
            required: true,
            min: 0
        },

        startDate: {
            type: Date,
            default: null
        },

        closingDate: {
            type: Date,
            default: null
        },

        status: {
            type: String,
            enum: ["draft", "active", "closed", "inactive"],
            default: "draft"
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
    "ContributionPackage",
    contributionPackageSchema
);
