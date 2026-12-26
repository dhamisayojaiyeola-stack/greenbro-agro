
// GREENBRO AGRO SHOPPING CART

let cart = JSON.parse(localStorage.getItem("greenbroCart")) || [];


// Update cart count everywhere the counter appears
function updateCartCount() {

    const cartDisplays = document.querySelectorAll(".cart-count");

    const total = cart.reduce(function(sum, item) {
        return sum + (Number(item.quantity) || 0);
    }, 0);

    cartDisplays.forEach(function(display) {
        display.textContent = total;
    });

}

// Save cart
function saveCart() {
    localStorage.setItem("greenbroCart", JSON.stringify(cart));
    updateCartCount();
    displayCart();
}

// Add products
const addButtons = document.querySelectorAll(".add-cart-btn");

addButtons.forEach(function(button) {

    button.addEventListener("click", function() {

        const card = button.closest(".product-card");
        const name = card.querySelector("h3").textContent;
        const sizeSelector = card.querySelector(".product-select");
        const quantityInput = card.querySelector(".product-quantity");

        const size = sizeSelector ? sizeSelector.value : "Per tuber";
        const quantity = Number(quantityInput.value);

        if (!Number.isInteger(quantity) || quantity < 1) {
            alert("Please enter a valid quantity.");
            return;
        }

        const existingItem = cart.find(function(item) {
            return item.name === name && item.size === size;
        });

        if (existingItem) {
            existingItem.quantity += quantity;
        } else {
            cart.push({
                name: name,
                size: size,
                quantity: quantity
            });
        }

        saveCart();

        button.textContent = "Added to Cart ✓";

        setTimeout(function() {
            button.textContent = "Add to Cart";
        }, 1000);
    });
});


// DISPLAY PRODUCTS INSIDE THE CART PAGE

