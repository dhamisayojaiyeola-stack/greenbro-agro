
const express = require("express");
const bcrypt = require("bcryptjs");
const mongoose = require("mongoose");
const User = require("../models/User");
const superAdminAuth = require("../middleware/superAdminAuth");

const router = express.Router();

// Only the Super Admin can access these routes.
router.use(superAdminAuth);


// ==========================================
// ALLOWED ADMIN PERMISSIONS
// ==========================================

const ALLOWED_PERMISSIONS = [
    "manageProducts",
    "manageOrders",
    "manageContributionPackages",
    "manageContributionOrders",
    "manageContributionLocationRequests",
    "manageCustomers",
    "manageDeliveryLocations"
];


// ==========================================
// VALIDATE SELECTED PERMISSIONS
// ==========================================

function validatePermissions(permissions) {

    if (!Array.isArray(permissions)) {
        return {
            valid: false,
            message: "Please select at least one admin permission."
        };
    }

    const uniquePermissions = [...new Set(permissions)];

    const invalidPermissions = uniquePermissions.filter(
        permission => !ALLOWED_PERMISSIONS.includes(permission)
    );

    if (invalidPermissions.length > 0) {
        return {
            valid: false,
            message: "One or more selected permissions are invalid."
        };
    }

    if (uniquePermissions.length === 0) {
        return {
            valid: false,
            message: "Please select at least one admin permission."
        };
    }

    return {
        valid: true,
        permissions: uniquePermissions
    };
}


// ==========================================
// GET ALL ADMINS
// ==========================================

router.get("/", async (req, res) => {

    try {

        const admins = await User.find({ role: "admin" })
            .select("fullName email phone isActive permissions createdAt")
            .sort({ createdAt: -1 });

        res.status(200).json({

            admins: admins.map(admin => ({

                id: admin._id,
                fullName: admin.fullName,
                email: admin.email,
                phone: admin.phone || "",
                isActive: admin.isActive !== false,
                permissions: admin.permissions || [],
                createdAt: admin.createdAt

            }))

        });

    } catch (error) {

        console.error("Fetch admins error:", error.message);

        res.status(500).json({
            message: "Unable to load administrators."
        });

    }

});


// ==========================================
// ADD NEW ADMIN
// ==========================================

router.post("/", async (req, res) => {

    try {

        const {
            fullName,
            email,
            phone,
            password,
            permissions
        } = req.body;

        if (!fullName || !email || !password) {

            return res.status(400).json({
                message: "Full name, email and password are required."
            });

        }

        if (password.length < 8) {

            return res.status(400).json({
                message: "Password must be at least 8 characters."
            });

        }

        // Validate selected permissions
        const permissionCheck = validatePermissions(permissions);

        if (!permissionCheck.valid) {

            return res.status(400).json({
                message: permissionCheck.message
            });

        }

        const cleanEmail = email.trim().toLowerCase();
        const cleanPhone = phone ? phone.trim() : "";

        const duplicateConditions = [
            { email: cleanEmail }
        ];

        if (cleanPhone) {
            duplicateConditions.push({ phone: cleanPhone });
        }

        const existingUser = await User.findOne({
            $or: duplicateConditions
        });

        if (existingUser) {

            return res.status(409).json({
                message: "An account with this email or phone number already exists."
            });

        }

        const hashedPassword = await bcrypt.hash(password, 12);

        const newAdmin = await User.create({

            fullName: fullName.trim(),
            email: cleanEmail,
            phone: cleanPhone || undefined,
            password: hashedPassword,
            authProvider: "local",
            role: "admin",
            isActive: true,

            // Save selected permissions
            permissions: permissionCheck.permissions

        });

        res.status(201).json({

            message: "Administrator added successfully.",

            admin: {
                id: newAdmin._id,
                fullName: newAdmin.fullName,
                email: newAdmin.email,
                phone: newAdmin.phone || "",
                isActive: newAdmin.isActive,
                permissions: newAdmin.permissions
            }

        });

    } catch (error) {

        console.error("Add admin error:", error.message);

        res.status(500).json({
            message: "Unable to add administrator."
        });

    }

});


