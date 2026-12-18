
const express = require("express");
const mongoose = require("mongoose");
const crypto = require("crypto");

const ContributionOrder = require("../models/ContributionOrder");
const ContributionPayment = require("../models/ContributionPayment");
const ContributionPackage = require("../models/ContributionPackage");
const DeliveryLocation = require("../models/DeliveryLocation");
const Product = require("../models/Product");
const Counter = require("../models/Counter");

const userAuth = require("../middleware/userAuth");
const adminAuth = require("../middleware/adminAuth");
const permissionAuth = require("../middleware/permissionAuth");

const router = express.Router();

const manageContributionOrdersAccess = [
    adminAuth,
    permissionAuth("manageContributionOrders")
];


// ==========================================
// CUSTOMER ROLE CHECK
// ==========================================

function customerOnly(req, res, next) {

    if (!req.user || req.user.role !== "customer") {
        return res.status(403).json({
            message: "Only customers can manage contribution subscriptions."
        });
    }

    next();
}


// ==========================================
// GENERATE UNIQUE CONTRIBUTION NUMBER
// ==========================================

async function generateContributionNumber(session) {

    const counter = await Counter.findOneAndUpdate(
        { _id: "contributionNumber" },
        { $inc: { sequence: 1 } },
        {
            new: true,
            upsert: true,
            setDefaultsOnInsert: true,
            session
        }
    );

    if (!counter) {
        throw new Error("Unable to generate contribution reference.");
    }

    return `GBC-${String(counter.sequence).padStart(5, "0")}`;
}


// ==========================================
// CHECK PACKAGE AVAILABILITY
// ==========================================

function checkPackageAvailability(pkg) {

    if (pkg.status !== "active") {
        throw new Error(
            "This contribution package is not currently available."
        );
    }

    if (
        !Number.isFinite(Number(pkg.totalPrice)) ||
        Number(pkg.totalPrice) <= 0
    ) {
        throw new Error("This package has an invalid price.");
    }

    if (
        !Number.isInteger(Number(pkg.contributionDuration)) ||
        Number(pkg.contributionDuration) < 1
    ) {
        throw new Error("This package has an invalid contribution duration.");
    }

    if (
        !Number.isFinite(Number(pkg.monthlyContribution)) ||
        Number(pkg.monthlyContribution) <= 0
    ) {
        throw new Error("This package has an invalid monthly contribution.");
    }
}


// ==========================================
// CREATE PACKAGE SNAPSHOT
// ==========================================

async function createPackageSnapshot(pkg) {

    const snapshotItems = [];

    for (const item of pkg.items || []) {

        let itemName = String(item.itemName || "").trim();
        let unit = String(item.unit || "").trim();

        if (!itemName && item.product) {

            const product = await Product.findById(item.product)
                .select("name brand");

            if (product) {
                itemName = product.name;
            }

            if (!unit) {
                unit = [
                    item.variantSize,
                    item.variantUnit
                ].filter(Boolean).join(" ");
            }
        }

        if (!itemName) {
            throw new Error(
                "A food item in this package has no valid name. Please update the package."
            );
        }

        if (!unit) {
            throw new Error(
                `Please update the size or unit for ${itemName}.`
            );
        }

        const quantity = Number(item.quantity);

        if (!Number.isFinite(quantity) || quantity <= 0) {
            throw new Error(
                `The quantity for ${itemName} is invalid.`
            );
        }

        const snapshotItem = {
            itemName,
            unit,
            quantity
        };

        if (item.product) {
            snapshotItem.product = item.product;
            snapshotItem.productName = itemName;
            snapshotItem.brand = item.brand || "";
            snapshotItem.variantUnit = item.variantUnit || "";
            snapshotItem.variantSize = item.variantSize || "";
        }

        if (item.unitPrice !== undefined) {
            snapshotItem.unitPrice = Number(item.unitPrice);
        }

        if (item.subtotal !== undefined) {
            snapshotItem.subtotal = Number(item.subtotal);
        }

        snapshotItems.push(snapshotItem);
    }

    if (snapshotItems.length === 0) {
        throw new Error("This package has no food items.");
    }

    return {
        name: pkg.name,
        description: pkg.description || "",
        items: snapshotItems,
        foodItemsTotal: Number(pkg.foodItemsTotal),
        adminCost: Number(pkg.adminCost),
        totalPrice: Number(pkg.totalPrice),
        contributionDuration: Number(pkg.contributionDuration),
        monthlyContribution: Number(pkg.monthlyContribution)
    };
}


