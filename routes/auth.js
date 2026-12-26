
const express = require("express");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const crypto = require("crypto");
const { OAuth2Client } = require("google-auth-library");
const User = require("../models/User");
const upload = require("../middleware/upload");
const cloudinary = require("../config/cloudinary");
const userAuth = require("../middleware/userAuth");
const sendEmail = require("../utils/emailService");

const googleClient = new OAuth2Client(
    process.env.GOOGLE_CLIENT_ID,
    process.env.GOOGLE_CLIENT_SECRET,
    process.env.GOOGLE_CALLBACK_URL
);
const router = express.Router();


// GOOGLE SIGN-IN
router.get("/google", (req, res) => {
    try {
        const state = crypto.randomBytes(32).toString("hex");

        res.cookie("oauth_state", state, {
            httpOnly: true,
            secure: process.env.NODE_ENV === "production",
            sameSite: "lax",
            maxAge: 10 * 60 * 1000
        });

        const url = googleClient.generateAuthUrl({
            access_type: "online",
            scope: ["openid", "email", "profile"],
            state,
            prompt: "select_account"
        });

        res.redirect(url);

    } catch (error) {
        console.error("Google sign-in error:", error.message);
        res.status(500).send("Unable to start Google sign-in.");
    }
});


// GOOGLE SIGN-IN CALLBACK
router.get("/google/callback", async (req, res) => {
    try {
        const { code, state } = req.query;
        const savedState = req.cookies.oauth_state;

        res.clearCookie("oauth_state");

        if (!code || !state || !savedState || state !== savedState) {
            return res.status(400).send("Google sign-in session is invalid. Please try again.");
        }

        const { tokens } = await googleClient.getToken(code);

        const ticket = await googleClient.verifyIdToken({
            idToken: tokens.id_token,
            audience: process.env.GOOGLE_CLIENT_ID
        });

        const googleUser = ticket.getPayload();

        if (!googleUser.email || !googleUser.email_verified) {
            return res.status(400).send("Your Google email must be verified.");
        }

        let user = await User.findOne({
            googleId: googleUser.sub
        });

        if (!user) {
            const existingUser = await User.findOne({
                email: googleUser.email.toLowerCase()
            });

            if (existingUser) {
                return res.status(409).send(
                    "An account already exists with this email. Please sign in using your existing email and password."
                );
            }

            user = await User.create({
                fullName: googleUser.name || "GREENBRO Customer",
                email: googleUser.email.toLowerCase(),
                googleId: googleUser.sub,
                authProvider: "google",
                isVerified: true
            });
        }

        if (user.isActive === false) {
    return res.status(403).send(
        "Your account has been deactivated. Please contact the Super Admin."
    );
}

       const token = jwt.sign(
    {
        id: user._id,
        role: user.role,
        fullName: user.fullName,
        email: user.email,
        phone: user.phone || ""
    },
            process.env.JWT_SECRET,
            {
                expiresIn: "7d"
            }
        );

        res.redirect("/google-auth-success.html#token=" + token);

    } catch (error) {
        console.error("Google callback error:", error.message);
        res.status(500).send("Google sign-in failed. Please try again.");
    }
});