function displayCart() {

    const cartItems = document.getElementById("cart-items");
    const totalItemsDisplay = document.getElementById("total-items");
    const cartTotalDisplay = document.getElementById("cart-total");
    const cartHeaderCount = document.getElementById("cart-header-count");
    const cartSummaryTotal = document.getElementById("cart-summary-total");
    const checkoutButton = document.getElementById("cartCheckoutButton");

    if (!cartItems) return;

    cartItems.innerHTML = "";

    let totalItems = 0;
    let grandTotal = 0;

    cart.forEach(function(item) {

        const quantity = Number(item.quantity) || 0;
        const price = Number(item.price) || 0;
        const subtotal = price * quantity;

        totalItems += quantity;
        grandTotal += subtotal;

    });

    // UPDATE CART SUMMARY

    if (totalItemsDisplay) {
        totalItemsDisplay.textContent = totalItems;
    }

    if (cartTotalDisplay) {
        cartTotalDisplay.textContent = "₦" + grandTotal.toLocaleString("en-NG", {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2
        });
    }

    if (cartSummaryTotal) {
        cartSummaryTotal.textContent = "₦" + grandTotal.toLocaleString("en-NG", {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2
        });
    }

    if (cartHeaderCount) {
        cartHeaderCount.textContent = totalItems;
    }

    // EMPTY CART DESIGN

    if (cart.length === 0) {

        cartItems.innerHTML = `
            <div class="shop-cart-empty">

                <div class="shop-cart-empty-icon">🛒</div>

                <h3>Your shopping cart is empty</h3>

                <p>
                    You haven't added any foodstuff to your cart yet.
                    Explore our shop and find what you need.
                </p>

                <a href="shop.html" class="shop-cart-empty-button">
                    Explore Our Shop →
                </a>

            </div>
        `;

        if (checkoutButton) {
            checkoutButton.classList.add("disabled");
            checkoutButton.setAttribute("aria-disabled", "true");
        }

        return;
    }

    if (checkoutButton) {
        checkoutButton.classList.remove("disabled");
        checkoutButton.removeAttribute("aria-disabled");
    }

    // DISPLAY EACH CART PRODUCT

    cart.forEach(function(item, index) {

        const quantity = Number(item.quantity) || 0;
        const price = Number(item.price) || 0;
        const subtotal = price * quantity;

        const itemDiv = document.createElement("div");
        itemDiv.className = "shop-cart-item";

        // PRODUCT IMAGE

        const imageContainer = document.createElement("div");
        imageContainer.className = "shop-cart-item-image";

        const productImage = document.createElement("img");

        const imageSource = item.image || item.imageUrl || item.imagePath;

        if (imageSource) {
            productImage.src = imageSource;
            productImage.alt = item.name || "Foodstuff";
            productImage.onerror = function() {
                imageContainer.innerHTML = '<span>🥬</span>';
            };
        } else {
            imageContainer.innerHTML = '<span>🥬</span>';
        }

        if (imageSource) {
            imageContainer.appendChild(productImage);
        }

        // PRODUCT INFORMATION

        const details = document.createElement("div");
        details.className = "shop-cart-item-details";

        const name = document.createElement("h3");
        name.textContent = item.name +
            (item.brand ? " - " + item.brand : "");

        const unitLabels = {
            kg: "Kilogram (kg)",
            unit: "Unit",
            carton: "Carton",
            tubers: "Tubers",
            basket: "Basket",
            bag: "Bag",
            litres: "Litres",
            pack: "Pack"
        };

        const size = document.createElement("p");
        size.className = "shop-cart-item-size";

        size.textContent = "Size: " +
            (item.size ? item.size + " " : "") +
            (unitLabels[item.unit] || item.unit || "Unit");

        const priceDisplay = document.createElement("p");
        priceDisplay.className = "shop-cart-item-price";

        priceDisplay.textContent =
            "₦" + price.toLocaleString("en-NG") + " per unit";

        details.appendChild(name);
        details.appendChild(size);
        details.appendChild(priceDisplay);

        // QUANTITY CONTROLS

        const quantitySection = document.createElement("div");
        quantitySection.className = "shop-cart-item-quantity";

        const quantityLabel = document.createElement("span");
        quantityLabel.textContent = "Quantity";

        const quantityContainer = document.createElement("div");
        quantityContainer.className = "cart-quantity-control";

        const decreaseButton = document.createElement("button");
        decreaseButton.type = "button";
        decreaseButton.textContent = "−";
        decreaseButton.className = "quantity-btn";
        decreaseButton.setAttribute("aria-label", "Decrease quantity");

        const quantityDisplay = document.createElement("span");
        quantityDisplay.textContent = quantity;

        const increaseButton = document.createElement("button");
        increaseButton.type = "button";
        increaseButton.textContent = "+";
        increaseButton.className = "quantity-btn";
        increaseButton.setAttribute("aria-label", "Increase quantity");

        decreaseButton.disabled = quantity <= 1;

        decreaseButton.addEventListener("click", function() {

            if (Number(item.quantity) > 1) {
                item.quantity--;
                saveCart();
            }

        });

        increaseButton.addEventListener("click", function() {

            item.quantity++;
            saveCart();

        });

        quantityContainer.appendChild(decreaseButton);
        quantityContainer.appendChild(quantityDisplay);
        quantityContainer.appendChild(increaseButton);

        quantitySection.appendChild(quantityLabel);
        quantitySection.appendChild(quantityContainer);

        // ITEM SUBTOTAL AND REMOVE BUTTON

        const actionSection = document.createElement("div");
        actionSection.className = "shop-cart-item-actions";

        const subtotalLabel = document.createElement("span");
        subtotalLabel.textContent = "Subtotal";

        const subtotalDisplay = document.createElement("strong");
        subtotalDisplay.textContent =
            "₦" + subtotal.toLocaleString("en-NG");

        const removeButton = document.createElement("button");
        removeButton.type = "button";
        removeButton.textContent = "✕ Remove";
        removeButton.className = "remove-cart-btn";

        removeButton.addEventListener("click", function() {

            cart.splice(index, 1);
            saveCart();

        });

        actionSection.appendChild(subtotalLabel);
        actionSection.appendChild(subtotalDisplay);
        actionSection.appendChild(removeButton);

        // ASSEMBLE PRODUCT CARD

        itemDiv.appendChild(imageContainer);
        itemDiv.appendChild(details);
        itemDiv.appendChild(quantitySection);
        itemDiv.appendChild(actionSection);

        cartItems.appendChild(itemDiv);

    });

}


// Load saved cart when page opens
updateCartCount();
displayCart();

/* GREENBRO AGRO HOMEPAGE SLIDER */

const slides = document.querySelectorAll(".hero-slide");
const dots = document.querySelectorAll(".slider-dot");
const nextButton = document.querySelector(".next-slide");
const prevButton = document.querySelector(".prev-slide");

if (slides.length > 0) {
    let currentSlide = 0;
    let slideTimer;

    function showSlide(index) {
        slides[currentSlide].classList.remove("active");
        dots[currentSlide].classList.remove("active");

        currentSlide = (index + slides.length) % slides.length;

        slides[currentSlide].classList.add("active");
        dots[currentSlide].classList.add("active");
    }

    function nextSlide() {
        showSlide(currentSlide + 1);
    }

    function previousSlide() {
        showSlide(currentSlide - 1);
    }

    function startSlider() {
        clearInterval(slideTimer);
        slideTimer = setInterval(nextSlide, 5000);
    }

    nextButton.addEventListener("click", function() {
        nextSlide();
        startSlider();
    });

    prevButton.addEventListener("click", function() {
        previousSlide();
        startSlider();
    });

    dots.forEach(function(dot, index) {
        dot.addEventListener("click", function() {
            showSlide(index);
            startSlider();
        });
    });

    startSlider();
}
