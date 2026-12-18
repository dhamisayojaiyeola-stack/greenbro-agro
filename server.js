
const express = require("express");
const mongoose = require("mongoose");
const cors = require("cors");
const cookieParser = require("cookie-parser");
require("dotenv").config();

const authRoutes = require("./routes/auth");
const productRoutes = require("./routes/products");
const deliveryRoutes = require("./routes/delivery");
const orderRoutes = require("./routes/orders");
const walletRoutes = require("./routes/wallet");
const adminManagementRoutes = require("./routes/adminManagement");
const adminCustomerRoutes = require("./routes/adminCustomers");
const adminAccessRoutes = require("./routes/adminAccess");
const adminDashboardRoutes = require("./routes/adminDashboard");
const contributionPackageRoutes = require("./routes/contributionPackages");
const contributionOrderRoutes = require("./routes/contributionOrders");
const deliveryLocationRoutes = require("./routes/deliveryLocations");
const contributionLocationRequestRoutes = require("./routes/contributionLocationRequests");

const app = express();
const PORT = process.env.PORT || 5000;

// MIDDLEWARE
app.use(cors());
app.use(express.json());
app.use(cookieParser());

// SERVE WEBSITE FILES
app.use(express.static(__dirname));

// HOMEPAGE TEST
app.get("/api", (req, res) => {
    res.send("GREENBRO AGRO API is running successfully!");
});

// CUSTOMER REGISTRATION AND LOGIN
app.use("/api/auth", authRoutes);
app.use("/api/products", productRoutes);
app.use("/api/delivery", deliveryRoutes);
app.use("/api/orders", orderRoutes);
app.use("/api/wallet", walletRoutes);
app.use("/api/admin-management", adminManagementRoutes);
app.use("/api/admin-customers", adminCustomerRoutes);
app.use("/api/admin-access", adminAccessRoutes);
app.use("/api/admin-dashboard", adminDashboardRoutes);
app.use("/api/contribution-packages", contributionPackageRoutes);
app.use("/api/contribution-orders", contributionOrderRoutes);
app.use("/api/delivery-locations", deliveryLocationRoutes);
app.use("/api/contribution-location-requests", contributionLocationRequestRoutes);

// CONNECT TO MONGODB
mongoose.connect(process.env.MONGO_URI)
    .then(() => {
        console.log("GREENBRO AGRO connected to MongoDB successfully!");

        app.listen(PORT, "0.0.0.0", () => {
            console.log(`GREENBRO AGRO server running on port ${PORT}`);
        });
    })
    .catch((error) => {
        console.error("MongoDB connection failed:", error.message);
        process.exit(1);
    });