// CUSTOMER REGISTRATION
router.post("/register", async (req, res) => {
    try {
        const { fullName, email, phone, password, confirmPassword } = req.body;

        if (!fullName || !email || !phone || !password || !confirmPassword) {
            return res.status(400).json({
                message: "Please fill in all required fields."
            });
        }

        if (password !== confirmPassword) {
            return res.status(400).json({
                message: "Passwords do not match."
            });
        }

        if (password.length < 8) {
            return res.status(400).json({
                message: "Password must be at least 8 characters."
            });
        }

        const cleanEmail = email.toLowerCase().trim();
        const cleanName = fullName.trim();
        const cleanPhone = phone.trim();

        const existingUser = await User.findOne({
            $or: [
                { email: cleanEmail },
                { phone: cleanPhone }
            ]
        });

        if (existingUser) {
            return res.status(409).json({
                message: "An account with this email or phone number already exists."
            });
        }

        const hashedPassword = await bcrypt.hash(password, 12);

        // GENERATE SIX-DIGIT VERIFICATION CODE
        const verificationCode = crypto
            .randomInt(100000, 1000000)
            .toString();

        const hashedVerificationCode = crypto
            .createHash("sha256")
            .update(verificationCode)
            .digest("hex");

        const newUser = await User.create({
            fullName: cleanName,
            email: cleanEmail,
            phone: cleanPhone,
            password: hashedPassword,
            isVerified: false,
            emailVerificationRequired: true,
            emailVerificationCode: hashedVerificationCode,
            emailVerificationExpires: new Date(Date.now() + 10 * 60 * 1000),
            emailVerificationLastSentAt: new Date()
        });

        // SEND VERIFICATION EMAIL
        const emailResult = await sendEmail({
            to: newUser.email,
            subject: "Verify Your GREENBRO AGRO Account",
            htmlContent: `
                <div style="font-family: Arial, sans-serif; padding: 20px; color: #333;">
                    <h2 style="color: #176B3A;">Welcome to GREENBRO AGRO!</h2>
                    <p>Hello ${newUser.fullName},</p>
                    <p>Thank you for creating an account with us.</p>
                    <p>Use the verification code below to verify your email address:</p>
                    <h1 style="color: #176B3A; letter-spacing: 8px;">
                        ${verificationCode}
                    </h1>
                    <p>This code expires in <strong>10 minutes</strong>.</p>
                    <p>If you did not create this account, please ignore this email.</p>
                    <br>
                    <p><strong>GREENBRO AGRO Team</strong></p>
                </div>
            `,
            textContent: `Hello ${newUser.fullName}, your GREENBRO AGRO verification code is ${verificationCode}. It expires in 10 minutes.`
        });

        if (!emailResult.success) {
            console.error("Verification email failed:", emailResult.message);

            return res.status(201).json({
                message: "Your account was created, but we could not send your verification code. Please contact support."
            });
        }

        console.log("Verification email sent to:", newUser.email);

        res.status(201).json({
            message: "Your account has been created. Please check your email for your six-digit verification code."
        });

    } catch (error) {
        console.error("Registration error:", error.message);

        res.status(500).json({
            message: "Registration failed. Please try again."
        });
    }
});


