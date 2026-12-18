
const express = require("express");
const mongoose = require("mongoose");

const upload = require("../middleware/upload");
const cloudinary = require("../config/cloudinary");

const adminAuth = require("../middleware/adminAuth");
const permissionAuth = require("../middleware/permissionAuth");

const ContributionPackage = require("../models/ContributionPackage");

const router = express.Router();


// ==========================================
// ADMIN PERMISSIONS
// ==========================================

const manageContributionPackagesAccess = [
    adminAuth,
    permissionAuth("manageContributionPackages")
];


// ==========================================
// ALLOWED PACKAGE STATUSES
// ==========================================

const allowedStatuses = [
    "draft",
    "active",
    "closed",
    "inactive"
];


// ==========================================
// UPLOAD CONTRIBUTION PACKAGE BANNER
// ==========================================

router.post(
    "/upload-image",
    ...manageContributionPackagesAccess,
    (req, res, next) => {
        upload.single("packageImage")(req, res, (error) => {
            if (error) {
                return res.status(400).json({
                    message: error.message
                });
            }

            next();
        });
    },
    async (req, res) => {
        let uploadedImage;

        try {
            if (!req.file) {
                return res.status(400).json({
                    message: "Please select a package banner."
                });
            }

            uploadedImage = await new Promise((resolve, reject) => {
                const stream = cloudinary.uploader.upload_stream(
                    {
                        folder: "greenbro-agro/contribution-packages",
                        resource_type: "image"
                    },
                    (error, result) => {
                        if (error) return reject(error);
                        resolve(result);
                    }
                );

                stream.end(req.file.buffer);
            });

            return res.status(200).json({
                message: "Package banner uploaded successfully.",
                imageUrl: uploadedImage.secure_url,
                imagePublicId: uploadedImage.public_id
            });

        } catch (error) {
            console.error(
                "Package banner upload error:",
                error.message
            );

            return res.status(500).json({
                message: "Unable to upload package banner. Please try again."
            });
        }
    }
);


// ==========================================
// VALIDATE AND PREPARE FOOD ITEMS
// ==========================================

function prepareFoodItems(items) {

    if (!Array.isArray(items) || items.length === 0) {
        throw new Error("Please add at least one food item.");
    }

    const preparedItems = [];

    for (const item of items) {

        const itemName = String(item.itemName || "").trim();
        const unit = String(item.unit || "").trim();
        const quantity = Number(item.quantity);

        if (!itemName) {
            throw new Error("Every food item must have a name.");
        }

        if (!unit) {
            throw new Error(
                `Please enter the size or unit for ${itemName}.`
            );
        }

        if (!Number.isFinite(quantity) || quantity <= 0) {
            throw new Error(
                `Please enter a valid quantity for ${itemName}.`
            );
        }

        preparedItems.push({
            itemName,
            unit,
            quantity
        });
    }

    return preparedItems;
}


// ==========================================
// CALCULATE PACKAGE PRICES
// ==========================================

function calculatePackagePrices(
    items,
    foodItemsTotal,
    adminCost
) {

    const preparedItems = prepareFoodItems(items);

    const cleanFoodItemsTotal = Number(foodItemsTotal);
    const cleanAdminCost = Number(adminCost);

    if (
        !Number.isFinite(cleanFoodItemsTotal) ||
        cleanFoodItemsTotal < 0
    ) {
        throw new Error("Please enter a valid food items total.");
    }

    if (
        !Number.isFinite(cleanAdminCost) ||
        cleanAdminCost < 0
    ) {
        throw new Error("Please enter a valid admin charge.");
    }

    const totalPrice =
        cleanFoodItemsTotal + cleanAdminCost;

    if (totalPrice <= 0) {
        throw new Error("The package grand total must be greater than zero.");
    }

    return {
        items: preparedItems,
        foodItemsTotal: cleanFoodItemsTotal,
        adminCost: cleanAdminCost,
        totalPrice
    };
}


// ==========================================
// VALIDATE PACKAGE DATES
// Dates are informational, not availability controls.
// ==========================================

function validatePackageDates(startDate, closingDate) {

    let start = null;
    let closing = null;

    if (startDate) {
        start = new Date(startDate);

        if (Number.isNaN(start.getTime())) {
            throw new Error("Please enter a valid package start date.");
        }
    }

    if (closingDate) {
        closing = new Date(closingDate);

        if (Number.isNaN(closing.getTime())) {
            throw new Error("Please enter a valid package closing date.");
        }
    }

    if (start && closing && closing < start) {
        throw new Error(
            "Closing date cannot be earlier than the start date."
        );
    }

    return {
        startDate: start,
        closingDate: closing
    };
}


// ==========================================
// CUSTOMER: GET ACTIVE AND CLOSED PACKAGES
// ==========================================

router.get("/", async (req, res) => {

    try {

        const packages = await ContributionPackage.find({
            status: { $in: ["active", "closed"] }
        })
            // Retained for older packages such as Easter package.
            .populate("items.product", "name brand category")
            .sort({ createdAt: -1 });

        return res.json(packages);

    } catch (error) {

        console.error("Get contribution packages error:", error);

        return res.status(500).json({
            message: "Unable to load contribution packages."
        });

    }

});


// ==========================================
// ADMIN: GET ALL PACKAGES
// ==========================================

