
const express = require("express");
const mongoose = require("mongoose");
const multer = require("multer");

const Product = require("../models/Product");
const adminAuth = require("../middleware/adminAuth");
const permissionAuth = require("../middleware/permissionAuth");
const cloudinary = require("../config/cloudinary");

const router = express.Router();


// ==========================================
// PRODUCT MANAGEMENT PERMISSIONS
// ==========================================

const manageProductsAccess = [
    adminAuth,
    permissionAuth("manageProducts")
];


// ==========================================
// MULTER CONFIGURATION
// ==========================================

const storage = multer.memoryStorage();

const upload = multer({
    storage,
    limits: {
        fileSize: 5 * 1024 * 1024
    },
    fileFilter: (req, file, cb) => {
        const allowedTypes = [
            "image/jpeg",
            "image/png",
            "image/webp"
        ];

        if (!allowedTypes.includes(file.mimetype)) {
            return cb(
                new Error("Only JPG, PNG and WEBP images are allowed.")
            );
        }

        cb(null, true);
    }
});


// Handle upload errors properly
function uploadProductImage(req, res, next) {
    upload.single("imageFile")(req, res, (error) => {
        if (error) {
            return res.status(400).json({
                message: error.message || "Image upload failed."
            });
        }

        next();
    });
}


// ==========================================
// UPLOAD IMAGE TO CLOUDINARY
// ==========================================

function uploadToCloudinary(fileBuffer) {
    return new Promise((resolve, reject) => {
        const stream = cloudinary.uploader.upload_stream(
            {
                folder: "greenbro/products",
                resource_type: "image"
            },
            (error, result) => {
                if (error) {
                    return reject(error);
                }

                resolve(result);
            }
        );

        stream.end(fileBuffer);
    });
}


// ==========================================
// HELPER: PROCESS PRODUCT FORM DATA
// ==========================================

function processProductData(body) {
    const data = { ...body };

    // Convert variants from JSON string when using FormData
    if (typeof data.variants === "string") {
        try {
            data.variants = JSON.parse(data.variants);
        } catch (error) {
            throw new Error("Invalid product variants data.");
        }
    }

    // Convert availability to Boolean
    if (typeof data.isAvailable === "string") {
        data.isAvailable = data.isAvailable === "true";
    }

    // Remove the uploaded file field if present in body
    delete data.imageFile;

    return data;
}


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
    uploadProductImage,
    async (req, res) => {
        try {
            const productData = processProductData(req.body);

            if (!productData.name || !productData.category) {
                return res.status(400).json({
                    message: "Product name and category are required."
                });
            }

            // Upload selected image to Cloudinary
            if (req.file) {
                const result = await uploadToCloudinary(req.file.buffer);
                productData.image = result.secure_url;
            }

            const product = await Product.create(productData);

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
    uploadProductImage,
    async (req, res) => {
        try {
            if (!mongoose.isValidObjectId(req.params.id)) {
                return res.status(400).json({
                    message: "Invalid product ID."
                });
            }

            const productData = processProductData(req.body);

            // Upload replacement image if a new one was selected
            if (req.file) {
                const result = await uploadToCloudinary(req.file.buffer);
                productData.image = result.secure_url;
            }

            const product = await Product.findByIdAndUpdate(
                req.params.id,
                productData,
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