// VERIFY CUSTOMER EMAIL
router.post("/verify-email", async (req, res) => {
    try {
        const { email, verificationCode } = req.body;

        if (!email || !verificationCode) {
            return res.status(400).json({
                message: "Please enter your email and verification code."
            });
        }

        if (!/^\d{6}$/.test(verificationCode)) {
            return res.status(400).json({
                message: "Please enter a valid six-digit verification code."
            });
        }

        const cleanEmail = email.toLowerCase().trim();

        const user = await User.findOne({ email: cleanEmail });

        if (!user) {
            return res.status(404).json({
                message: "Account not found."
            });
        }

        if (user.isVerified) {
            return res.status(200).json({
                message: "Your email address is already verified."
            });
        }

        if (!user.emailVerificationCode || !user.emailVerificationExpires) {
            return res.status(400).json({
                message: "No active verification code found. Please request a new one."
            });
        }

        if (user.emailVerificationExpires < new Date()) {
            return res.status(400).json({
                message: "Your verification code has expired. Please request a new one."
            });
        }

        const hashedCode = crypto
            .createHash("sha256")
            .update(verificationCode)
            .digest("hex");

        if (hashedCode !== user.emailVerificationCode) {
            return res.status(400).json({
                message: "Incorrect verification code. Please try again."
            });
        }

        // VERIFY CUSTOMER
        user.isVerified = true;
        user.emailVerificationCode = null;
        user.emailVerificationExpires = null;

        await user.save();

        // SEND WELCOME EMAIL AFTER SUCCESSFUL VERIFICATION
        const welcomeEmailResult = await sendEmail({
            to: user.email,

            subject: "Welcome to GREENBRO AGRO – Let's Make Food Shopping Easier!",

            htmlContent: `
                <div style="
                    background-color: #f4f8f4;
                    padding: 35px 15px;
                    font-family: Arial, sans-serif;
                    color: #333333;
                ">

                    <div style="
                        max-width: 600px;
                        margin: auto;
                        background: #ffffff;
                        border-radius: 14px;
                        overflow: hidden;
                        border: 1px solid #e4eee5;
                    ">

                        <div style="
                            background: #176b3a;
                            padding: 32px 20px;
                            text-align: center;
                        ">
                            <h1 style="
                                color: #ffffff;
                                margin: 0;
                                font-size: 27px;
                                letter-spacing: 1px;
                            ">
                                GREENBRO AGRO
                            </h1>

                            <p style="
                                color: #e5f1e7;
                                margin: 10px 0 0;
                                font-size: 13px;
                            ">
                                Your Foodstuff. Your Convenience.
                            </p>
                        </div>

                        <div style="padding: 35px 30px;">

                            <p style="font-size: 16px;">
                                Hello <strong>${user.fullName}</strong>,
                            </p>

                            <h2 style="
                                color: #176b3a;
                                font-size: 24px;
                                margin-bottom: 15px;
                            ">
                                Welcome to GREENBRO AGRO!
                            </h2>

                            <p style="font-size: 15px; line-height: 1.8;">
                                We're delighted to have you here!
                                Your email address has been successfully
                                verified, and your GREENBRO AGRO account
                                is now ready.
                            </p>

                            <p style="font-size: 15px; line-height: 1.8;">
                                At GREENBRO AGRO, we believe getting
                                quality foodstuff should be convenient,
                                straightforward and stress-free.
                                We're here to make that experience easier
                                for you.
                            </p>

                            <div style="
                                background: #f0f7f1;
                                border-left: 4px solid #176b3a;
                                padding: 18px;
                                margin: 25px 0;
                                border-radius: 5px;
                            ">
                                <h3 style="
                                    color: #176b3a;
                                    margin: 0 0 12px;
                                    font-size: 16px;
                                ">
                                    Here's what you can look forward to:
                                </h3>

                                <p style="font-size: 14px; line-height: 1.8; margin: 7px 0;">
                                    <strong>🛒 Shop with ease</strong><br>
                                    Browse and purchase your everyday foodstuff.
                                </p>

                                <p style="font-size: 14px; line-height: 1.8; margin: 7px 0;">
                                    <strong>🌿 Explore contribution packages</strong><br>
                                    Discover ready-made foodstuff packages
                                    designed to help you plan ahead.
                                </p>

                                <p style="font-size: 14px; line-height: 1.8; margin: 7px 0;">
                                    <strong>🚚 Convenient delivery</strong><br>
                                    Have your orders delivered to your
                                    selected delivery location.
                                </p>
                            </div>

                            <p style="font-size: 15px; line-height: 1.8;">
                                Thank you for choosing GREENBRO AGRO.
                                We look forward to serving you and making
                                your foodstuff shopping experience a
                                pleasant one.
                            </p>

                            <p style="
                                color: #176b3a;
                                font-weight: bold;
                                font-size: 16px;
                                margin-top: 28px;
                            ">
                                Welcome aboard!
                            </p>

                            <p style="font-size: 14px; line-height: 1.7;">
                                Warm regards,<br>
                                <strong>GREENBRO AGRO Team</strong>
                            </p>

                        </div>

                        <div style="
                            background: #f5f8f5;
                            padding: 20px;
                            text-align: center;
                            border-top: 1px solid #e5eee6;
                        ">
                            <p style="
                                color: #6c7c70;
                                font-size: 12px;
                                margin: 0;
                            ">
                                © 2026 GREENBRO AGRO. All rights reserved.
                            </p>

                            <p style="
                                color: #8a968d;
                                font-size: 11px;
                                margin: 8px 0 0;
                            ">
                                Your Foodstuff. Your Convenience.
                            </p>
                        </div>

                    </div>
                </div>
            `,

            textContent: `
Welcome to GREENBRO AGRO!

Hello ${user.fullName},

We're delighted to have you here!

Your email address has been successfully verified, and your GREENBRO AGRO account is now ready.

At GREENBRO AGRO, we believe getting quality foodstuff should be convenient, straightforward and stress-free.

Here's what you can look forward to:

- Shop with ease: Browse and purchase your everyday foodstuff.
- Explore contribution packages: Discover ready-made foodstuff packages designed to help you plan ahead.
- Convenient delivery: Have your orders delivered to your selected delivery location.

Thank you for choosing GREENBRO AGRO. We look forward to serving you.

Welcome aboard!

Warm regards,
GREENBRO AGRO Team

Your Foodstuff. Your Convenience.
            `
        });

        if (!welcomeEmailResult.success) {
            console.error(
                "Welcome email failed:",
                welcomeEmailResult.message
            );
        } else {
            console.log("Welcome email sent to:", user.email);
        }

        res.status(200).json({
            message: "Your email address has been verified successfully. You can now log in."
        });

    } catch (error) {
        console.error("Email verification error:", error.message);

        res.status(500).json({
            message: "Unable to verify your email. Please try again."
        });
    }
});


