
const mongoose = require("mongoose");

const userSchema = new mongoose.Schema(
    {
        fullName: {
            type: String,
            required: true,
            trim: true
        },

        email: {
            type: String,
            required: true,
            unique: true,
            lowercase: true,
            trim: true
        },

        phone: {
            type: String,
            required: false,
            unique: true,
            sparse: true,
            trim: true
        },

        deliveryDetails: {
    recipientName: {
        type: String,
        trim: true,
        default: ""
    },
    deliveryPhone: {
        type: String,
        trim: true,
        default: ""
    },
    state: {
        type: String,
        trim: true,
        default: ""
    },
    lga: {
        type: String,
        trim: true,
        default: ""
    },
    address: {
        type: String,
        trim: true,
        default: ""
    },
    landmark: {
        type: String,
        trim: true,
        default: ""
    }
},
        password: {
            type: String,
            required: false
        },

        googleId: {
            type: String,
            unique: true,
            sparse: true
        },

        authProvider: {
            type: String,
            enum: ["local", "google"],
            default: "local"
        },

       role: {
    type: String,
    enum: ["customer", "admin", "superadmin"],
    default: "customer"
},

   isVerified: {
    type: Boolean,
    default: false
},

emailVerificationRequired: {
    type: Boolean,
    default: false
},

emailVerificationCode: {
    type: String,
    default: null
},

emailVerificationExpires: {
    type: Date,
    default: null
},

emailVerificationLastSentAt: {
    type: Date,
    default: null
},

// PASSWORD CHANGE VERIFICATION
passwordChangeCode: {
    type: String,
    default: null
},

passwordChangeCodeExpires: {
    type: Date,
    default: null
},

passwordChangePendingHash: {
    type: String,
    default: null
},

isActive: {
    type: Boolean,
    default: true
},

profilePicture: {
    type: String,
    default: ""
},

permissions: {
    type: [{
        type: String,
        enum: [
            "manageProducts",
            "manageOrders",
            "manageContributionPackages",
            "manageContributionOrders",
            "manageContributionLocationRequests",
            "manageCustomers",
            "manageDeliveryLocations"
        ]
    }],
    default: []
},

profilePicturePublicId: {
    type: String,
    default: ""
}
    },
    {
        timestamps: true
    }
);

module.exports = mongoose.model("User", userSchema);
