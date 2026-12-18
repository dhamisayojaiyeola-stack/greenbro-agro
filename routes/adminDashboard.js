
const express = require("express");

const Order = require("../models/Order");
const ContributionOrder = require("../models/ContributionOrder");
const ContributionPayment = require("../models/ContributionPayment");
const adminAuth = require("../middleware/adminAuth");

const router = express.Router();


// ==========================================
// GET ADMIN DASHBOARD FINANCIAL SUMMARY
// ==========================================

router.get("/summary", adminAuth, async (req, res) => {

    try {

        const isSuperAdmin = req.user.role === "superadmin";

        const permissions = Array.isArray(req.user.permissions)
            ? req.user.permissions
            : [];

        const canViewShop = (
            isSuperAdmin ||
            permissions.includes("manageOrders")
        );

        const canViewContributions = (
            isSuperAdmin ||
            permissions.includes("manageContributionOrders")
        );


        const summary = {
            shop: null,
            contributions: null
        };


        // ==========================================
        // SHOP FINANCIAL SUMMARY
        // ==========================================

        if (canViewShop) {

            const [shopStats] = await Order.aggregate([

                {
                    $group: {

                        _id: null,

                        totalOrderValue: {
                            $sum: {
                                $ifNull: ["$totalAmount", 0]
                            }
                        },

                        totalOrders: {
                            $sum: 1
                        },

                        paidOrderValue: {
                            $sum: {
                                $cond: [
                                    {
                                        $eq: [
                                            {
                                                $toLower: {
                                                    $ifNull: [
                                                        "$paymentStatus",
                                                        "unpaid"
                                                    ]
                                                }
                                            },
                                            "paid"
                                        ]
                                    },
                                    {
                                        $ifNull: ["$totalAmount", 0]
                                    },
                                    0
                                ]
                            }
                        },

                        paidOrders: {
                            $sum: {
                                $cond: [
                                    {
                                        $eq: [
                                            {
                                                $toLower: {
                                                    $ifNull: [
                                                        "$paymentStatus",
                                                        "unpaid"
                                                    ]
                                                }
                                            },
                                            "paid"
                                        ]
                                    },
                                    1,
                                    0
                                ]
                            }
                        }

                    }
                }

            ]);


            const totalOrderValue = shopStats?.totalOrderValue || 0;
            const paidOrderValue = shopStats?.paidOrderValue || 0;

            summary.shop = {

                totalOrderValue,

                paidOrderValue,

                unpaidOrderValue: Math.max(
                    totalOrderValue - paidOrderValue,
                    0
                ),

                totalOrders: shopStats?.totalOrders || 0,

                paidOrders: shopStats?.paidOrders || 0

            };

        }


        // ==========================================
        // CONTRIBUTION FINANCIAL SUMMARY
        // ==========================================

        if (canViewContributions) {

            // Exclude cancelled subscriptions.
            const contributionOrders = await ContributionOrder.find({
                status: { $ne: "cancelled" }
            })
                .select("_id totalAmount status")
                .lean();


            const orderIds = contributionOrders.map(
                order => order._id
            );


            // Only verified successful payments count.
            let successfulPayments = [];

            if (orderIds.length > 0) {

                successfulPayments = await ContributionPayment.aggregate([

                    {
                        $match: {
                            contributionOrder: { $in: orderIds },
                            status: "successful"
                        }
                    },

                    {
                        $group: {

                            _id: "$contributionOrder",

                            amountPaid: {
                                $sum: "$amount"
                            }

                        }
                    }

                ]);

            }


            // Map successful payments to their contribution orders.
            const paymentsByOrder = new Map();

            successfulPayments.forEach(payment => {

                paymentsByOrder.set(
                    String(payment._id),
                    Number(payment.amountPaid) || 0
                );

            });


            let totalSubscribed = 0;
            let totalPaid = 0;
            let outstandingBalance = 0;

            let activeOrders = 0;
            let pendingOrders = 0;
            let completedOrders = 0;


            contributionOrders.forEach(order => {

                const orderTotal = Number(order.totalAmount) || 0;

                const paid = paymentsByOrder.get(
                    String(order._id)
                ) || 0;

                totalSubscribed += orderTotal;
                totalPaid += paid;

                outstandingBalance += Math.max(
                    orderTotal - paid,
                    0
                );

                if (order.status === "active") {
                    activeOrders++;
                }

                if (order.status === "pending") {
                    pendingOrders++;
                }

                if (order.status === "completed") {
                    completedOrders++;
                }

            });


            summary.contributions = {

                totalSubscribed,

                totalPaid,

                outstandingBalance,

                totalOrders: contributionOrders.length,

                activeOrders,

                pendingOrders,

                completedOrders

            };

        }


        res.status(200).json({

            success: true,

            summary

        });


    } catch (error) {

        console.error("Admin dashboard summary error:", error);

        res.status(500).json({

            message: "Unable to load dashboard financial summary."

        });

    }

});


module.exports = router;