// RESEND EMAIL VERIFICATION CODE
router.post("/resend-verification-code", async (req, res) => {
    try {
        const { email } = req.body;

        if (!email) {
            return res.status(400).json({
                message: "Please provide your email address."
            });
        }

        const cleanEmail = email.toLowerCase().trim();

        const user = await User.findOne({
            email: cleanEmail
        });

        if (!user) {
            return res.status(404).json({
                message: "Account not found."
            });
        }

        if (user.isVerified) {
            return res.status(400).json({
                message: "Your email address is already verified."
            });
        }

        // PREVENT RESENDING WITHIN 60 SECONDS
        if (user.emailVerificationLastSentAt) {
            const elapsedTime =
                Date.now() - user.emailVerificationLastSentAt.getTime();

            const remainingTime = 60000 - elapsedTime;

            if (remainingTime > 0) {
                return res.status(429).json({
                    message: `Please wait ${Math.ceil(remainingTime / 1000)} seconds before requesting another code.`
                });
            }
        }

        // GENERATE A NEW SIX-DIGIT CODE
        const verificationCode = crypto
            .randomInt(100000, 1000000)
            .toString();

        const hashedVerificationCode = crypto
            .createHash("sha256")
            .update(verificationCode)
            .digest("hex");

        user.emailVerificationCode = hashedVerificationCode;
        user.emailVerificationExpires =
            new Date(Date.now() + 10 * 60 * 1000);
        user.emailVerificationLastSentAt = new Date();

        await user.save();

        // SEND NEW VERIFICATION EMAIL
        const emailResult = await sendEmail({
            to: user.email,
            subject: "Your New GREENBRO AGRO Verification Code",
            htmlContent: `
                <div style="font-family: Arial, sans-serif; padding: 20px; color: #333;">
                    <h2 style="color: #176B3A;">GREENBRO AGRO Email Verification</h2>
                    <p>Hello ${user.fullName},</p>
                    <p>Here is your new email verification code:</p>
                    <h1 style="color: #176B3A; letter-spacing: 8px;">
                        ${verificationCode}
                    </h1>
                    <p>This code expires in <strong>10 minutes</strong>.</p>
                    <p>If you did not request this code, please ignore this email.</p>
                    <br>
                    <p><strong>GREENBRO AGRO Team</strong></p>
                </div>
            `,
            textContent: `Hello ${user.fullName}, your new GREENBRO AGRO verification code is ${verificationCode}. It expires in 10 minutes.`
        });

        if (!emailResult.success) {
            console.error("Resend verification email failed:", emailResult.message);

            return res.status(500).json({
                message: "Unable to send a new verification code. Please try again later."
            });
        }

        console.log("New verification code sent to:", user.email);

        res.status(200).json({
            message: "A new verification code has been sent to your email address."
        });

    } catch (error) {
        console.error("Resend verification error:", error.message);

        res.status(500).json({
            message: "Unable to resend verification code. Please try again."
        });
    }
});