router.get(
    "/admin/all",
    ...manageContributionPackagesAccess,
    async (req, res) => {

        try {

            const packages = await ContributionPackage.find()
                // Retained for older product-based packages.
                .populate("items.product", "name brand category")
                .sort({ createdAt: -1 });

            return res.json(packages);

        } catch (error) {

            console.error("Admin get packages error:", error);

            return res.status(500).json({
                message: "Unable to load contribution packages."
            });

        }

    }
);


// ==========================================
// ADMIN: CREATE PACKAGE
// ==========================================

router.post(
    "/",
    ...manageContributionPackagesAccess,
    async (req, res) => {

        try {

            const {
                name,
                description,
                imageUrl,
                imagePublicId,
                items,
                foodItemsTotal,
                adminCost,
                contributionDuration,
                startDate,
                closingDate,
                status
            } = req.body;

            if (!name || !String(name).trim()) {
                return res.status(400).json({
                    message: "Package name is required."
                });
            }

            const duration = Number(contributionDuration);

            if (!Number.isInteger(duration) || duration < 1) {
                return res.status(400).json({
                    message: "Contribution duration must be a whole number of months."
                });
            }

            const dates = validatePackageDates(
                startDate,
                closingDate
            );

            const calculatedPrices = calculatePackagePrices(
                items,
                foodItemsTotal,
                adminCost
            );

            const monthlyContribution = Math.ceil(
                calculatedPrices.totalPrice / duration
            );

            const newPackage = await ContributionPackage.create({

                name: String(name).trim(),

                description: description || "",

                imageUrl: imageUrl || "",

                imagePublicId: imagePublicId || "",

                ...calculatedPrices,

                contributionDuration: duration,

                monthlyContribution,

                startDate: dates.startDate,

                closingDate: dates.closingDate,

                status: allowedStatuses.includes(status)
                    ? status
                    : "draft",

                createdBy: req.user._id

            });

            return res.status(201).json({
                message: "Contribution package created successfully.",
                package: newPackage
            });

        } catch (error) {

            console.error(
                "Create contribution package error:",
                error
            );

            return res.status(400).json({
                message: error.message ||
                    "Unable to create contribution package."
            });

        }

    }
);


// ==========================================
// ADMIN: UPDATE PACKAGE
// ==========================================

router.put(
    "/:id",
    ...manageContributionPackagesAccess,
    async (req, res) => {

        try {

            const { id } = req.params;

            if (!mongoose.Types.ObjectId.isValid(id)) {
                return res.status(400).json({
                    message: "Invalid package ID."
                });
            }

            const existingPackage =
                await ContributionPackage.findById(id);

            if (!existingPackage) {
                return res.status(404).json({
                    message: "Contribution package not found."
                });
            }

            const {
                name,
                description,
                imageUrl,
                imagePublicId,
                items,
                foodItemsTotal,
                adminCost,
                contributionDuration,
                startDate,
                closingDate,
                status
            } = req.body;

            if (!name || !String(name).trim()) {
                return res.status(400).json({
                    message: "Package name is required."
                });
            }

            const duration = Number(contributionDuration);

            if (!Number.isInteger(duration) || duration < 1) {
                return res.status(400).json({
                    message: "Contribution duration must be a whole number of months."
                });
            }

            const dates = validatePackageDates(
                startDate,
                closingDate
            );

            const calculatedPrices = calculatePackagePrices(
                items,
                foodItemsTotal,
                adminCost
            );

            existingPackage.name = String(name).trim();

            existingPackage.description = description || "";

            if (imageUrl) {
                existingPackage.imageUrl = imageUrl;
                existingPackage.imagePublicId = imagePublicId || "";
            }

            existingPackage.items = calculatedPrices.items;

            existingPackage.foodItemsTotal =
                calculatedPrices.foodItemsTotal;

            existingPackage.adminCost =
                calculatedPrices.adminCost;

            existingPackage.totalPrice =
                calculatedPrices.totalPrice;

            existingPackage.contributionDuration = duration;

            existingPackage.monthlyContribution = Math.ceil(
                calculatedPrices.totalPrice / duration
            );

            existingPackage.startDate = dates.startDate;

            existingPackage.closingDate = dates.closingDate;

            if (allowedStatuses.includes(status)) {
                existingPackage.status = status;
            }

            await existingPackage.save();

            return res.json({
                message: "Contribution package updated successfully.",
                package: existingPackage
            });

        } catch (error) {

            console.error(
                "Update contribution package error:",
                error
            );

            return res.status(400).json({
                message: error.message ||
                    "Unable to update contribution package."
            });

        }

    }
);


// ==========================================
// ADMIN: CHANGE PACKAGE STATUS
// ==========================================

router.patch(
    "/:id/status",
    ...manageContributionPackagesAccess,
    async (req, res) => {

        try {

            const { id } = req.params;
            const { status } = req.body;

            if (!mongoose.Types.ObjectId.isValid(id)) {
                return res.status(400).json({
                    message: "Invalid package ID."
                });
            }

            if (!allowedStatuses.includes(status)) {
                return res.status(400).json({
                    message: "Invalid package status."
                });
            }

            const updatedPackage =
                await ContributionPackage.findByIdAndUpdate(
                    id,
                    { status },
                    {
                        new: true,
                        runValidators: true
                    }
                );

            if (!updatedPackage) {
                return res.status(404).json({
                    message: "Contribution package not found."
                });
            }

            return res.json({
                message: "Package status updated successfully.",
                package: updatedPackage
            });

        } catch (error) {

            console.error(
                "Update package status error:",
                error
            );

            return res.status(500).json({
                message: "Unable to update package status."
            });

        }

    }
);


module.exports = router;
