
// GREENBRO AGRO CUSTOMER SHOPPING SYSTEM

let allProducts = [];
let selectedShoppingItems = [];

const productCatalogue = document.getElementById("productCatalogue");
const selectedItemsContainer = document.getElementById("selectedItems");
const itemCount = document.getElementById("itemCount");
const shoppingTotal = document.getElementById("shoppingTotal");
const proceedToCart = document.getElementById("proceedToCart");

// API BASE URL

const API_BASE =
    window.location.hostname === "localhost" ||
    window.location.hostname === "127.0.0.1"
        ? "http://localhost:5000"
        : "https://greenbro-agro.onrender.com";

// FORMAT CURRENCY

function formatPrice(amount) {
    return "₦" + Number(amount).toLocaleString("en-NG", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
    });
}

// LOAD PRODUCTS FROM DATABASE

async function loadShopProducts() {

    try {

        productCatalogue.textContent = "Loading products...";

        const response = await fetch(`${API_BASE}/api/products`);
        const products = await response.json();

        if (!response.ok) {
            throw new Error(products.message || "Unable to load products.");
        }

        if (!Array.isArray(products)) {
            throw new Error("Invalid product data received.");
        }

        allProducts = products.filter(function(product) {

            return product.isAvailable !== false &&
                Array.isArray(product.variants) &&
                product.variants.length > 0;

        });

        renderProductCatalogue();

    } catch (error) {

        console.error("Product loading error:", error);

        productCatalogue.textContent =
            "Unable to load products. Please refresh the page.";

    }

}

// DISPLAY ALL PRODUCTS

function renderProductCatalogue() {

    productCatalogue.innerHTML = "";

    if (allProducts.length === 0) {

        productCatalogue.textContent =
            "No products are currently available. Please check back later.";

        return;

    }

    allProducts.forEach(function(product) {

        const card = document.createElement("article");
        card.className = "shop-product-card";

        // PRODUCT NAME

        const productName = document.createElement("h3");
        productName.className = "shop-product-name";
        productName.textContent = product.name;

        card.appendChild(productName);

        // BRAND

        if (product.brand) {

            const brand = document.createElement("p");
            brand.className = "shop-product-brand";
            brand.textContent = product.brand;

            card.appendChild(brand);

        }

        // PRODUCT PRICE

        const prices = product.variants
            .map(function(variant) {
                return Number(variant.price);
            })
            .filter(function(price) {
                return Number.isFinite(price) && price >= 0;
            });

        const priceDisplay = document.createElement("p");
        priceDisplay.className = "shop-product-price";

        if (prices.length > 0) {

            const lowestPrice = Math.min(...prices);

            priceDisplay.textContent =
                "From " + formatPrice(lowestPrice);

        } else {

            priceDisplay.textContent = "Price coming soon";

        }

        card.appendChild(priceDisplay);

        // PRODUCT DESCRIPTION

        const description = document.createElement("p");
        description.className = "shop-product-description";
        description.textContent =
            product.description || "Quality foodstuffs for your everyday needs.";

        card.appendChild(description);

        // PRODUCT IMAGE - UNDER THE DESCRIPTION

        const imageWrapper = document.createElement("div");
        imageWrapper.className = "shop-product-image";

        const image = document.createElement("img");

        image.src = product.image || "image/logo.png";
        image.alt = product.name;
        image.loading = "lazy";

        image.onerror = function() {

            if (!this.dataset.fallback) {

                this.dataset.fallback = "true";
                this.src = "image/logo.png";

            } else {

                this.style.display = "none";

            }

        };

        imageWrapper.appendChild(image);
        card.appendChild(imageWrapper);

        // VARIANT SELECTION

        const variantLabel = document.createElement("label");
        variantLabel.textContent = "Choose Size / Variant";
        variantLabel.className = "shop-control-label";

        const variantSelect = document.createElement("select");
        variantSelect.className = "shop-variant-select";

        product.variants.forEach(function(variant, index) {

            const option = document.createElement("option");

            option.value = index;

            const size = variant.size ? variant.size + " " : "";
            const unit = variant.unit || "unit";

            const price =
                variant.price === null ||
                variant.price === undefined ||
                !Number.isFinite(Number(variant.price))
                    ? "Price coming soon"
                    : formatPrice(variant.price);

            option.textContent =
                size + unit + " - " + price;

            variantSelect.appendChild(option);

        });

        card.appendChild(variantLabel);
        card.appendChild(variantSelect);

        // QUANTITY

        const quantityLabel = document.createElement("label");
        quantityLabel.textContent = "Quantity";
        quantityLabel.className = "shop-control-label";

        const quantityInput = document.createElement("input");

        quantityInput.type = "number";
        quantityInput.min = "1";
        quantityInput.step = "1";
        quantityInput.value = "1";
        quantityInput.className = "shop-quantity-input";

        card.appendChild(quantityLabel);
        card.appendChild(quantityInput);

        // SELECTED VARIANT PRICE

        const selectedPrice = document.createElement("p");
        selectedPrice.className = "shop-selected-price";

        card.appendChild(selectedPrice);

        // ADD TO SHOPPING LIST BUTTON

        const addButton = document.createElement("button");

        addButton.type = "button";
        addButton.className = "shop-add-button";
        addButton.textContent = "Add to My Shopping List";

        card.appendChild(addButton);

        // UPDATE PRICE WHEN VARIANT CHANGES

        function updateSelectedPrice() {

            const variant = product.variants[
                Number(variantSelect.value)
            ];

            if (
                !variant ||
                variant.price === null ||
                variant.price === undefined ||
                !Number.isFinite(Number(variant.price))
            ) {

                selectedPrice.textContent = "Price coming soon";
                addButton.disabled = true;

            } else {

                selectedPrice.textContent =
                    "Unit Price: " + formatPrice(variant.price);

                addButton.disabled = false;

            }

        }

        variantSelect.addEventListener("change", updateSelectedPrice);

        updateSelectedPrice();

        // ADD PRODUCT TO SHOPPING LIST

        addButton.addEventListener("click", function() {

            const variantIndex = Number(variantSelect.value);
            const variant = product.variants[variantIndex];
            const quantity = Number(quantityInput.value);

            if (!variant || !Number.isInteger(quantity) || quantity < 1) {

                alert("Please enter a valid quantity.");
                return;

            }

            if (
                variant.price === null ||
                variant.price === undefined ||
                !Number.isFinite(Number(variant.price))
            ) {

                alert("This product has not been priced yet.");
                return;

            }

            const existingItem = selectedShoppingItems.find(function(item) {

                return item.productId === product._id &&
                    item.variantIndex === variantIndex;

            });

            if (existingItem) {

                existingItem.quantity += quantity;

            } else {

                selectedShoppingItems.push({

                    productId: product._id,
                    name: product.name,
                    brand: product.brand || "",
                    category: product.category,
                    size: variant.size || "",
                    unit: variant.unit || "unit",
                    quantity: quantity,
                    price: Number(variant.price),
                    variantIndex: variantIndex,
                    image: product.image || "image/logo.png"

                });

            }

            renderShoppingList();

            quantityInput.value = "1";

            alert(product.name + " added to your shopping list.");

        });

        productCatalogue.appendChild(card);

    });

}

