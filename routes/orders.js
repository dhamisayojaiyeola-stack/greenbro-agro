
const express = require("express");
const mongoose = require("mongoose");
const jwt = require("jsonwebtoken");
const crypto = require("crypto");

const Order = require("../models/Order");
const Product = require("../models/Product");
const adminAuth = require("../middleware/adminAuth");
const permissionAuth = require("../middleware/permissionAuth");
const User = require("../models/User");
const Counter = require("../models/Counter");

const router = express.Router();

// Required permission for managing customer orders.
const manageOrdersAccess = [
    adminAuth,
    permissionAuth("manageOrders")
];


// ==========================================
// VERIFY CUSTOMER LOGIN
// ==========================================

async function verifyCustomer(req, res, next) {
    try {
        const authHeader = req.headers.authorization;

        if (!authHeader || !authHeader.startsWith("Bearer ")) {
            return res.status(401).json({
                message: "Please log in to continue."
            });
        }

        const token = authHeader.split(" ")[1];
        const decoded = jwt.verify(token, process.env.JWT_SECRET);

        if (decoded.role !== "customer") {
            return res.status(403).json({
                message: "Only customers can place orders."
            });
        }

        req.userId = decoded.id;
        next();

    } catch (error) {
        return res.status(401).json({
            message: "Your session has expired. Please log in again."
        });
    }
}


// ==========================================
// MONEY CALCULATION
// ==========================================

function roundMoney(amount) {
    return Math.round((Number(amount) + Number.EPSILON) * 100) / 100;
}


// ==========================================
// GENERATE SHOP ORDER NUMBER
// ==========================================

async function generateShopOrderNumber(session) {

    const counter = await Counter.findOneAndUpdate(
        { _id: "shopOrderNumber" },
        { $inc: { sequence: 1 } },
        {
            new: true,
            upsert: true,
            setDefaultsOnInsert: false,
            session
        }
    );

    if (!counter) {
        throw new Error("Unable to generate Shop order number.");
    }

    return `GBS-${String(counter.sequence).padStart(4, "0")}`;
}

// ==========================================
// CUSTOMER: CREATE ORDER AND INITIALIZE PAYMENT
// ==========================================