// ==========================================
// MONEY CALCULATION
// ==========================================

function roundMoney(amount) {
    return Math.round((Number(amount) + Number.EPSILON) * 100) / 100;
}


// ==========================================
// CALCULATE FIRST DELIVERY PAYMENT
// ==========================================

function calculateDeliveryAmountDue(
    paymentPlan,
    totalDeliveryFee,
    duration
) {

    switch (paymentPlan) {

        case "full":
            return totalDeliveryFee;

        case "twice":
            return Math.ceil(totalDeliveryFee / 2);

        case "monthly":
            return Math.floor(totalDeliveryFee / duration);

        case "end":
            return 0;

        default:
            throw new Error("Invalid delivery payment arrangement.");
    }
}


// ==========================================
// CUSTOMER: CREATE SUBSCRIPTION AND PAYMENT
// ==========================================

router.post(
    "/subscribe",
    userAuth,
    customerOnly,
    async (req, res) => {

        let createdOrder = null;
        let createdPayment = null;

        try {

            const {
                packageId,
                slots,
                deliveryLocationId,
                recipientName,
                recipientPhone,
                deliveryAddress,
                landmark,
                paymentPlan,
                agreementAccepted,
                agreementVersion
            } = req.body;

            // Validate package ID.
            if (!mongoose.Types.ObjectId.isValid(packageId)) {
                return res.status(400).json({
                    message: "Please select a valid contribution package."
                });
            }

            // Validate slots.
            const selectedSlots = Number(slots);

            if (
                !Number.isInteger(selectedSlots) ||
                selectedSlots < 1 ||
                selectedSlots > 100
            ) {
                return res.status(400).json({
                    message: "Please select a valid number of slots."
                });
            }

            // Validate delivery location.
            if (!mongoose.Types.ObjectId.isValid(deliveryLocationId)) {
                return res.status(400).json({
                    message: "Please select a valid delivery location."
                });
            }

            // Validate recipient information.
            if (
                !recipientName ||
                !recipientPhone ||
                !deliveryAddress
            ) {
                return res.status(400).json({
                    message: "Please provide the recipient's name, phone number and full delivery address."
                });
            }

            if (
                typeof recipientName !== "string" ||
                typeof recipientPhone !== "string" ||
                typeof deliveryAddress !== "string" ||
                recipientName.trim().length > 120 ||
                recipientPhone.trim().length > 30 ||
                deliveryAddress.trim().length > 500 ||
                String(landmark || "").trim().length > 200
            ) {
                return res.status(400).json({
                    message: "One or more delivery details are invalid."
                });
            }

            // Validate delivery payment plan.
            if (!["full", "twice", "monthly", "end"].includes(paymentPlan)) {
                return res.status(400).json({
                    message: "Please select a valid delivery payment arrangement."
                });
            }

            // Agreement must be accepted.
            if (agreementAccepted !== true) {
                return res.status(400).json({
                    message: "You must accept the contribution agreement before subscribing."
                });
            }

            // Load package from database.
            const pkg = await ContributionPackage.findById(packageId);

            if (!pkg) {
                return res.status(404).json({
                    message: "Contribution package not found."
                });
            }

            checkPackageAvailability(pkg);

            // Prevent another active subscription to the same package.
            const existingOrder = await ContributionOrder.findOne({
                customer: req.user._id,
                contributionPackage: pkg._id,
                status: "active"
            });

            if (existingOrder) {
                return res.status(409).json({
                    message: "You already have an active subscription to this package.",
                    order: existingOrder
                });
            }

            // Load active delivery location.
            const location = await DeliveryLocation.findOne({
                _id: deliveryLocationId,
                isActive: true
            });

            if (!location) {
                return res.status(400).json({
                    message: "This delivery location is unavailable. Please select another location."
                });
            }

            // Save package snapshot.
            const packageSnapshot = await createPackageSnapshot(pkg);

            const duration = packageSnapshot.contributionDuration;

            // Food contribution calculations.
            const totalFoodContribution = roundMoney(
                packageSnapshot.totalPrice * selectedSlots
            );

            const monthlyFoodContribution = roundMoney(
                packageSnapshot.monthlyContribution * selectedSlots
            );

            // Delivery calculations.
            const deliveryFeePerSlot = roundMoney(location.deliveryFee);

            const totalDeliveryFee = roundMoney(
                deliveryFeePerSlot * selectedSlots
            );

            const deliveryAmountDueNow = calculateDeliveryAmountDue(
                paymentPlan,
                totalDeliveryFee,
                duration
            );

            // First payment is food contribution plus delivery amount due.
            const foodAmountDueNow = monthlyFoodContribution;

            const firstPaymentAmount = roundMoney(
                foodAmountDueNow + deliveryAmountDueNow
            );

            if (firstPaymentAmount <= 0) {
                return res.status(400).json({
                    message: "The initial payment amount is invalid."
                });
            }

            // Flutterwave configuration.
            if (
                !process.env.FLW_SECRET_KEY ||
                !process.env.FLW_REDIRECT_URL
            ) {
                throw new Error(
                    "Flutterwave configuration is incomplete. Please contact support."
                );
            }

            if (!req.user.email) {
                throw new Error(
                    "Your account must have an email address before making payment."
                );
            }

            // Create pending subscription.
            // No GBC number is generated at this stage.
            createdOrder = await ContributionOrder.create({

                customer: req.user._id,

                contributionPackage: pkg._id,

                slots: selectedSlots,

                packageSnapshot,

                totalAmount: totalFoodContribution,

                amountPaid: 0,

                outstandingBalance: totalFoodContribution,

                delivery: {
                    deliveryLocation: location._id,
                    areaName: location.areaName,

                    recipientName: recipientName.trim(),
                    recipientPhone: recipientPhone.trim(),

                    deliveryAddress: deliveryAddress.trim(),
                    landmark: String(landmark || "").trim(),

                    deliveryFeePerSlot,
                    totalDeliveryFee,

                    paymentPlan,

                    deliveryAmountPaid: 0,

                    deliveryOutstandingBalance: totalDeliveryFee,

                    deliveryAmountDueNow
                },

                agreement: {
                    accepted: true,
                    acceptedAt: new Date(),
                    version: agreementVersion || "1.0"
                },

                status: "pending"

            });

            // Generate unique payment reference.
            const paymentReference =
                `GBFLW-${Date.now()}-${crypto.randomBytes(5).toString("hex")}`;

            // Create pending payment record.
            createdPayment = await ContributionPayment.create({

                contributionOrder: createdOrder._id,

                customer: req.user._id,

                amount: firstPaymentAmount,

                foodContributionAmount: foodAmountDueNow,

                deliveryAmount: deliveryAmountDueNow,

                currency: "NGN",

                paymentProvider: "flutterwave",

                reference: paymentReference,

                status: "pending",

                paymentType: "initial"

            });

            // Create Flutterwave hosted checkout.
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

                        amount: firstPaymentAmount,

                        currency: "NGN",

                        redirect_url: process.env.FLW_REDIRECT_URL,

                        customer: {
                            email: req.user.email,
                            name: req.user.fullName || recipientName.trim(),
                            phonenumber: req.user.phone || recipientPhone.trim()
                        },

                        customizations: {
                            title: "GREENBRO AGRO",
                            description: "Contribution subscription first payment"
                        },

                        meta: {
                            contributionOrderId: String(createdOrder._id),
                            contributionPaymentId: String(createdPayment._id)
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

                message: "Your contribution subscription has been prepared. Complete payment to activate it.",

                checkoutUrl: flutterwaveData.data.link,

                paymentReference,

                amount: firstPaymentAmount,

                currency: "NGN",

                orderId: createdOrder._id

            });

        } catch (error) {

            console.error(
                "Create contribution subscription/payment error:",
                error
            );

            // Remove unpaid records if checkout creation failed.
            if (createdPayment) {
                await ContributionPayment.deleteOne({
                    _id: createdPayment._id,
                    status: "pending"
                }).catch(console.error);
            }

            if (createdOrder) {
                await ContributionOrder.deleteOne({
                    _id: createdOrder._id,
                    status: "pending"
                }).catch(console.error);
            }

            return res.status(400).json({
                message: error.message ||
                    "Unable to prepare contribution payment."
            });

        }

    }
);