// DISPLAY SHOPPING LIST

function renderShoppingList() {

    selectedItemsContainer.innerHTML = "";

    let grandTotal = 0;

    if (selectedShoppingItems.length === 0) {

        selectedItemsContainer.innerHTML =
            '<p class="empty-package">Your selected foodstuffs will appear here.</p>';

        shoppingTotal.textContent = "₦0.00";
        itemCount.textContent = "0 items";
        proceedToCart.disabled = true;

        return;

    }

    proceedToCart.disabled = false;

    const table = document.createElement("table");
    table.className = "shopping-list-table";

    table.innerHTML = `
        <thead>
            <tr>
                <th>PRODUCT</th>
                <th>QUANTITY</th>
                <th>SIZE</th>
                <th>PRICE</th>
                <th>ACTION</th>
            </tr>
        </thead>
        <tbody></tbody>
    `;

    const tbody = table.querySelector("tbody");

    selectedShoppingItems.forEach(function(item, index) {

        const lineTotal = item.price * item.quantity;
        grandTotal += lineTotal;

        const row = document.createElement("tr");

        const productCell = document.createElement("td");

        productCell.textContent =
            item.name + (item.brand ? " - " + item.brand : "");

        const quantityCell = document.createElement("td");
        quantityCell.textContent = item.quantity;

        const sizeCell = document.createElement("td");

        sizeCell.textContent =
            (item.size ? item.size + " " : "") +
            (item.unit || "unit");

        const priceCell = document.createElement("td");
        priceCell.textContent = formatPrice(lineTotal);

        const actionCell = document.createElement("td");

        const removeButton = document.createElement("button");

        removeButton.type = "button";
        removeButton.textContent = "Remove";
        removeButton.className = "remove-shopping-item";

        removeButton.addEventListener("click", function() {

            selectedShoppingItems.splice(index, 1);
            renderShoppingList();

        });

        actionCell.appendChild(removeButton);

        row.appendChild(productCell);
        row.appendChild(quantityCell);
        row.appendChild(sizeCell);
        row.appendChild(priceCell);
        row.appendChild(actionCell);

        tbody.appendChild(row);

    });

    const tableWrapper = document.createElement("div");

    tableWrapper.className = "customer-shopping-table-wrapper";
    tableWrapper.appendChild(table);

    selectedItemsContainer.appendChild(tableWrapper);

    itemCount.textContent =
        selectedShoppingItems.length +
        (selectedShoppingItems.length === 1 ? " product" : " products");

    shoppingTotal.textContent = formatPrice(grandTotal);

}

// PROCEED TO CART

proceedToCart.addEventListener("click", function() {

    if (selectedShoppingItems.length === 0) {

        alert("Please add at least one foodstuff to your shopping list.");
        return;

    }

    let cart = [];

    try {

        cart = JSON.parse(
            localStorage.getItem("greenbroCart")
        ) || [];

        if (!Array.isArray(cart)) {
            cart = [];
        }

    } catch (error) {

        cart = [];

    }

    selectedShoppingItems.forEach(function(selectedItem) {

        const existingItem = cart.find(function(item) {

            return item.productId === selectedItem.productId &&
                item.variantIndex === selectedItem.variantIndex;

        });

        if (existingItem) {

            existingItem.quantity += selectedItem.quantity;

            existingItem.image =
                existingItem.image || selectedItem.image;

        } else {

            cart.push({

                productId: selectedItem.productId,
                name: selectedItem.name,
                brand: selectedItem.brand,
                category: selectedItem.category,
                size: selectedItem.size,
                unit: selectedItem.unit,
                quantity: selectedItem.quantity,
                price: selectedItem.price,
                variantIndex: selectedItem.variantIndex,
                image: selectedItem.image

            });

        }

    });

    localStorage.setItem(
        "greenbroCart",
        JSON.stringify(cart)
    );

    window.location.href = "cart.html";

});

// START SHOPPING

renderShoppingList();
loadShopProducts();