router.post("/", verifyCustomer, async (req, res) => {

    let createdOrder = null;

    try {

        const { items } = req.body;

        if (!Array.isArray(items) || items.length === 0) {
            return res.status(400).json({
                message: "Your cart is empty."
            });
        }

        // Check Flutterwave configuration.
        if (
            !process.env.FLW_SECRET_KEY ||
            !process.env.FLW_SHOP_REDIRECT_URL
        ) {
            return res.status(500).json({
                message: "Shop Flutterwave configuration is incomplete. Please contact support."
            });
        }

        const user = await User.findById(req.userId);

        if (!user) {
            return res.status(404).json({
                message: "Customer account not found."
            });
        }

        if (!user.email) {
            return res.status(400).json({
                message: "Your account must have an email address before making payment."
            });
        }

        const delivery = user.deliveryDetails;

        if (
            !delivery ||
            !delivery.recipientName ||
            !delivery.deliveryPhone ||
            !delivery.state ||
            !delivery.lga ||
            !delivery.address
        ) {
            return res.status(400).json({
                message: "Please save your delivery details before placing an order."
            });
        }


        // ==========================================
        // VERIFY PRODUCTS AND PRICES
        // ==========================================

        const verifiedItems = [];
        let totalAmount = 0;

        for (const item of items) {

            if (!mongoose.Types.ObjectId.isValid(item.productId)) {
                return res.status(400).json({
                    message: "One or more products in your cart are invalid."
                });
            }

            const product = await Product.findById(item.productId);

            if (!product || !product.isAvailable) {
                return res.status(400).json({
                    message: "One or more products are unavailable."
                });
            }

            let variant;

            const hasVariantIndex =
                item.variantIndex !== undefined &&
                item.variantIndex !== null &&
                String(item.variantIndex).trim() !== "";

            const variantIndex = hasVariantIndex
                ? Number(item.variantIndex)
                : NaN;

            if (
                Number.isInteger(variantIndex) &&
                variantIndex >= 0 &&
                variantIndex < product.variants.length
            ) {
                variant = product.variants[variantIndex];

            } else {

                // Fallback for older cart items.
                variant = product.variants.find((v) =>
                    v.unit === item.unit &&
                    String(v.size || "") === String(item.size || "") &&
                    Number(v.price) === Number(item.price)
                );
            }

            const actualUnit = variant
                ? (variant.unit || product.unit || "unit")
                : "";

            const actualSize = variant
                ? String(variant.size || "")
                : "";

            if (
                !variant ||
                Number(variant.price) !== Number(item.price) ||
                actualUnit !== item.unit ||
                actualSize !== String(item.size || "")
            ) {
                return res.status(400).json({
                    message: `${product.name} has an invalid or updated variant or price. Please refresh your cart.`
                });
            }

            const quantity = Number(item.quantity);

            if (!Number.isInteger(quantity) || quantity < 1) {
                return res.status(400).json({
                    message: "Invalid product quantity."
                });
            }

            const price = Number(variant.price);

            verifiedItems.push({
                productId: product._id,
                productName: product.name,
                brand: product.brand || "",
                unit: actualUnit,
                size: actualSize,
                price,
                quantity
            });

            totalAmount += price * quantity;
        }

        totalAmount = roundMoney(totalAmount);

        if (!Number.isFinite(totalAmount) || totalAmount <= 0) {
            return res.status(400).json({
                message: "The order payment amount is invalid."
            });
        }


        // ==========================================
        // GENERATE PAYMENT REFERENCE
        // ==========================================

        const paymentReference =
            `GBFLW-SHOP-${Date.now()}-${crypto.randomBytes(5).toString("hex")}`;


        // ==========================================
        // CREATE PENDING ORDER
        // ==========================================

        createdOrder = await Order.create({

            // No GBS number until payment is verified.
            customer: user._id,

            items: verifiedItems,

            deliveryDetails: {
                recipientName: delivery.recipientName,
                deliveryPhone: delivery.deliveryPhone,
                state: delivery.state,
                lga: delivery.lga,
                address: delivery.address,
                landmark: delivery.landmark || ""
            },

            totalAmount,

            paymentProvider: "flutterwave",

            paymentReference,

            paymentTransactionId: "",

            paymentVerifiedAt: null,

            paymentStatus: "Unpaid",

            orderStatus: "Pending"

        });


        // ==========================================
        // INITIALIZE FLUTTERWAVE CHECKOUT
        // ==========================================

        const flutterwaveResponse = await fetch(
            "https://api.flutterwave.com/v3/payments",
            {
                method: "POST",

                headers: {
                    Authorization: `Bearer ${process.env.FLW_SECRET_KEY}`,
                    "Content-Type": "application/json"
                },

                body: JSON.stringify({

                    tx_ref: paymentReference,

                    amount: totalAmount,

                    currency: "NGN",

                    redirect_url: process.env.FLW_SHOP_REDIRECT_URL,

                    customer: {
                        email: user.email,
                        name: user.fullName || delivery.recipientName,
                        phonenumber: user.phone || delivery.deliveryPhone
                    },

                    customizations: {
                        title: "GREENBRO AGRO",
                        description: "Shop order payment"
                    },

                    meta: {
                        orderId: String(createdOrder._id)
                    }

                })
            }
        );

        const flutterwaveData = await flutterwaveResponse.json();

        if (
            !flutterwaveResponse.ok ||
            flutterwaveData.status !== "success" ||
            !flutterwaveData.data?.link
        ) {
            throw new Error(
                flutterwaveData.message ||
                "Unable to create Flutterwave checkout."
            );
        }

        return res.status(201).json({

            success: true,

            message: "Your order has been prepared. Complete payment to confirm it.",

            checkoutUrl: flutterwaveData.data.link,

            paymentReference,

            amount: totalAmount,

            currency: "NGN",

            orderId: createdOrder._id

        });

    } catch (error) {

        console.error(
            "Create Shop order/payment error:",
            error
        );

        // Remove the unpaid order if checkout initialization fails.
        if (createdOrder) {
            await Order.deleteOne({
                _id: createdOrder._id,
                paymentStatus: "Unpaid"
            }).catch(console.error);
        }

        return res.status(500).json({
            message: error.message ||
                "Unable to prepare Shop payment. Please try again."
        });

    }

});


