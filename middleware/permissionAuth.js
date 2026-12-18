// ==========================================
// GREENBRO AGRO ADMIN PERMISSION CHECK
// ==========================================

function permissionAuth(requiredPermission) {

    return function (req, res, next) {

        try {

            // adminAuth must run before this middleware.
            if (!req.user) {
                return res.status(401).json({
                    message: "Please log in to continue."
                });
            }

            // Super Admin has unrestricted access.
            if (req.user.role === "superadmin") {
                return next();
            }

            // Only ordinary admins can use assigned permissions.
            if (req.user.role !== "admin") {
                return res.status(403).json({
                    message: "Access denied."
                });
            }

            const permissions = Array.isArray(req.user.permissions)
                ? req.user.permissions
                : [];

            // Check whether the admin has the required permission.
            if (!permissions.includes(requiredPermission)) {
                return res.status(403).json({
                    message: "You do not have permission to access this section."
                });
            }

            next();

        } catch (error) {

            console.error("Permission check error:", error);

            return res.status(500).json({
                message: "Unable to verify admin permissions."
            });

        }

    };

}

module.exports = permissionAuth;