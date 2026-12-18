const express = require("express");
const adminAuth = require("../middleware/adminAuth");

const router = express.Router();

const ALL_ADMIN_PERMISSIONS = [
    "manageProducts",
    "manageOrders",
    "manageContributionPackages",
    "manageContributionOrders",
    "manageCustomers",
    "manageDeliveryLocations"
];

// GET CURRENT ADMIN ACCESS
router.get("/me", adminAuth, async (req, res) => {
    try {
        const isSuperAdmin = req.user.role === "superadmin";

        res.status(200).json({
            success: true,
            admin: {
                id: req.user._id,
                fullName: req.user.fullName,
                role: req.user.role,

                permissions: isSuperAdmin
                    ? ALL_ADMIN_PERMISSIONS
                    : req.user.permissions || []
            }
        });

    } catch (error) {
        console.error("Admin access error:", error);

        res.status(500).json({
            message: "Unable to retrieve admin permissions."
        });
    }
});

module.exports = router;