// CUSTOMER LOGIN
router.post("/login", async (req, res) => {
    try {
        const { login, password } = req.body;

        if (!login || !password) {
            return res.status(400).json({
                message: "Please enter your email or phone number and password."
            });
        }

        const user = await User.findOne({
            $or: [
                { email: login.toLowerCase().trim() },
                { phone: login.trim() }
            ]
        });

        if (!user) {
            return res.status(401).json({
                message: "Invalid login details."
            });
        }

        if (user.isActive === false) {
    return res.status(403).json({
        message: "Your account has been deactivated. Please contact the Super Admin."
    });
}

if (
    user.role === "customer" &&
    user.authProvider !== "google" &&
    user.emailVerificationRequired === true &&
    !user.isVerified
) {

    return res.status(403).json({
        message: "Please verify your email address before logging in."
    });
}

        if (user.authProvider === "google" || !user.password) {
    return res.status(400).json({
        message: "This account uses Google sign-in. Please continue with Google."
    });
}

const passwordMatch = await bcrypt.compare(
    password,
    user.password
);

        if (!passwordMatch) {
            return res.status(401).json({
                message: "Invalid login details."
            });
        }

     const token = jwt.sign(
    {
        id: user._id,
        role: user.role,
        fullName: user.fullName,
        email: user.email,
        phone: user.phone || ""
    },
    process.env.JWT_SECRET,
    {
        expiresIn: "7d"
    }
);

res.status(200).json({
    message: "Login successful.",
    token: token,
    user: {
        id: user._id,
        fullName: user.fullName,
        email: user.email,
        phone: user.phone,
        role: user.role
    }
});
    } catch (error) {
        console.error("Login error:", error.message);

        res.status(500).json({
            message: "Login failed. Please try again."
        });
    }
});

// UPDATE CUSTOMER PROFILE
router.put("/profile", userAuth, async (req, res) => {
    try {
        const { fullName, phone } = req.body;

        if (!fullName || !fullName.trim()) {
            return res.status(400).json({
                message: "Full name is required."
            });
        }

        const updateData = {
            fullName: fullName.trim()
        };

        const updateOptions = {
            $set: updateData
        };

        if (phone && phone.trim()) {
            updateOptions.$set.phone = phone.trim();
        } else {
            updateOptions.$unset = { phone: 1 };
        }

        const updatedUser = await User.findByIdAndUpdate(
            req.user._id,
            updateOptions,
            {
                new: true,
                runValidators: true
            }
        ).select("-password");

        res.status(200).json({
            message: "Profile updated successfully.",
            user: updatedUser
        });

    } catch (error) {
        if (error.code === 11000) {
            return res.status(409).json({
                message: "This phone number is already registered to another account."
            });
        }

        console.error("Profile update error:", error.message);

        res.status(500).json({
            message: "Unable to update profile. Please try again."
        });
    }
});


// UPLOAD OR CHANGE CUSTOMER PROFILE PICTURE
router.post(
    "/profile-picture",
    userAuth,
    (req, res, next) => {
        upload.single("profilePicture")(req, res, (error) => {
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
                    message: "Please select a profile picture."
                });
            }

            uploadedImage = await new Promise((resolve, reject) => {
                const stream = cloudinary.uploader.upload_stream(
                    {
                        folder: "greenbro-agro/profile-pictures",
                        resource_type: "image"
                    },
                    (error, result) => {
                        if (error) return reject(error);
                        resolve(result);
                    }
                );

                stream.end(req.file.buffer);
            });

            const oldPictureId = req.user.profilePicturePublicId;

            const updatedUser = await User.findByIdAndUpdate(
                req.user._id,
                {
                    profilePicture: uploadedImage.secure_url,
                    profilePicturePublicId: uploadedImage.public_id
                },
                { new: true }
            ).select("-password");

            // Delete the old image after the new one is saved.
            if (oldPictureId) {
                await cloudinary.uploader.destroy(oldPictureId).catch(() => {});
            }

            res.status(200).json({
                message: "Profile picture uploaded successfully.",
                user: updatedUser
            });

        } catch (error) {
            if (uploadedImage) {
                await cloudinary.uploader.destroy(uploadedImage.public_id).catch(() => {});
            }

            console.error("Profile picture upload error:", error.message);

            res.status(500).json({
                message: "Unable to upload profile picture. Please try again."
            });
        }
    }
);


// REMOVE CUSTOMER PROFILE PICTURE
router.delete("/profile-picture", userAuth, async (req, res) => {
    try {
        const oldPictureId = req.user.profilePicturePublicId;

        const updatedUser = await User.findByIdAndUpdate(
            req.user._id,
            {
                profilePicture: "",
                profilePicturePublicId: ""
            },
            { new: true }
        ).select("-password");

        if (oldPictureId) {
            await cloudinary.uploader.destroy(oldPictureId).catch(() => {});
        }

        res.status(200).json({
            message: "Profile picture removed successfully.",
            user: updatedUser
        });

    } catch (error) {
        console.error("Profile picture removal error:", error.message);

        res.status(500).json({
            message: "Unable to remove profile picture. Please try again."
        });
    }
});



