
const mongoose = require("mongoose");

const orderSchema = new mongoose.Schema({

    // Generated only after successful payment verification
    orderNumber: {
    type: String,
    unique: true,
    sparse: true,
    trim: true
},

    customer: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
        required: true
    },

    items: [
        {
            productId: {
                type: mongoose.Schema.Types.ObjectId,
                ref: "Product",
                required: true
            },

            productName: {
                type: String,
                required: true
            },

            brand: {
                type: String,
                default: ""
            },

            unit: {
                type: String,
                required: true
            },

            size: {
                type: String,
                default: ""
            },

            price: {
                type: Number,
                required: true
            },

            quantity: {
                type: Number,
                required: true,
                min: 1
            }
        }
    ],

    deliveryDetails: {
        recipientName: String,
        deliveryPhone: String,
        state: String,
        lga: String,
        address: String,
        landmark: String
    },

    totalAmount: {
        type: Number,
        required: true,
        min: 0
    },

    // Flutterwave payment tracking
    paymentProvider: {
        type: String,
        enum: ["flutterwave"],
        default: "flutterwave"
    },

    paymentReference: {
        type: String,
        trim: true
    },

    paymentTransactionId: {
        type: String,
        default: ""
    },

    paymentVerifiedAt: {
        type: Date,
        default: null
    },

    paymentStatus: {
        type: String,
        enum: ["Unpaid", "Paid", "Failed", "Refunded"],
        default: "Unpaid"
    },

    orderStatus: {
        type: String,
        default: "Pending"
    }

}, {
    timestamps: true
});


// Unique Flutterwave payment references
orderSchema.index(
    { paymentReference: 1 },
    {
        unique: true,
        partialFilterExpression: {
            paymentReference: { $type: "string" }
        }
    }
);


// Customer order history
orderSchema.index({
    customer: 1,
    createdAt: -1
});


// Admin order list
orderSchema.index({
    orderStatus: 1,
    createdAt: -1
});

module.exports = mongoose.model("Order", orderSchema);