// ==========================================
// CUSTOMER: VERIFY FLUTTERWAVE SHOP PAYMENT
// ==========================================

router.post("/verify-payment", verifyCustomer, async (req, res) => {

    const { transactionId, reference } = req.body;

    try {

        if (
            !transactionId ||
            !reference ||
            !/^\d+$/.test(String(transactionId))
        ) {
            return res.status(400).json({
                message: "A valid Flutterwave transaction ID and payment reference are required."
            });
        }

        // Find the order belonging to this customer.
        const order = await Order.findOne({
            paymentReference: reference,
            customer: req.userId,
            paymentProvider: "flutterwave"
        });

        if (!order) {
            return res.status(404).json({
                message: "Shop payment record not found."
            });
        }

        // Idempotency: never credit an already-paid order twice.
        if (order.paymentStatus === "Paid") {
            return res.json({
                success: true,
                message: "This Shop payment has already been verified.",
                order
            });
        }

        if (order.paymentStatus !== "Unpaid") {
            return res.status(400).json({
                message: "This order is no longer awaiting payment."
            });
        }


        // ==========================================
        // VERIFY DIRECTLY WITH FLUTTERWAVE
        // ==========================================

        const verifyResponse = await fetch(
            `https://api.flutterwave.com/v3/transactions/${encodeURIComponent(transactionId)}/verify`,
            {
                method: "GET",

                headers: {
                    Authorization: `Bearer ${process.env.FLW_SECRET_KEY}`,
                    "Content-Type": "application/json"
                }
            }
        );

        const verifyResult = await verifyResponse.json();

        if (
            !verifyResponse.ok ||
            verifyResult.status !== "success"
        ) {
            return res.status(400).json({
                message: "Flutterwave could not verify this transaction."
            });
        }

        const transaction = verifyResult.data;

        // Verify transaction reference.
        if (
            String(transaction.tx_ref) !== order.paymentReference
        ) {
            return res.status(400).json({
                message: "Payment reference does not match this order."
            });
        }

        // Check transaction currency.
        if (
            String(transaction.currency).toUpperCase() !== "NGN"
        ) {
            return res.status(400).json({
                message: "Payment currency does not match this order."
            });
        }

        // Check exact payment amount.
        if (
            Number(transaction.amount).toFixed(2) !==
            Number(order.totalAmount).toFixed(2)
        ) {
            return res.status(400).json({
                message: "The payment amount does not match the expected order amount."
            });
        }

        if (transaction.status !== "successful") {

            if (transaction.status === "failed") {
                await Order.updateOne(
                    {
                        _id: order._id,
                        paymentStatus: "Unpaid"
                    },
                    {
                        $set: {
                            paymentStatus: "Failed"
                        }
                    }
                );
            }

            return res.status(400).json({
                message: "Flutterwave has not confirmed a successful payment."
            });
        }


        // ==========================================
        // ACTIVATE ORDER AND GENERATE GBS NUMBER
        // ==========================================

        const session = await mongoose.startSession();

        let verifiedOrder = null;
        let alreadyProcessed = false;

        try {

            await session.withTransaction(async () => {

                const currentOrder = await Order.findOne({
                    _id: order._id,
                    customer: req.userId
                }).session(session);

                if (!currentOrder) {
                    throw new Error("Shop order could not be found.");
                }

                if (currentOrder.paymentStatus === "Paid") {
                    alreadyProcessed = true;
                    verifiedOrder = currentOrder;
                    return;
                }

                if (currentOrder.paymentStatus !== "Unpaid") {
                    throw new Error(
                        "This order is no longer awaiting payment."
                    );
                }

                if (
                    currentOrder.paymentReference !== reference
                ) {
                    throw new Error(
                        "Payment reference does not match this order."
                    );
                }

                // Generate GBS number only after payment is verified.
                const orderNumber =
                    await generateShopOrderNumber(session);

                currentOrder.orderNumber = orderNumber;

                currentOrder.paymentStatus = "Paid";

                currentOrder.paymentTransactionId =
                    String(transactionId);

                currentOrder.paymentVerifiedAt = new Date();

                currentOrder.orderStatus = "Pending";

                await currentOrder.save({ session });

                verifiedOrder = currentOrder;

            });

        } finally {
            await session.endSession();
        }

        return res.json({

            success: true,

            message: alreadyProcessed
                ? "This Shop payment has already been verified."
                : "Payment verified successfully. Your Shop order is now confirmed.",

            order: verifiedOrder

        });

    } catch (error) {

        console.error(
            "Flutterwave Shop payment verification error:",
            error
        );

        return res.status(500).json({
            message: error.message ||
                "Unable to verify Shop payment at this time."
        });

    }

});


