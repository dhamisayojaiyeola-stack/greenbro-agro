
const express = require("express");
const mongoose = require("mongoose");

const Product = require("../models/Product");
const adminAuth = require("../middleware/adminAuth");
const permissionAuth = require("../middleware/permissionAuth");

const router = express.Router();

// Required permission for product management.
// Super Admin automatically has full access.
const manageProductsAccess = [
    adminAuth,
    permissionAuth("manageProducts")
];


// ==========================================
// CUSTOMER: GET AVAILABLE PRODUCTS
// ==========================================

router.get("/", async (req, res) => {
    try {
        const products = await Product.find({
            isAvailable: true
        }).sort({ createdAt: -1 });

        res.status(200).json(products);

    } catch (error) {
        console.error("Fetch products error:", error);

        res.status(500).json({
            message: "Unable to load products."
        });
    }
});


// ==========================================
// ADMIN: GET ALL PRODUCTS
// ==========================================

router.get(
    "/admin/all",
    ...manageProductsAccess,
    async (req, res) => {
        try {
            const products = await Product.find()
                .sort({ createdAt: -1 });

            res.status(200).json(products);

        } catch (error) {
            console.error("Admin products error:", error);

            res.status(500).json({
                message: "Unable to load admin products."
            });
        }
    }
);


// ==========================================
// ADMIN: ADD A NEW PRODUCT
// ==========================================

router.post(
    "/",
    ...manageProductsAccess,
    async (req, res) => {
        try {
            const {
                name,
                brand,
                category,
                description,
                image,
                unit,
                variants,
                isAvailable
            } = req.body;

            if (!name || !category) {
                return res.status(400).json({
                    message: "Product name and category are required."
                });
            }

            const product = await Product.create({
                name,
                brand,
                category,
                description,
                image,
                unit,
                variants,
                isAvailable
            });

            res.status(201).json({
                message: "Product added successfully.",
                product
            });

        } catch (error) {
            console.error("Add product error:", error);

            res.status(400).json({
                message: "Unable to add product.",
                error: error.message
            });
        }
    }
);


// ==========================================
// ADMIN: UPDATE A PRODUCT
// ==========================================

router.put(
    "/:id",
    ...manageProductsAccess,
    async (req, res) => {
        try {
            if (!mongoose.isValidObjectId(req.params.id)) {
                return res.status(400).json({
                    message: "Invalid product ID."
                });
            }

            const product = await Product.findByIdAndUpdate(
                req.params.id,
                req.body,
                {
                    new: true,
                    runValidators: true
                }
            );

            if (!product) {
                return res.status(404).json({
                    message: "Product not found."
                });
            }

            res.status(200).json({
                message: "Product updated successfully.",
                product
            });

        } catch (error) {
            console.error("Update product error:", error);

            res.status(400).json({
                message: "Unable to update product.",
                error: error.message
            });
        }
    }
);


// ==========================================
// ADMIN: DELETE A PRODUCT
// ==========================================

router.delete(
    "/:id",
    ...manageProductsAccess,
    async (req, res) => {
        try {
            if (!mongoose.isValidObjectId(req.params.id)) {
                return res.status(400).json({
                    message: "Invalid product ID."
                });
            }

            const product = await Product.findByIdAndDelete(
                req.params.id
            );

            if (!product) {
                return res.status(404).json({
                    message: "Product not found."
                });
            }

            res.status(200).json({
                message: "Product deleted successfully."
            });

        } catch (error) {
            console.error("Delete product error:", error);

            res.status(500).json({
                message: "Unable to delete product."
            });
        }
    }
);


module.exports = router;
