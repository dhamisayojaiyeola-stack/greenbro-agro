
const express = require("express");
const mongoose = require("mongoose");

const ContributionOrder = require("../models/ContributionOrder");
const DeliveryLocation = require("../models/DeliveryLocation");
const ContributionLocationRequest = require("../models/ContributionLocationRequest");

const userAuth = require("../middleware/userAuth");
const adminAuth = require("../middleware/adminAuth");
const permissionAuth = require("../middleware/permissionAuth");

const manageContributionLocationRequestsAccess = [
    adminAuth,
    permissionAuth("manageContributionLocationRequests")
];

const router = express.Router();


// ==========================================
// CUSTOMER ROLE CHECK
// ==========================================

function customerOnly(req, res, next) {

    if (!req.user || req.user.role !== "customer") {
        return res.status(403).json({
            message: "Only customers can request delivery location changes."
        });
    }

    next();
}


// ==========================================
// HIDE FULL BANK ACCOUNT NUMBER IN CUSTOMER RESPONSES
// ==========================================

function safeCustomerRequest(request) {

    const data = request.toObject
        ? request.toObject()
        : { ...request };

    if (
        data.bankDetails &&
        data.bankDetails.accountNumber
    ) {
        const accountNumber = data.bankDetails.accountNumber;

        data.bankDetails.accountNumber =
            accountNumber.length >= 4
                ? `******${accountNumber.slice(-4)}`
                : "******";
    }

    return data;
}


// ==========================================
// CUSTOMER: SUBMIT LOCATION CHANGE REQUEST
// ==========================================

router.post(
    "/",
    userAuth,
    customerOnly,
    async (req, res) => {

        try {

            const {
                contributionOrderId,
                deliveryLocationId,
                recipientName,
                recipientPhone,
                deliveryAddress,
                landmark,
                reason,
                refundMethod,
                bankDetails
            } = req.body;

            // Validate IDs.
            if (
                !mongoose.Types.ObjectId.isValid(contributionOrderId) ||
                !mongoose.Types.ObjectId.isValid(deliveryLocationId)
            ) {
                return res.status(400).json({
                    message: "Please select a valid contribution and delivery location."
                });
            }

            // Validate delivery information.
            if (
                typeof recipientName !== "string" ||
                typeof recipientPhone !== "string" ||
                typeof deliveryAddress !== "string" ||
                !recipientName.trim() ||
                !recipientPhone.trim() ||
                !deliveryAddress.trim()
            ) {
                return res.status(400).json({
                    message: "Recipient name, phone number and full delivery address are required."
                });
            }

            // Validate field lengths.
            if (
                recipientName.trim().length > 120 ||
                recipientPhone.trim().length > 30 ||
                deliveryAddress.trim().length > 500 ||
                String(landmark || "").trim().length > 200 ||
                String(reason || "").trim().length > 500
            ) {
                return res.status(400).json({
                    message: "One or more submitted details are too long."
                });
            }

            // Validate refund preference.
            if (
                !["original_payment", "bank_account"].includes(refundMethod)
            ) {
                return res.status(400).json({
                    message: "Please select a valid refund method."
                });
            }

            let savedBankDetails = {
                accountName: "",
                bankName: "",
                accountNumber: ""
            };

            // Bank details are required only for bank account refunds.
            if (refundMethod === "bank_account") {

                const accountName =
                    typeof bankDetails?.accountName === "string"
                        ? bankDetails.accountName.trim()
                        : "";

                const bankName =
                    typeof bankDetails?.bankName === "string"
                        ? bankDetails.bankName.trim()
                        : "";

                const accountNumber =
                    typeof bankDetails?.accountNumber === "string"
                        ? bankDetails.accountNumber.trim()
                        : "";

                if (!accountName || !bankName || !accountNumber) {
                    return res.status(400).json({
                        message: "Account name, bank name and account number are required for bank account refunds."
                    });
                }

                if (
                    accountName.length > 120 ||
                    bankName.length > 120 ||
                    !/^\d{10}$/.test(accountNumber)
                ) {
                    return res.status(400).json({
                        message: "Please provide valid bank details. The account number must contain 10 digits."
                    });
                }

                savedBankDetails = {
                    accountName,
                    bankName,
                    accountNumber
                };
            }

            // Find the customer's contribution.
            const order = await ContributionOrder.findOne({
                _id: contributionOrderId,
                customer: req.user._id
            });

            if (!order) {
                return res.status(404).json({
                    message: "Contribution subscription not found."
                });
            }

            // Only active subscriptions can request changes.
            if (order.status !== "active") {
                return res.status(400).json({
                    message: "Only active contribution subscriptions can request a delivery location change."
                });
            }

            // Check for an existing pending request.
            const existingRequest =
                await ContributionLocationRequest.findOne({
                    contributionOrder: order._id,
                    status: "pending"
                });

            if (existingRequest) {
                return res.status(409).json({
                    message: "You already have a pending delivery location change request."
                });
            }

            // Confirm that the new location is active.
            const location = await DeliveryLocation.findOne({
                _id: deliveryLocationId,
                isActive: true
            });

            if (!location) {
                return res.status(400).json({
                    message: "The selected delivery location is unavailable."
                });
            }

            // Save current delivery information for admin review.
            const currentDetails = {
                areaName: order.delivery?.areaName || "",
                recipientName: order.delivery?.recipientName || "",
                recipientPhone: order.delivery?.recipientPhone || "",
                deliveryAddress: order.delivery?.deliveryAddress || "",
                landmark: order.delivery?.landmark || ""
            };

            const locationRequest =
                await ContributionLocationRequest.create({

                    contributionOrder: order._id,

                    customer: req.user._id,

                    currentDetails,

                    requestedDeliveryLocation: location._id,

                    requestedAreaName: location.areaName,

                    requestedRecipientName: recipientName.trim(),

                    requestedRecipientPhone: recipientPhone.trim(),

                    requestedDeliveryAddress: deliveryAddress.trim(),

                    requestedLandmark: String(landmark || "").trim(),

                    reason: String(reason || "").trim(),

                    refundMethod,

                    bankDetails: savedBankDetails,

                    status: "pending"

                });

            return res.status(201).json({

                success: true,

                message: "Your delivery location change request has been submitted. It is awaiting admin review.",

                request: safeCustomerRequest(locationRequest)

            });

        } catch (error) {

            console.error(
                "Submit contribution location request error:",
                error
            );

            if (error.code === 11000) {
                return res.status(409).json({
                    message: "You already have a pending request for this contribution."
                });
            }

            return res.status(500).json({
                message: "Unable to submit your location change request."
            });

        }

    }
);


