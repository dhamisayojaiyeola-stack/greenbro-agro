
const express = require("express");
const mongoose = require("mongoose");

const User = require("../models/User");
const adminAuth = require("../middleware/adminAuth");
const permissionAuth = require("../middleware/permissionAuth");

const router = express.Router();

// All routes require Customer Management permission.
// Super Admin automatically has unrestricted access.
router.use(
    adminAuth,
    permissionAuth("manageCustomers")
);


// ==========================================
// GET ALL CUSTOMER ACCOUNTS
// ==========================================

router.get("/", async (req, res) => {
    try {
        const customers = await User.find({
            role: "customer"
        })
            .select(
                "fullName email phone isActive isVerified profilePicture createdAt"
            )
            .sort({ createdAt: -1 });

        res.status(200).json({
            success: true,
            customers
        });

    } catch (error) {
        console.error("Fetch customers error:", error);

        res.status(500).json({
            message: "Unable to load customer accounts."
        });
    }
});


// ==========================================
// VIEW ONE CUSTOMER
// ==========================================

router.get("/:id", async (req, res) => {
    try {
        const { id } = req.params;

        if (!mongoose.Types.ObjectId.isValid(id)) {
            return res.status(400).json({
                message: "Invalid customer ID."
            });
        }

        const customer = await User.findOne({
            _id: id,
            role: "customer"
        }).select(
            "fullName email phone isActive isVerified profilePicture deliveryDetails createdAt"
        );

        if (!customer) {
            return res.status(404).json({
                message: "Customer not found."
            });
        }

        res.status(200).json({
            success: true,
            customer
        });

    } catch (error) {
        console.error("View customer error:", error);

        res.status(500).json({
            message: "Unable to retrieve customer details."
        });
    }
});


// ==========================================
// ACTIVATE OR DEACTIVATE CUSTOMER
// ==========================================

router.patch("/:id/status", async (req, res) => {
    try {
        const { id } = req.params;
        const { isActive } = req.body;

        if (!mongoose.Types.ObjectId.isValid(id)) {
            return res.status(400).json({
                message: "Invalid customer ID."
            });
        }

        if (typeof isActive !== "boolean") {
            return res.status(400).json({
                message: "Please provide a valid account status."
            });
        }

        const customer = await User.findOneAndUpdate(
            {
                _id: id,
                role: "customer"
            },
            {
                $set: { isActive }
            },
            {
                new: true,
                runValidators: true
            }
        ).select("fullName email isActive");

        if (!customer) {
            return res.status(404).json({
                message: "Customer not found."
            });
        }

        res.status(200).json({
            message: isActive
                ? "Customer account activated successfully."
                : "Customer account deactivated successfully.",
            customer
        });

    } catch (error) {
        console.error("Customer status error:", error);

        res.status(500).json({
            message: "Unable to update customer account."
        });
    }
});


module.exports = router;
