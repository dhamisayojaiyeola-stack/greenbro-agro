
const express = require("express");

const router = express.Router();

const DeliveryLocation = require("../models/DeliveryLocation");
const adminAuth = require("../middleware/adminAuth");
const permissionAuth = require("../middleware/permissionAuth");

// Required permission for delivery location management.
// Super Admin automatically has full access.
const manageDeliveryLocationsAccess = [
    adminAuth,
    permissionAuth("manageDeliveryLocations")
];


// ==========================================
// CUSTOMER: GET ALL ACTIVE LOCATIONS
// ==========================================

router.get("/", async (req, res) => {
    try {
        const locations = await DeliveryLocation.find({
            isActive: true
        }).sort({ areaName: 1 });

        res.json(locations);

    } catch (error) {
        console.error("Load delivery locations error:", error);

        res.status(500).json({
            message: "Unable to load delivery locations."
        });
    }
});


// ==========================================
// ADMIN: GET ALL DELIVERY LOCATIONS
// Requires manageDeliveryLocations
// ==========================================

router.get(
    "/admin/all",
    ...manageDeliveryLocationsAccess,
    async (req, res) => {
        try {
            const locations = await DeliveryLocation.find()
                .sort({ areaName: 1 });

            res.json(locations);

        } catch (error) {
            console.error("Admin delivery locations error:", error);

            res.status(500).json({
                message: "Unable to load delivery locations."
            });
        }
    }
);


// ==========================================
// ADMIN: ADD NEW DELIVERY LOCATION
// Requires manageDeliveryLocations
// ==========================================

router.post(
    "/",
    ...manageDeliveryLocationsAccess,
    async (req, res) => {
        try {
            const areaName = req.body.areaName?.trim();
            const deliveryFee = Number(req.body.deliveryFee);

            if (
                !areaName ||
                req.body.deliveryFee === "" ||
                req.body.deliveryFee === undefined ||
                !Number.isFinite(deliveryFee) ||
                deliveryFee < 0
            ) {
                return res.status(400).json({
                    message: "Enter a valid area name and delivery fee."
                });
            }

            const escapedAreaName = areaName.replace(
                /[.*+?^${}()|[\]\\]/g,
                "\\$&"
            );

            const existingLocation = await DeliveryLocation.findOne({
                areaName: {
                    $regex: `^${escapedAreaName}$`,
                    $options: "i"
                }
            });

            if (existingLocation) {
                return res.status(400).json({
                    message: "This delivery area already exists."
                });
            }

            const location = await DeliveryLocation.create({
                areaName,
                deliveryFee,
                createdBy: req.user._id
            });

            res.status(201).json({
                message: "Delivery area added successfully.",
                location
            });

        } catch (error) {
            console.error("Add delivery location error:", error);

            res.status(500).json({
                message: "Unable to add delivery location."
            });
        }
    }
);


// ==========================================
// ADMIN: EDIT DELIVERY LOCATION
// Requires manageDeliveryLocations
// ==========================================

router.put(
    "/:id",
    ...manageDeliveryLocationsAccess,
    async (req, res) => {
        try {
            const areaName = req.body.areaName?.trim();
            const deliveryFee = Number(req.body.deliveryFee);

            if (
                !areaName ||
                req.body.deliveryFee === "" ||
                req.body.deliveryFee === undefined ||
                !Number.isFinite(deliveryFee) ||
                deliveryFee < 0
            ) {
                return res.status(400).json({
                    message: "Enter a valid area name and delivery fee."
                });
            }

            const escapedAreaName = areaName.replace(
                /[.*+?^${}()|[\]\\]/g,
                "\\$&"
            );

            const existingLocation = await DeliveryLocation.findOne({
                areaName: {
                    $regex: `^${escapedAreaName}$`,
                    $options: "i"
                },
                _id: { $ne: req.params.id }
            });

            if (existingLocation) {
                return res.status(400).json({
                    message: "Another delivery area already uses this name."
                });
            }

            const location = await DeliveryLocation.findByIdAndUpdate(
                req.params.id,
                {
                    areaName,
                    deliveryFee
                },
                {
                    new: true,
                    runValidators: true
                }
            );

            if (!location) {
                return res.status(404).json({
                    message: "Delivery location not found."
                });
            }

            res.json({
                message: "Delivery location updated successfully.",
                location
            });

        } catch (error) {
            console.error("Edit delivery location error:", error);

            res.status(500).json({
                message: "Unable to update delivery location."
            });
        }
    }
);


// ==========================================
// ADMIN: ACTIVATE / DEACTIVATE LOCATION
// Requires manageDeliveryLocations
// ==========================================

router.patch(
    "/:id/status",
    ...manageDeliveryLocationsAccess,
    async (req, res) => {
        try {
            const { isActive } = req.body;

            if (typeof isActive !== "boolean") {
                return res.status(400).json({
                    message: "A valid location status is required."
                });
            }

            const location = await DeliveryLocation.findByIdAndUpdate(
                req.params.id,
                { isActive },
                {
                    new: true,
                    runValidators: true
                }
            );

            if (!location) {
                return res.status(404).json({
                    message: "Delivery location not found."
                });
            }

            res.json({
                message: "Delivery location status updated.",
                location
            });

        } catch (error) {
            console.error("Update delivery location status error:", error);

            res.status(500).json({
                message: "Unable to update delivery location status."
            });
        }
    }
);


module.exports = router;
