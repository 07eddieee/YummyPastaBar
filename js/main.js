const openingHours = {
    0: null,
    1: { open: "12:00", close: "22:00" },
    2: { open: "12:00", close: "22:00" },
    3: { open: "12:00", close: "22:00" },
    4: { open: "12:00", close: "22:00" },
    5: { open: "12:00", close: "22:00" },
    6: { open: "14:00", close: "23:00" }
};

function isRestaurantOpen() {
    const now = new Date();
    const hours = openingHours[now.getDay()];

    if (!hours) return false;

    const currentTime = now.getHours() * 60 + now.getMinutes();

    const [openHour, openMinute] = hours.open.split(":").map(Number);
    const [closeHour, closeMinute] = hours.close.split(":").map(Number);

    const openTime = openHour * 60 + openMinute;
    const closeTime = closeHour * 60 + closeMinute;

    return currentTime >= openTime && currentTime < closeTime;
}

function updateOpeningStatus() {
    const status = document.getElementById("opening-status");
    const checkoutButton = document.getElementById("checkout-button");

    if (!status || !checkoutButton) return;

    if (isRestaurantOpen()) {
        status.textContent = "We zijn open! Je kunt nu bestellen.";
        status.classList.remove("closed");
        status.classList.add("open");

        checkoutButton.disabled = false;
        checkoutButton.textContent = "Bestelling plaatsen";
    } else {
        status.textContent = "We zijn momenteel gesloten. Bestellen is niet mogelijk.";
        status.classList.remove("open");
        status.classList.add("closed");

        checkoutButton.disabled = true;
        checkoutButton.textContent = "Momenteel gesloten";
    }
}

updateOpeningStatus();
setInterval(updateOpeningStatus, 60000);

let cart = JSON.parse(localStorage.getItem("yummyCart")) || [];

const cartItems = document.getElementById("cart-items");
const cartTotal = document.getElementById("cart-total");
const clearCartButton = document.getElementById("clear-cart");
const menuMessage = document.getElementById("menu-message");

function formatPrice(price) {
    return price.toLocaleString("nl-NL", {
        style: "currency",
        currency: "EUR"
    });
}

function saveCart() {
    localStorage.setItem("yummyCart", JSON.stringify(cart));
}

document.querySelectorAll(".add-button").forEach(button => {

    button.addEventListener("click", function () {

        const name = this.dataset.food;
        const price = Number(this.dataset.price);

        const existingItem = cart.find(item => item.name === name);

        if (existingItem) {

            existingItem.quantity++;

        } else {

            cart.push({
                name: name,
                price: price,
                quantity: 1
            });

        }

        saveCart();
        renderCart();

        menuMessage.textContent =
            name + " is toegevoegd aan je winkelmandje!";

    });

});

function renderCart() {

    cartItems.innerHTML = "";

    if (cart.length === 0) {

        cartItems.innerHTML = "<p>Je winkelmandje is nog leeg.</p>";

    }

    let total = 0;

    cart.forEach(item => {

        total += item.price * item.quantity;

        const itemElement = document.createElement("div");
        itemElement.classList.add("cart-item");

        const info = document.createElement("div");

        const name = document.createElement("strong");
        name.textContent = item.name;

        const price = document.createElement("p");
        price.textContent =
            formatPrice(item.price) + " per stuk";

        info.appendChild(name);
        info.appendChild(price);

        const actions = document.createElement("div");
        actions.classList.add("cart-actions");

        const decreaseButton = document.createElement("button");
        decreaseButton.textContent = "-";
        decreaseButton.type = "button";

        decreaseButton.addEventListener("click", () => {
            changeQuantity(item.name, -1);
        });

        const quantity = document.createElement("span");
        quantity.textContent = item.quantity;

        const increaseButton = document.createElement("button");
        increaseButton.textContent = "+";
        increaseButton.type = "button";

        increaseButton.addEventListener("click", () => {
            changeQuantity(item.name, 1);
        });

        actions.append(
            decreaseButton,
            quantity,
            increaseButton
        );

        itemElement.append(info, actions);

        cartItems.appendChild(itemElement);

    });

    cartTotal.textContent = formatPrice(total);

}

function changeQuantity(name, amount) {

    const item = cart.find(product => product.name === name);

    if (!item) return;

    item.quantity += amount;

    if (item.quantity <= 0) {

        cart = cart.filter(product => product.name !== name);

    }

    saveCart();
    renderCart();

}

clearCartButton.addEventListener("click", function () {

    cart = [];

    saveCart();
    renderCart();

    menuMessage.textContent =
        "Je winkelmandje is geleegd.";

});

renderCart();

const checkoutButton = document.getElementById("checkout-button");
const orderMessage = document.getElementById("order-message");

checkoutButton.addEventListener("click", function () {

    if (cart.length === 0) {
        orderMessage.textContent = "Je winkelmandje is leeg!";
        return;
    }

    let orders = JSON.parse(localStorage.getItem("yummyOrders")) || [];

    const newOrder = {
        id: Date.now(),
        products: cart,
        total: cart.reduce((sum, item) => {
            return sum + item.price * item.quantity;
        }, 0),
        status: "Nieuw",
        date: new Date().toLocaleString("nl-NL")
    };

    orders.push(newOrder);

    localStorage.setItem("yummyOrders", JSON.stringify(orders));

    cart = [];

    saveCart();
    renderCart();

    orderMessage.textContent =
        "Je bestelling is succesvol geplaatst!";

});