// ==========================================
// CUSTOMER: VERIFY FLUTTERWAVE PAYMENT
// ==========================================

router.post(
    "/verify-payment",
    userAuth,
    customerOnly,
    async (req, res) => {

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

            // Find payment belonging to this customer.
            const payment = await ContributionPayment.findOne({
                reference,
                customer: req.user._id,
                paymentProvider: "flutterwave"
            });

            if (!payment) {
                return res.status(404).json({
                    message: "Payment record not found."
                });
            }

            // Idempotency: never credit an already successful payment twice.
            if (payment.status === "successful") {

                const existingOrder = await ContributionOrder.findById(
                    payment.contributionOrder
                );

                return res.json({
                    success: true,
                    message: "This payment has already been verified.",
                    order: existingOrder
                });
            }

            // Verify directly with Flutterwave.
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

            if (!verifyResponse.ok || verifyResult.status !== "success") {
                return res.status(400).json({
                    message: "Flutterwave could not verify this transaction."
                });
            }

            const transaction = verifyResult.data;

            // Check every important transaction detail.
            if (
                transaction.status !== "successful" ||
                String(transaction.tx_ref) !== payment.reference ||
                String(transaction.currency).toUpperCase() !== payment.currency ||
                Number(transaction.amount) !== Number(payment.amount)
            ) {

                await ContributionPayment.updateOne(
                    {
                        _id: payment._id,
                        status: "pending"
                    },
                    {
                        $set: {
                            status: "failed",
                            transactionId: String(transactionId)
                        }
                    }
                );

                return res.status(400).json({
                    message: "Payment verification failed. The transaction details do not match the expected payment."
                });
            }

            // Confirm order still exists.
            const orderExists = await ContributionOrder.exists({
                _id: payment.contributionOrder,
                customer: req.user._id
            });

            if (!orderExists) {
                return res.status(404).json({
                    message: "The contribution order linked to this payment could not be found."
                });
            }

            // Credit payment and activate subscription atomically.
            // MongoDB Atlas supports transactions.
            const session = await mongoose.startSession();

            let verifiedOrder = null;
            let alreadyProcessed = false;

            try {

                await session.withTransaction(async () => {

                    const currentPayment =
                        await ContributionPayment.findById(payment._id)
                            .session(session);

                    if (!currentPayment) {
                        throw new Error("Payment record no longer exists.");
                    }

                    if (currentPayment.status === "successful") {
                        alreadyProcessed = true;

                        verifiedOrder =
                            await ContributionOrder.findById(
                                currentPayment.contributionOrder
                            ).session(session);

                        return;
                    }

                    if (currentPayment.status !== "pending") {
                        throw new Error(
                            "This payment is no longer pending."
                        );
                    }

                    const currentOrder =
                        await ContributionOrder.findOne({
                            _id: currentPayment.contributionOrder,
                            customer: req.user._id,
                            status: "pending"
                        }).session(session);

                    if (!currentOrder) {
                        throw new Error(
                            "This contribution subscription is no longer pending."
                        );
                    }

                    // Generate GBC only now, after successful verification.
                    const contributionNumber =
                        await generateContributionNumber(session);

                    currentPayment.status = "successful";
                    currentPayment.transactionId = String(transactionId);
                    currentPayment.paidAt = new Date();
                    currentPayment.verifiedAt = new Date();

                    await currentPayment.save({ session });

                    const foodPaid = Number(
                        currentPayment.foodContributionAmount
                    );

                    const deliveryPaid = Number(
                        currentPayment.deliveryAmount
                    );

                    currentOrder.contributionNumber = contributionNumber;

                    currentOrder.amountPaid = foodPaid;

                    currentOrder.outstandingBalance = Math.max(
                        0,
                        roundMoney(currentOrder.totalAmount - foodPaid)
                    );

                    currentOrder.delivery.deliveryAmountPaid = deliveryPaid;

                    currentOrder.delivery.deliveryOutstandingBalance = Math.max(
                        0,
                        roundMoney(
                            currentOrder.delivery.totalDeliveryFee - deliveryPaid
                        )
                    );

                    currentOrder.status = "active";

                    currentOrder.firstPaymentAt = new Date();

                    currentOrder.startDate = new Date();

                    // Next contribution due date: last calendar day
                    // of the current month.
                    const now = new Date();

                    currentOrder.nextPaymentDate = new Date(
                        now.getFullYear(),
                        now.getMonth() + 1,
                        0
                    );

                    await currentOrder.save({ session });

                    verifiedOrder = currentOrder;

                });

            } finally {
                await session.endSession();
            }

            return res.json({

                success: true,

                message: alreadyProcessed
                    ? "This payment has already been verified."
                    : "Payment verified successfully. Your contribution subscription is now active.",

                order: verifiedOrder

            });

        } catch (error) {

            console.error(
                "Flutterwave payment verification error:",
                error
            );

            return res.status(500).json({
                message: error.message ||
                    "Unable to verify payment at this time."
            });

        }

    }
);


