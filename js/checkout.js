const checkoutItems = document.getElementById("checkout-items");
const checkoutTotal = document.getElementById("checkout-total");
const checkoutStatus = document.getElementById("checkout-status");
const checkoutForm = document.getElementById("checkout-form");
const checkoutMessage = document.getElementById("checkout-message");
const placeOrderButton = document.getElementById("place-order-button");
const checkoutSuccess = document.getElementById("checkout-success");
const successOrderNumber = document.getElementById("success-order-number");

function readStoredArray(key) {
    const stored = localStorage.getItem(key);
    if (!stored) return [];

    const value = JSON.parse(stored);
    if (!Array.isArray(value)) {
        throw new Error("De opgeslagen bestelgegevens zijn ongeldig.");
    }
    return value;
}

let cart;
try {
    cart = readStoredArray("yummyCart");
} catch (error) {
    cart = [];
    checkoutMessage.textContent = `Winkelmandje kon niet worden geladen: ${error.message}`;
}

function formatPrice(price) {
    return Number(price).toLocaleString("nl-NL", {
        style: "currency",
        currency: "EUR"
    });
}

function renderOrderSummary() {
    checkoutItems.replaceChildren();

    let total = 0;
    cart.forEach(item => {
        const row = document.createElement("div");
        row.className = "checkout-item";
        const description = document.createElement("span");
        description.textContent = `${item.quantity}x ${item.name}`;
        const price = document.createElement("strong");
        price.textContent = formatPrice(item.price * item.quantity);
        row.append(description, price);
        checkoutItems.append(row);
        total += item.price * item.quantity;
    });

    checkoutTotal.textContent = formatPrice(total);
    if (cart.length === 0) {
        checkoutStatus.textContent = "Je winkelmandje is leeg. Ga terug naar het menu om iets te bestellen.";
        placeOrderButton.disabled = true;
    }
}

async function updateOpeningStatus() {
    if (cart.length === 0) return;

    try {
        await window.YummyBusinessHours.loadHolidayCalendar();
        const now = new Date();
        const schedule = window.YummyBusinessHours.getScheduleForDate(now);
        const isOpen = window.YummyBusinessHours.isOpenAt(now);
        checkoutStatus.textContent = isOpen
            ? "We zijn open! Je kunt nu bestellen."
            : schedule.pending
                ? `Vandaag is ${schedule.name}. Bestellen is niet mogelijk totdat de eigenaar de openingstijden instelt.`
                : schedule.reason
                    ? `${schedule.reason} Bestellen is niet mogelijk.`
                    : "We zijn momenteel gesloten. Bestellen is niet mogelijk.";
        placeOrderButton.disabled = !isOpen;
    } catch (error) {
        checkoutStatus.textContent = `Openingstijden controleren is niet gelukt: ${error.message}`;
        placeOrderButton.disabled = true;
    }
}

renderOrderSummary();
updateOpeningStatus();
setInterval(updateOpeningStatus, 60000);

let isSubmitting = false;
checkoutForm.addEventListener("submit", async event => {
    event.preventDefault();
    checkoutMessage.textContent = "";

    if (!cart.length) {
        checkoutMessage.textContent = "Je winkelmandje is leeg.";
        return;
    }

    if (isSubmitting) return;
    isSubmitting = true;
    placeOrderButton.disabled = true;

    try {
        await window.YummyBusinessHours.loadHolidayCalendar();
        const now = new Date();
        const schedule = window.YummyBusinessHours.getScheduleForDate(now);
        if (!window.YummyBusinessHours.isOpenAt(now)) {
            checkoutMessage.textContent = schedule.pending
                ? `${schedule.name}: bestellen kan pas nadat de eigenaar de openingstijden heeft ingesteld.`
                : schedule.reason
                    ? `${schedule.reason} Bestellen is niet mogelijk.`
                    : "Bestellen kan alleen tijdens openingstijden.";
            return;
        }

        const availability = window.YummyInventory.getCartAvailability(cart);
        if (availability.soldOutIngredients.length) {
            checkoutMessage.textContent =
                `Bestellen niet mogelijk. Uitverkocht: ${availability.soldOutIngredients.join(", ")}.`;
            return;
        }

        const orders = readStoredArray("yummyOrders");
        const formData = new FormData(checkoutForm);
        const newOrder = {
            id: Date.now(),
            customer: localStorage.getItem("role") === "customer"
                ? localStorage.getItem("username")
                : null,
            customerDetails: {
                name: formData.get("name").trim(),
                email: formData.get("email").trim(),
                phone: formData.get("phone").trim()
            },
            deliveryAddress: {
                street: formData.get("street").trim(),
                houseNumber: formData.get("houseNumber").trim(),
                postalCode: formData.get("postalCode").trim(),
                city: formData.get("city").trim(),
                addition: formData.get("addition").trim()
            },
            products: window.YummyInventory.snapshotProducts(cart, availability),
            total: cart.reduce((sum, item) => sum + item.price * item.quantity, 0),
            status: "Nieuw",
            date: now.toLocaleString("nl-NL"),
            createdAt: now.toISOString()
        };

        orders.push(newOrder);
        localStorage.setItem("yummyOrders", JSON.stringify(orders));
        localStorage.setItem("yummyCart", JSON.stringify([]));

        successOrderNumber.textContent = `Je bestelnummer is #${newOrder.id}.`;
        checkoutForm.hidden = true;
        checkoutSuccess.hidden = false;
        cart = [];
        renderOrderSummary();
    } catch (error) {
        checkoutMessage.textContent = `Bestellen is niet gelukt: ${error.message}`;
    } finally {
        isSubmitting = false;
        updateOpeningStatus();
    }
});

window.addEventListener("storage", event => {
    if (["yummyBusinessHours", "yummyHolidayCalendar"].includes(event.key)) {
        updateOpeningStatus();
    }
});