// REQUEST PASSWORD CHANGE VERIFICATION CODE
router.post("/request-password-change-code", userAuth, async (req, res) => {
    try {
        const {
            currentPassword,
            newPassword,
            confirmNewPassword
        } = req.body;

        if (!currentPassword || !newPassword || !confirmNewPassword) {
            return res.status(400).json({
                message: "Please complete all password fields."
            });
        }

        if (newPassword.length < 8) {
            return res.status(400).json({
                message: "New password must be at least 8 characters."
            });
        }

        if (newPassword !== confirmNewPassword) {
            return res.status(400).json({
                message: "New passwords do not match."
            });
        }

        if (currentPassword === newPassword) {
            return res.status(400).json({
                message: "Your new password must be different from your current password."
            });
        }

        const user = await User.findById(req.user._id);

        if (!user) {
            return res.status(404).json({
                message: "User account not found."
            });
        }

        if (user.authProvider === "google" || !user.password) {
            return res.status(400).json({
                message: "This account uses Google sign-in and does not have a password to change."
            });
        }

        const passwordMatch = await bcrypt.compare(
            currentPassword,
            user.password
        );

        if (!passwordMatch) {
            return res.status(401).json({
                message: "Your current password is incorrect."
            });
        }

        // GENERATE SIX-DIGIT OTP
        const verificationCode = crypto
            .randomInt(100000, 1000000)
            .toString();

        const hashedCode = crypto
            .createHash("sha256")
            .update(verificationCode)
            .digest("hex");

        // TEMPORARILY STORE THE NEW PASSWORD HASH
        user.passwordChangePendingHash = await bcrypt.hash(
            newPassword,
            12
        );

        user.passwordChangeCode = hashedCode;

        user.passwordChangeCodeExpires =
            new Date(Date.now() + 10 * 60 * 1000);

        await user.save();

        // SEND OTP EMAIL
        const emailResult = await sendEmail({
            to: user.email,

            subject: "Verify Your GREENBRO AGRO Password Change",

            htmlContent: `
                <div style="
                    font-family: Arial, sans-serif;
                    background: #f4f8f4;
                    padding: 30px 15px;
                    color: #333;
                ">
                    <div style="
                        max-width: 550px;
                        margin: auto;
                        background: #fff;
                        padding: 30px;
                        border-radius: 12px;
                        border: 1px solid #e4eee5;
                    ">
                        <h2 style="color: #176b3a;">
                            GREENBRO AGRO
                        </h2>

                        <h3>Password Change Verification</h3>

                        <p>Hello <strong>${user.fullName}</strong>,</p>

                        <p>
                            We received a request to change the password
                            on your GREENBRO AGRO account.
                        </p>

                        <p>Your verification code is:</p>

                        <h1 style="
                            color: #176b3a;
                            letter-spacing: 8px;
                            text-align: center;
                        ">
                            ${verificationCode}
                        </h1>

                        <p>
                            This code expires in
                            <strong>10 minutes</strong>.
                        </p>

                        <p>
                            Your password will not change until
                            this code has been successfully verified.
                        </p>

                        <p>
                            If you did not request this change,
                            please ignore this email and keep
                            your current password.
                        </p>

                        <p>
                            <strong>GREENBRO AGRO Security Team</strong>
                        </p>
                    </div>
                </div>
            `,

            textContent: `
Hello ${user.fullName},

We received a request to change your GREENBRO AGRO account password.

Your verification code is: ${verificationCode}

This code expires in 10 minutes.

Your password will not change until this code has been successfully verified.

If you did not request this change, please ignore this email.

GREENBRO AGRO Security Team
            `
        });

        if (!emailResult.success) {
            // CLEAR PENDING PASSWORD CHANGE IF EMAIL FAILS
            user.passwordChangeCode = null;
            user.passwordChangeCodeExpires = null;
            user.passwordChangePendingHash = null;

            await user.save();

            console.error(
                "Password verification email failed:",
                emailResult.message
            );

            return res.status(500).json({
                message: "Unable to send your verification code. Please try again."
            });
        }

        console.log(
            "Password change verification code sent to:",
            user.email
        );

        return res.status(200).json({
            message: "A six-digit verification code has been sent to your registered email address."
        });

    } catch (error) {
        console.error("Password change code error:", error.message);

        res.status(500).json({
            message: "Unable to send your verification code. Please try again."
        });
    }
});