// ==========================================
// CUSTOMER: VIEW MY LOCATION CHANGE REQUESTS
// ==========================================

router.get(
    "/my-requests",
    userAuth,
    customerOnly,
    async (req, res) => {

        try {

            const requests = await ContributionLocationRequest.find({
                customer: req.user._id
            })
                .populate("requestedDeliveryLocation", "areaName deliveryFee")
                .sort({ createdAt: -1 });

            return res.json({
                success: true,
                requests: requests.map(safeCustomerRequest)
            });

        } catch (error) {

            console.error(
                "Load customer location requests error:",
                error
            );

            return res.status(500).json({
                message: "Unable to load your location change requests."
            });

        }

    }
);


// ==========================================
// CUSTOMER: VIEW REQUESTS FOR ONE CONTRIBUTION
// ==========================================

router.get(
    "/my-requests/:orderId",
    userAuth,
    customerOnly,
    async (req, res) => {

        try {

            if (!mongoose.Types.ObjectId.isValid(req.params.orderId)) {
                return res.status(400).json({
                    message: "Invalid contribution subscription."
                });
            }

            const order = await ContributionOrder.findOne({
                _id: req.params.orderId,
                customer: req.user._id
            });

            if (!order) {
                return res.status(404).json({
                    message: "Contribution subscription not found."
                });
            }

            const requests = await ContributionLocationRequest.find({
                contributionOrder: order._id,
                customer: req.user._id
            })
                .populate("requestedDeliveryLocation", "areaName deliveryFee")
                .sort({ createdAt: -1 });

            return res.json({
                success: true,
                requests: requests.map(safeCustomerRequest)
            });

        } catch (error) {

            console.error(
                "View contribution location requests error:",
                error
            );

            return res.status(500).json({
                message: "Unable to retrieve location change requests."
            });

        }

    }
);


