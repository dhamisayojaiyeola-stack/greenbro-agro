
const mongoose = require("mongoose");

const contributionOrderSchema = new mongoose.Schema(
    {
        // Generated only after successful first payment verification
      contributionNumber: {
    type: String,
    default: undefined,
    trim: true
},

        customer: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true
        },

        contributionPackage: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "ContributionPackage",
            required: true
        },

        // Number of complete packages selected
        slots: {
            type: Number,
            required: true,
            default: 1,
            min: 1
        },

        // Saved package details at checkout
        packageSnapshot: {
            name: {
                type: String,
                required: true
            },

            description: {
                type: String,
                default: ""
            },

            items: [
                {
                    itemName: {
                        type: String,
                        default: ""
                    },

                    unit: {
                        type: String,
                        default: ""
                    },

                    quantity: {
                        type: Number,
                        required: true
                    },

                    // Legacy fields
                    product: {
                        type: mongoose.Schema.Types.ObjectId,
                        ref: "Product"
                    },

                    productName: {
                        type: String,
                        default: ""
                    },

                    brand: {
                        type: String,
                        default: ""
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
                        type: Number
                    },

                    subtotal: {
                        type: Number
                    }
                }
            ],

            foodItemsTotal: {
                type: Number,
                required: true
            },

            adminCost: {
                type: Number,
                default: 0
            },

            totalPrice: {
                type: Number,
                required: true
            },

            contributionDuration: {
                type: Number,
                required: true
            },

            monthlyContribution: {
                type: Number,
                required: true
            }
        },

        // Package financial tracking
        totalAmount: {
            type: Number,
            required: true,
            min: 0
        },

        amountPaid: {
            type: Number,
            default: 0,
            min: 0
        },

        outstandingBalance: {
            type: Number,
            required: true,
            min: 0
        },

       // Delivery information
delivery: {
    deliveryLocation: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "DeliveryLocation",
        required: true
    },

    areaName: {
        type: String,
        required: true,
        trim: true
    },

    recipientName: {
        type: String,
        required: true,
        trim: true
    },

    recipientPhone: {
        type: String,
        required: true,
        trim: true
    },

    deliveryAddress: {
        type: String,
        required: true,
        trim: true
    },

    landmark: {
        type: String,
        default: "",
        trim: true
    },

    deliveryFeePerSlot: {
        type: Number,
        required: true,
        min: 0
    },

    totalDeliveryFee: {
        type: Number,
        required: true,
        min: 0
    },

    paymentPlan: {
        type: String,
        enum: ["full", "twice", "monthly", "end"],
        required: true
    },

    deliveryAmountPaid: {
        type: Number,
        default: 0,
        min: 0
    },

    deliveryOutstandingBalance: {
        type: Number,
        required: true,
        min: 0
    },

    deliveryAmountDueNow: {
        type: Number,
        required: true,
        min: 0
    }
},

        // Agreement acceptance
        agreement: {
            accepted: {
                type: Boolean,
                required: true,
                default: false
            },

            acceptedAt: {
                type: Date,
                default: null
            },

            version: {
                type: String,
                default: "1.0"
            }
        },

        // Subscription status
        status: {
            type: String,
            enum: [
                "pending",
                "active",
                "completed",
                "cancelled"
            ],
            default: "pending"
        },

        // Subscription dates
        firstPaymentAt: {
            type: Date,
            default: null
        },

        startDate: {
            type: Date,
            default: null
        },

        nextPaymentDate: {
            type: Date,
            default: null
        },

        completedAt: {
            type: Date,
            default: null
        }
    },
    {
        timestamps: true
    }
);

// Customer contribution history
contributionOrderSchema.index({
    customer: 1,
    createdAt: -1
});

// Admin contribution order list
contributionOrderSchema.index({
    status: 1,
    createdAt: -1
});


contributionOrderSchema.index(
    { contributionNumber: 1 },
    {
        unique: true,
        partialFilterExpression: {
            contributionNumber: { $type: "string" }
        }
    }
);

module.exports = mongoose.model(
    "ContributionOrder",
    contributionOrderSchema
);