// ==========================================
// CUSTOMER: GET OWN ORDER HISTORY
// ==========================================

router.get("/my-orders", verifyCustomer, async (req, res) => {

    try {

        const orders = await Order.find({
            customer: req.userId
        }).sort({ createdAt: -1 });

        return res.status(200).json({
            orders
        });

    } catch (error) {

        console.error("Fetch orders error:", error.message);

        return res.status(500).json({
            message: "Unable to load your orders."
        });

    }

});


// ==========================================
// ADMIN: GET ALL CUSTOMER ORDERS
// Requires manageOrders permission
// ==========================================

router.get(
    "/admin/all",
    ...manageOrdersAccess,
    async (req, res) => {

        try {

            // Assign references to older orders that do not have one.
            // Never assign a GBS number to an unpaid new payment order.
            const oldOrders = await Order.find({

                $and: [

                    {
                        $or: [
                            { orderNumber: { $exists: false } },
                            { orderNumber: null },
                            { orderNumber: "" }
                        ]
                    },

                    {
                        $or: [
                            { paymentReference: { $exists: false } },
                            { paymentReference: null },
                            { paymentReference: "" },
                            { paymentStatus: "Paid" }
                        ]
                    }

                ]

            }).sort({ createdAt: 1, _id: 1 });


            for (const oldOrder of oldOrders) {

                const orderNumber =
                    await generateShopOrderNumber(null);

                await Order.updateOne(
                    {
                        _id: oldOrder._id,
                        $or: [
                            { orderNumber: { $exists: false } },
                            { orderNumber: null },
                            { orderNumber: "" }
                        ]
                    },
                    {
                        $set: { orderNumber }
                    }
                );

            }


            const orders = await Order.find()
                .populate("customer", "fullName email phone")
                .sort({ createdAt: -1 });

            return res.status(200).json({
                orders
            });

        } catch (error) {

            console.error(
                "Admin fetch orders error:",
                error
            );

            return res.status(500).json({
                message: "Unable to load customer orders."
            });

        }

    }
);


// ==========================================
// ADMIN: UPDATE ORDER STATUS
// Requires manageOrders permission
// ==========================================

router.put(
    "/admin/:id/status",
    ...manageOrdersAccess,
    async (req, res) => {

        try {

            const { status } = req.body;

            const allowedStatuses = [
                "Pending",
                "Confirmed",
                "Processing",
                "Dispatched",
                "Delivered"
            ];

            if (!allowedStatuses.includes(status)) {
                return res.status(400).json({
                    message: "Invalid order status."
                });
            }

            const order = await Order.findById(req.params.id);

            if (!order) {
                return res.status(404).json({
                    message: "Order not found."
                });
            }

            // Prevent processing or dispatching an unpaid new order.
            if (
                order.paymentReference &&
                order.paymentStatus !== "Paid"
            ) {
                return res.status(403).json({
                    message: "This order cannot be processed because payment has not been confirmed."
                });
            }

            order.orderStatus = status;

            await order.save();

            return res.status(200).json({
                message: "Order status updated successfully.",
                order
            });

        } catch (error) {

            console.error(
                "Update order status error:",
                error
            );

            return res.status(500).json({
                message: "Unable to update order status."
            });

        }

    }
);


module.exports = router;