// ==========================================
// MONEY CALCULATION
// ==========================================

function roundMoney(amount) {
    return Math.round((Number(amount) + Number.EPSILON) * 100) / 100;
}


// ==========================================
// ADMIN: VIEW ALL LOCATION CHANGE REQUESTS
// ==========================================

router.get(
    "/admin/all",
    ...manageContributionLocationRequestsAccess,
    async (req, res) => {

        try {

            const requests = await ContributionLocationRequest.find()
                .populate("customer", "fullName email phone")
                .populate("contributionOrder")
                .populate("requestedDeliveryLocation", "areaName deliveryFee")
                .populate("reviewedBy", "fullName email")
                .sort({ createdAt: -1 });

            return res.json({
                success: true,
                requests
            });

        } catch (error) {

            console.error("Admin location requests error:", error);

            return res.status(500).json({
                message: "Unable to load delivery location change requests."
            });

        }

    }
);


// ==========================================
// ADMIN: VIEW ONE LOCATION CHANGE REQUEST
// ==========================================

router.get(
    "/admin/:id",
    ...manageContributionLocationRequestsAccess,
    async (req, res) => {

        try {

            if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
                return res.status(400).json({
                    message: "Invalid location change request."
                });
            }

            const request = await ContributionLocationRequest.findById(
                req.params.id
            )
                .populate("customer", "fullName email phone")
                .populate("contributionOrder")
                .populate("requestedDeliveryLocation", "areaName deliveryFee")
                .populate("reviewedBy", "fullName email");

            if (!request) {
                return res.status(404).json({
                    message: "Location change request not found."
                });
            }

            return res.json({
                success: true,
                request
            });

        } catch (error) {

            console.error("Admin view location request error:", error);

            return res.status(500).json({
                message: "Unable to retrieve location change request."
            });

        }

    }
);


// ==========================================
// ADMIN: APPROVE LOCATION CHANGE REQUEST
// ==========================================