// VERIFY CODE AND CHANGE CUSTOMER PASSWORD
router.put("/change-password", userAuth, async (req, res) => {
    try {
        const { verificationCode } = req.body;

        if (!verificationCode) {
            return res.status(400).json({
                message: "Please enter your verification code."
            });
        }

        if (!/^\d{6}$/.test(verificationCode)) {
            return res.status(400).json({
                message: "Please enter a valid six-digit verification code."
            });
        }

        const user = await User.findById(req.user._id);

        if (!user) {
            return res.status(404).json({
                message: "User account not found."
            });
        }

        if (
            !user.passwordChangeCode ||
            !user.passwordChangeCodeExpires ||
            !user.passwordChangePendingHash
        ) {
            return res.status(400).json({
                message: "No pending password change found. Please request a new verification code."
            });
        }

        if (user.passwordChangeCodeExpires < new Date()) {
            user.passwordChangeCode = null;
            user.passwordChangeCodeExpires = null;
            user.passwordChangePendingHash = null;

            await user.save();

            return res.status(400).json({
                message: "Your verification code has expired. Please request a new one."
            });
        }

        const hashedCode = crypto
            .createHash("sha256")
            .update(verificationCode)
            .digest("hex");

        if (hashedCode !== user.passwordChangeCode) {
            return res.status(400).json({
                message: "Incorrect verification code. Please try again."
            });
        }

        // CHANGE PASSWORD ONLY AFTER SUCCESSFUL OTP VERIFICATION
        user.password = user.passwordChangePendingHash;

        // CLEAR TEMPORARY PASSWORD CHANGE DATA
        user.passwordChangeCode = null;
        user.passwordChangeCodeExpires = null;
        user.passwordChangePendingHash = null;

        await user.save();

        // SEND PASSWORD CHANGE CONFIRMATION EMAIL
        const emailResult = await sendEmail({
            to: user.email,

            subject: "Security Alert: Your GREENBRO AGRO Password Has Changed",

            htmlContent: `
                <div style="
                    font-family: Arial, sans-serif;
                    background: #f4f8f4;
                    padding: 30px 15px;
                    color: #333;
                ">
                    <div style="
                        max-width: 550px;
                        margin: auto;
                        background: #fff;
                        padding: 30px;
                        border-radius: 12px;
                        border: 1px solid #e4eee5;
                    ">
                        <h2 style="color: #176b3a;">
                            GREENBRO AGRO
                        </h2>

                        <h3>Your Password Has Been Changed</h3>

                        <p>Hello <strong>${user.fullName}</strong>,</p>

                        <p>
                            Your GREENBRO AGRO account password
                            has been successfully changed.
                        </p>

                        <p>
                            You can now use your new password
                            the next time you log in.
                        </p>

                        <p>
                            If you did not make this change,
                            please contact GREENBRO AGRO support
                            immediately.
                        </p>

                        <p>
                            <strong>GREENBRO AGRO Security Team</strong>
                        </p>
                    </div>
                </div>
            `,

            textContent: `
SECURITY ALERT: Your GREENBRO AGRO Password Has Changed

Hello ${user.fullName},

Your GREENBRO AGRO account password has been successfully changed.

If you did not make this change, please contact GREENBRO AGRO support immediately.

GREENBRO AGRO Security Team
            `
        });

        if (!emailResult.success) {
            console.error(
                "Password change notification email failed:",
                emailResult.message
            );
        } else {
            console.log(
                "Password change notification sent to:",
                user.email
            );
        }

        return res.status(200).json({
            message: "Your password has been changed successfully."
        });

    } catch (error) {
        console.error("Password verification error:", error.message);

        res.status(500).json({
            message: "Unable to verify your code and change your password. Please try again."
        });
    }
});


module.exports = router;