// ==========================================
// EDIT ADMIN DETAILS AND PERMISSIONS
// ==========================================

router.put("/:id", async (req, res) => {

    try {

        const { id } = req.params;

        const {
            fullName,
            email,
            phone,
            permissions
        } = req.body;

        if (!mongoose.Types.ObjectId.isValid(id)) {

            return res.status(400).json({
                message: "Invalid administrator ID."
            });

        }

        if (!fullName || !email) {

            return res.status(400).json({
                message: "Full name and email are required."
            });

        }

        // Validate selected permissions
        const permissionCheck = validatePermissions(permissions);

        if (!permissionCheck.valid) {

            return res.status(400).json({
                message: permissionCheck.message
            });

        }

        const admin = await User.findOne({
            _id: id,
            role: "admin"
        });

        if (!admin) {

            return res.status(404).json({
                message: "Administrator not found."
            });

        }

        const cleanEmail = email.trim().toLowerCase();
        const cleanPhone = phone ? phone.trim() : "";

        const duplicateConditions = [
            {
                email: cleanEmail,
                _id: { $ne: id }
            }
        ];

        if (cleanPhone) {

            duplicateConditions.push({
                phone: cleanPhone,
                _id: { $ne: id }
            });

        }

        const duplicate = await User.findOne({
            $or: duplicateConditions
        });

        if (duplicate) {

            return res.status(409).json({
                message: "This email or phone number is already in use."
            });

        }

        admin.fullName = fullName.trim();
        admin.email = cleanEmail;
        admin.phone = cleanPhone || undefined;

        // Update selected permissions
        admin.permissions = permissionCheck.permissions;

        await admin.save();

        res.status(200).json({

            message: "Administrator details and permissions updated successfully.",

            admin: {
                id: admin._id,
                fullName: admin.fullName,
                email: admin.email,
                phone: admin.phone || "",
                isActive: admin.isActive !== false,
                permissions: admin.permissions
            }

        });

    } catch (error) {

        console.error("Edit admin error:", error.message);

        res.status(500).json({
            message: "Unable to update administrator."
        });

    }

});


// ==========================================
// ACTIVATE OR DEACTIVATE ADMIN
// ==========================================

router.patch("/:id/status", async (req, res) => {

    try {

        const { id } = req.params;
        const { isActive } = req.body;

        if (!mongoose.Types.ObjectId.isValid(id)) {

            return res.status(400).json({
                message: "Invalid administrator ID."
            });

        }

        if (typeof isActive !== "boolean") {

            return res.status(400).json({
                message: "Please provide a valid account status."
            });

        }

        const admin = await User.findOneAndUpdate(

            {
                _id: id,
                role: "admin"
            },

            {
                $set: { isActive }
            },

            {
                new: true,
                runValidators: true
            }

        ).select("fullName email isActive");

        if (!admin) {

            return res.status(404).json({
                message: "Administrator not found."
            });

        }

        res.status(200).json({

            message: isActive
                ? "Administrator activated successfully."
                : "Administrator deactivated successfully.",

            admin

        });

    } catch (error) {

        console.error("Admin status error:", error.message);

        res.status(500).json({
            message: "Unable to update administrator status."
        });

    }

});


// ==========================================
// PERMANENTLY DELETE ADMIN
// ==========================================

router.delete("/:id", async (req, res) => {

    try {

        const { id } = req.params;

        if (!mongoose.Types.ObjectId.isValid(id)) {

            return res.status(400).json({
                message: "Invalid administrator ID."
            });

        }

        const admin = await User.findOneAndDelete({

            _id: id,
            role: "admin"

        });

        if (!admin) {

            return res.status(404).json({
                message: "Administrator not found."
            });

        }

        res.status(200).json({
            message: "Administrator deleted successfully."
        });

    } catch (error) {

        console.error("Delete admin error:", error.message);

        res.status(500).json({
            message: "Unable to delete administrator."
        });

    }

});


module.exports = router;