// ==========================================
// CUSTOMER: GET MY CONTRIBUTION ORDERS
// ==========================================

router.get(
    "/my-orders",
    userAuth,
    customerOnly,
    async (req, res) => {

        try {

            const orders = await ContributionOrder.find({
                customer: req.user._id
            }).sort({ createdAt: -1 });

            return res.json({
                success: true,
                orders
            });

        } catch (error) {

            console.error(
                "Customer contribution orders error:",
                error
            );

            return res.status(500).json({
                message: "Unable to load your contribution orders."
            });

        }

    }
);


// ==========================================
// CUSTOMER: VIEW ONE CONTRIBUTION ORDER
// ==========================================

router.get(
    "/my-orders/:id",
    userAuth,
    customerOnly,
    async (req, res) => {

        try {

            if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
                return res.status(400).json({
                    message: "Invalid contribution order."
                });
            }

            const order = await ContributionOrder.findOne({
                _id: req.params.id,
                customer: req.user._id
            });

            if (!order) {
                return res.status(404).json({
                    message: "Contribution order not found."
                });
            }

            const payments = await ContributionPayment.find({
                contributionOrder: order._id,
                customer: req.user._id
            }).sort({ createdAt: -1 });

            return res.json({
                success: true,
                order,
                payments
            });

        } catch (error) {

            console.error(
                "View customer contribution order error:",
                error
            );

            return res.status(500).json({
                message: "Unable to retrieve contribution order."
            });

        }

    }
);


