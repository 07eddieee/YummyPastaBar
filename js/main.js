let holidayCalendarReady = false;
let holidayCalendarError = null;

function updateOpeningStatus() {
    const status = document.getElementById("opening-status");
    const checkoutButton = document.getElementById("checkout-button");

    if (!status || !checkoutButton) return;

    if (!holidayCalendarReady) {
        status.textContent = holidayCalendarError
            ? `Feestdagen ophalen is niet gelukt: ${holidayCalendarError.message}`
            : "Openingstijden en feestdagen controleren...";
        status.classList.remove("open");
        status.classList.add("closed");
        checkoutButton.disabled = true;
        checkoutButton.textContent = "Openingstijden controleren";
        return;
    }

    try {
        const now = new Date();
        const schedule = window.YummyBusinessHours.getScheduleForDate(now);
        if (window.YummyBusinessHours.isOpenAt(now)) {
            status.textContent = "We zijn open! Je kunt nu bestellen.";
            status.classList.remove("closed");
            status.classList.add("open");

            checkoutButton.disabled = false;
            checkoutButton.textContent = "Bestelling plaatsen";
        } else {
            status.textContent = schedule.pending
                ? `Vandaag is ${schedule.name}. De eigenaar heeft de openingstijden nog niet ingesteld; bestellen is niet mogelijk.`
                : schedule.reason
                    ? `${schedule.reason} Bestellen is niet mogelijk.`
                    : "We zijn momenteel gesloten. Bestellen is niet mogelijk.";
            status.classList.remove("open");
            status.classList.add("closed");

            checkoutButton.disabled = true;
            checkoutButton.textContent = "Momenteel gesloten";
        }
    } catch (error) {
        status.textContent = `Openingstijden controleren is niet gelukt: ${error.message}`;
        status.classList.remove("open");
        status.classList.add("closed");
        checkoutButton.disabled = true;
        checkoutButton.textContent = "Openingstijden niet beschikbaar";
    }
}

window.YummyBusinessHours.loadHolidayCalendar().then(() => {
    holidayCalendarReady = true;
    holidayCalendarError = null;
    updateOpeningStatus();
}).catch(error => {
    holidayCalendarError = error;
    updateOpeningStatus();
});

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

function refreshMenuAvailability() {
    document.querySelectorAll(".food-card").forEach(card => {
        const button = card.querySelector(".add-button");
        const details = card.querySelector(".food-info");
        let status = details.querySelector(".stock-status");
        if (!status) {
            status = document.createElement("p");
            status.className = "stock-status";
            details.insertBefore(status, details.querySelector(".food-bottom"));
        }

        try {
            const availability = window.YummyInventory.getCartAvailability([
                { name: button.dataset.food, quantity: 1 }
            ]);
            button.disabled = availability.soldOutIngredients.length > 0;
            status.textContent = button.disabled
                ? `Uitverkocht: ${availability.soldOutIngredients.join(", ")}`
                : availability.unavailableIngredients.length
                    ? `${availability.unavailableIngredients.join(", ")} uitverkocht`
                    : "";
        } catch (error) {
            button.disabled = true;
            status.textContent = `Voorraad niet beschikbaar: ${error.message}`;
        }
    });
}

function saveCart() {
    localStorage.setItem("yummyCart", JSON.stringify(cart));
}

refreshMenuAvailability();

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

    try {
        if (!window.YummyBusinessHours.isOpenAt(new Date())) {
            orderMessage.textContent = "Bestellen kan alleen tijdens openingstijden.";
            updateOpeningStatus();
            return;
        }
    } catch (error) {
        orderMessage.textContent = `Openingstijden controleren is niet gelukt: ${error.message}`;
        updateOpeningStatus();
        return;
    }

    let availability;
    try {
        availability = window.YummyInventory.getCartAvailability(cart);
    } catch (error) {
        orderMessage.textContent = `Bestellen is niet gelukt: ${error.message}`;
        return;
    }

    if (availability.soldOutIngredients.length) {
        orderMessage.textContent =
            `Bestellen niet mogelijk. Uitverkocht: ${availability.soldOutIngredients.join(", ")}.`;
        refreshMenuAvailability();
        return;
    }

    window.location.href = "checkout.html";

});

window.addEventListener("storage", event => {
    if (["yummyInventory", "yummyRecipes"].includes(event.key)) {
        refreshMenuAvailability();
    }
    if (event.key === "yummyBusinessHours") {
        updateOpeningStatus();
    }
    if (event.key === "yummyHolidayCalendar") {
        holidayCalendarReady = true;
        holidayCalendarError = null;
        updateOpeningStatus();
    }
});
