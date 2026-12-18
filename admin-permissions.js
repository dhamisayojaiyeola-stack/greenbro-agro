
// ==========================================
// GREENBRO AGRO ADMIN PERMISSIONS
// ==========================================

(async function () {

    const API_BASE =
        (window.location.hostname === "localhost" ||
         window.location.hostname === "127.0.0.1")
            ? "http://localhost:5000"
            : "";

    const token = localStorage.getItem("greenbroToken");


    // ==========================================
    // ADMIN MOBILE SIDEBAR FUNCTIONALITY
    // ==========================================

    const adminSidebar = document.querySelector(
        ".admin-dashboard .dashboard-sidebar"
    );

    const adminHeader = document.querySelector(
        ".admin-dashboard .dashboard-topbar, " +
        ".admin-dashboard .dashboard-header"
    );

    if (adminSidebar && adminHeader) {

        adminSidebar.id = "adminMobileSidebar";

        const menuButton = document.createElement("button");

        menuButton.type = "button";
        menuButton.className = "admin-mobile-menu-toggle";
        menuButton.id = "adminMobileMenuToggle";
        menuButton.innerHTML = "☰";
        menuButton.setAttribute("aria-label", "Open admin menu");
        menuButton.setAttribute("aria-controls", "adminMobileSidebar");
        menuButton.setAttribute("aria-expanded", "false");

        adminHeader.prepend(menuButton);


        const backdrop = document.createElement("div");

        backdrop.className = "admin-sidebar-backdrop";
        backdrop.id = "adminSidebarBackdrop";

        document.body.appendChild(backdrop);


        function openAdminSidebar() {

            adminSidebar.classList.add("mobile-open");
            backdrop.classList.add("active");
            document.body.classList.add("admin-sidebar-open");

            menuButton.setAttribute("aria-expanded", "true");
            menuButton.setAttribute("aria-label", "Close admin menu");

        }


        function closeAdminSidebar() {

            adminSidebar.classList.remove("mobile-open");
            backdrop.classList.remove("active");
            document.body.classList.remove("admin-sidebar-open");

            menuButton.setAttribute("aria-expanded", "false");
            menuButton.setAttribute("aria-label", "Open admin menu");

        }


        menuButton.addEventListener("click", () => {

            if (adminSidebar.classList.contains("mobile-open")) {
                closeAdminSidebar();
            } else {
                openAdminSidebar();
            }

        });


        backdrop.addEventListener("click", closeAdminSidebar);


        adminSidebar.addEventListener("click", event => {

            if (event.target.closest("a[href]")) {
                closeAdminSidebar();
            }

        });


        document.addEventListener("keydown", event => {

            if (event.key === "Escape") {
                closeAdminSidebar();
            }

        });


        window.addEventListener("resize", () => {

            if (window.innerWidth > 768) {
                closeAdminSidebar();
            }

        });

    }


    // ==========================================
    // CHECK LOGIN
    // ==========================================

    if (!token) {
        window.location.replace("login.html");
        return;
    }


    // ==========================================
    // PAGE PERMISSIONS
    // ==========================================

    const pagePermissions = {

        "admin-products.html": "manageProducts",

        "admin-orders.html": "manageOrders",

        "admin-contribution-packages.html": "manageContributionPackages",

        "admin-contribution-orders.html": "manageContributionOrders",

        "admin-location-requests.html": "manageContributionLocationRequests",

        "admin-customers.html": "manageCustomers",

        "admin-delivery-locations.html": "manageDeliveryLocations"

    };


    const currentPage = window.location.pathname
        .split("/")
        .pop()
        .toLowerCase();


    try {

        // ==========================================
        // GET CURRENT ADMIN PERMISSIONS
        // ==========================================

        const response = await fetch(
            API_BASE + "/api/admin-access/me",
            {
                headers: {
                    Authorization: "Bearer " + token
                }
            }
        );

        const data = await response.json();

        if (!response.ok || !data.admin) {

            throw new Error(
                data.message || "Unable to verify admin access."
            );

        }

        const admin = data.admin;

        const isSuperAdmin = admin.role === "superadmin";

        const permissions = Array.isArray(admin.permissions)
            ? admin.permissions
            : [];


        // ==========================================
        // CHECK ADMIN MANAGEMENT PAGE ACCESS
        // ==========================================

        if (
            currentPage === "admin-management.html" &&
            !isSuperAdmin
        ) {

            window.location.replace("admin-dashboard.html");
            return;

        }


        // ==========================================
        // CHECK CURRENT PAGE ACCESS
        // ==========================================

        const requiredPermission = pagePermissions[currentPage];

        if (
            requiredPermission &&
            !isSuperAdmin &&
            !permissions.includes(requiredPermission)
        ) {

            window.location.replace(
                "admin-dashboard.html?access=denied"
            );

            return;

        }


        // ==========================================
        // REMOVE UNAUTHORISED SIDEBAR MENU ITEMS
        // ==========================================

        if (!isSuperAdmin) {

            const sidebarLinks = document.querySelectorAll(
                ".admin-dashboard .dashboard-sidebar a[href]"
            );

            sidebarLinks.forEach(link => {

                const href = link.getAttribute("href") || "";

                const fileName = href
                    .split("?")[0]
                    .split("#")[0]
                    .split("/")
                    .pop()
                    .toLowerCase();


                // Admin Management is Superadmin only.
                if (fileName === "admin-management.html") {

                    link.remove();
                    return;

                }


                const required = pagePermissions[fileName];


                // Remove links the admin does not have permission for.
                if (
                    required &&
                    !permissions.includes(required)
                ) {

                    link.remove();

                }

            });


            // ==========================================
            // REMOVE EMPTY DROPDOWN GROUPS
            // ==========================================

            document.querySelectorAll(
                ".admin-dashboard .sidebar-menu-group"
            ).forEach(group => {

                const submenu = group.querySelector(
                    ".sidebar-submenu"
                );

                if (!submenu) return;

                const remainingLinks = submenu.querySelectorAll(
                    "a.sidebar-sublink[href]"
                );

                if (remainingLinks.length === 0) {
                    group.remove();
                }

            });

        }


        // ==========================================
        // SAVE VERIFIED ADMIN ACCESS INFORMATION
        // ==========================================

        window.greenbroAdminAccess = {

            id: admin.id,

            fullName: admin.fullName,

            role: admin.role,

            permissions: permissions,

            isSuperAdmin: isSuperAdmin

        };


        // ==========================================
        // ACCESS DENIED MESSAGE
        // ==========================================

        const params = new URLSearchParams(
            window.location.search
        );

        if (params.get("access") === "denied") {

            alert(
                "You do not have permission to access that section."
            );

        }


    } catch (error) {

        console.error(
            "Admin permission verification error:",
            error
        );

        alert(
            "Unable to verify your admin access. Please log in again."
        );

        window.location.replace("login.html");

    }

})();