router.post(
    "/admin/:id/approve",
   ...manageContributionLocationRequestsAccess,
    async (req, res) => {

        const session = await mongoose.startSession();

        try {

            if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
                return res.status(400).json({
                    message: "Invalid location change request."
                });
            }

            const adminNote = String(req.body.adminNote || "").trim();

            if (adminNote.length > 500) {
                return res.status(400).json({
                    message: "Admin note cannot exceed 500 characters."
                });
            }

            let approvedRequest = null;
            let adjustment = null;

            await session.withTransaction(async () => {

                // Find the pending request.
                const locationRequest =
                    await ContributionLocationRequest.findOne({
                        _id: req.params.id,
                        status: "pending"
                    }).session(session);

                if (!locationRequest) {
                    throw new Error(
                        "This request does not exist or has already been reviewed."
                    );
                }

                // Find the contribution order.
                const order = await ContributionOrder.findById(
                    locationRequest.contributionOrder
                ).session(session);

                if (!order) {
                    throw new Error(
                        "The contribution subscription could not be found."
                    );
                }

                if (order.status !== "active") {
                    throw new Error(
                        "Only active contribution subscriptions can have their delivery location changed."
                    );
                }

                // Confirm requested location is still active.
                const newLocation = await DeliveryLocation.findOne({
                    _id: locationRequest.requestedDeliveryLocation,
                    isActive: true
                }).session(session);

                if (!newLocation) {
                    throw new Error(
                        "The requested delivery location is no longer available."
                    );
                }

                // Calculate new delivery fee.
                const slots = Number(order.slots);

                const oldDeliveryFee = roundMoney(
                    order.delivery.totalDeliveryFee || 0
                );

                const newDeliveryFee = roundMoney(
                    Number(newLocation.deliveryFee) * slots
                );

                if (
                    !Number.isFinite(newDeliveryFee) ||
                    newDeliveryFee < 0
                ) {
                    throw new Error(
                        "The new delivery location has an invalid delivery fee."
                    );
                }

                // Calculate actual delivery money already paid.
                const deliveryAmountPaid = roundMoney(
                    order.delivery.deliveryAmountPaid || 0
                );

                // Remaining delivery balance.
                const newOutstandingBalance = roundMoney(
                    Math.max(0, newDeliveryFee - deliveryAmountPaid)
                );

                // Refund only money genuinely paid above the new fee.
                const refundAmount = roundMoney(
                    Math.max(0, deliveryAmountPaid - newDeliveryFee)
                );

                // Additional total delivery cost caused by the move.
                const oldOutstandingBalance = roundMoney(
                Math.max(0, oldDeliveryFee - deliveryAmountPaid)
            );

            const additionalDeliveryAmount = roundMoney(
                Math.max(0, newOutstandingBalance - oldOutstandingBalance)
            );

                // ==================================
                // UPDATE CONTRIBUTION DELIVERY INFO
                // ==================================

                order.delivery.deliveryLocation = newLocation._id;

                order.delivery.areaName = newLocation.areaName;

                order.delivery.recipientName =
                    locationRequest.requestedRecipientName;

                order.delivery.recipientPhone =
                    locationRequest.requestedRecipientPhone;

                order.delivery.deliveryAddress =
                    locationRequest.requestedDeliveryAddress;

                order.delivery.landmark =
                    locationRequest.requestedLandmark || "";

                order.delivery.deliveryFeePerSlot = roundMoney(
                    newLocation.deliveryFee
                );

                order.delivery.totalDeliveryFee = newDeliveryFee;

                order.delivery.deliveryOutstandingBalance =
                    newOutstandingBalance;

                await order.save({ session });


                // ==================================
                // UPDATE LOCATION REQUEST
                // ==================================

                locationRequest.oldDeliveryFee = oldDeliveryFee;

                locationRequest.newDeliveryFee = newDeliveryFee;

                locationRequest.refundAmount = refundAmount;

                locationRequest.additionalDeliveryAmount =
                    additionalDeliveryAmount;

                locationRequest.refundStatus =
                    refundAmount > 0 ? "pending" : "not_applicable";

                locationRequest.additionalPaymentStatus =
                    additionalDeliveryAmount > 0
                        ? "pending"
                        : "not_applicable";

                locationRequest.status = "approved";

                locationRequest.reviewedBy = req.user._id;

                locationRequest.reviewedAt = new Date();

                locationRequest.adminNote = adminNote;

                await locationRequest.save({ session });

                approvedRequest = locationRequest;

                adjustment = {
                    oldDeliveryFee,
                    newDeliveryFee,
                    deliveryAmountPaid,
                    additionalDeliveryAmount,
                    refundAmount,
                    newOutstandingBalance
                };

            });

            return res.json({

                success: true,

                message: "Delivery location change approved. The customer's delivery information and balance have been updated.",

                request: approvedRequest,

                adjustment

            });

        } catch (error) {

            console.error("Approve location change error:", error);

            return res.status(400).json({
                message: error.message ||
                    "Unable to approve location change request."
            });

        } finally {

            await session.endSession();

        }

    }
);


// ==========================================
// ADMIN: REJECT LOCATION CHANGE REQUEST
// ==========================================

router.post(
    "/admin/:id/reject",
    ...manageContributionLocationRequestsAccess,
    async (req, res) => {

        try {

            if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
                return res.status(400).json({
                    message: "Invalid location change request."
                });
            }

            const adminNote = String(req.body.adminNote || "").trim();

            if (adminNote.length > 500) {
                return res.status(400).json({
                    message: "Admin note cannot exceed 500 characters."
                });
            }

            const rejectedRequest =
                await ContributionLocationRequest.findOneAndUpdate(
                    {
                        _id: req.params.id,
                        status: "pending"
                    },
                    {
                        $set: {
                            status: "rejected",
                            reviewedBy: req.user._id,
                            reviewedAt: new Date(),
                            adminNote
                        }
                    },
                    {
                        new: true,
                        runValidators: true
                    }
                );

            if (!rejectedRequest) {
                return res.status(404).json({
                    message: "Request not found or it has already been reviewed."
                });
            }

            return res.json({

                success: true,

                message: "Delivery location change request rejected.",

                request: rejectedRequest

            });

        } catch (error) {

            console.error("Reject location change error:", error);

            return res.status(500).json({
                message: "Unable to reject location change request."
            });

        }

    }
);

module.exports = router;