// ==========================================
// ADMIN: GET ALL CONTRIBUTION ORDERS
// ==========================================

router.get(
    "/admin/all",
    ...manageContributionOrdersAccess,
    async (req, res) => {

        try {

            const orders = await ContributionOrder.find()
                .populate("customer", "fullName email phone")
                .populate("contributionPackage", "name")
                .populate("delivery.deliveryLocation", "areaName deliveryFee")
                .sort({ createdAt: -1 });

            return res.json({
                success: true,
                orders
            });

        } catch (error) {

            console.error(
                "Admin contribution orders error:",
                error
            );

            return res.status(500).json({
                message: "Unable to load contribution orders."
            });

        }

    }
);


// ==========================================
// ADMIN: VIEW ONE CONTRIBUTION ORDER
// ==========================================

router.get(
    "/admin/:id",
    ...manageContributionOrdersAccess,
    async (req, res) => {

        try {

            if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
                return res.status(400).json({
                    message: "Invalid contribution order."
                });
            }

            const order = await ContributionOrder.findById(req.params.id)
                .populate("customer", "fullName email phone")
                .populate("contributionPackage", "name")
                .populate("delivery.deliveryLocation", "areaName deliveryFee");

            if (!order) {
                return res.status(404).json({
                    message: "Contribution order not found."
                });
            }

            const payments = await ContributionPayment.find({
                contributionOrder: order._id
            }).sort({ createdAt: -1 });

            return res.json({
                success: true,
                order,
                payments
            });

        } catch (error) {

            console.error(
                "Admin view contribution order error:",
                error
            );

            return res.status(500).json({
                message: "Unable to retrieve contribution order."
            });

        }

    }
);


module.exports = router;
