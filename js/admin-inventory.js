let barcodeStream = null;
let barcodeScanTimer = null;

function stopBarcodeScan() {
    if (barcodeScanTimer) {
        clearInterval(barcodeScanTimer);
        barcodeScanTimer = null;
    }

    if (barcodeStream) {
        barcodeStream.getTracks().forEach(track => track.stop());
        barcodeStream = null;
    }
}

function inventoryMessage(container, message, isError) {
    container.textContent = message;
    container.className = isError ? "inventory-message error-message" : "inventory-message";
}

function createInventoryTable(container, inventory) {
    container.innerHTML = "";

    if (!inventory.length) {
        container.textContent = "Er zijn nog geen ingrediënten toegevoegd.";
        return;
    }

    const table = document.createElement("table");
    table.className = "inventory-table";
    const head = document.createElement("thead");
    const headerRow = document.createElement("tr");
    ["Ingrediënt", "Streepjescode", "Voorraad", "Levering toevoegen"].forEach(label => {
        const cell = document.createElement("th");
        cell.textContent = label;
        headerRow.append(cell);
    });
    head.append(headerRow);
    table.append(head);

    const body = document.createElement("tbody");
    inventory.forEach(ingredient => {
        const row = document.createElement("tr");
        const name = document.createElement("td");
        name.textContent = ingredient.name;
        const barcode = document.createElement("td");
        barcode.textContent = ingredient.barcode || "—";
        const quantity = document.createElement("td");
        quantity.textContent = ingredient.quantity;
        const delivery = document.createElement("td");
        const form = document.createElement("form");
        form.className = "stock-add-form";

        const input = document.createElement("input");
        input.type = "number";
        input.min = "1";
        input.step = "1";
        input.required = true;
        input.setAttribute("aria-label", "Aantal " + ingredient.name + " toevoegen");

        const button = document.createElement("button");
        button.type = "submit";
        button.className = "order-button";
        button.textContent = "Voorraad aanvullen";

        form.append(input, button);
        form.addEventListener("submit", event => {
            event.preventDefault();
            const amount = Number(input.value);
            if (!Number.isSafeInteger(amount) || amount < 1) return;

            try {
                const current = window.YummyInventory.getInventory();
                const item = current.find(entry => entry.id === ingredient.id);
                if (!item) throw new Error("Ingrediënt niet gevonden.");
                item.quantity = Number(item.quantity) + amount;
                window.YummyInventory.saveInventory(current);
                renderInventoryManager();
            } catch (error) {
                inventoryMessage(document.getElementById("inventory-message"), error.message, true);
            }
        });

        delivery.append(form);
        row.append(name, barcode, quantity, delivery);
        body.append(row);
    });
    table.append(body);
    container.append(table);
}

function createRecipeCard(container, menuName, inventory, recipes) {
    const card = document.createElement("section");
    card.className = "recipe-card";
    const heading = document.createElement("h4");
    heading.textContent = menuName;
    card.append(heading);

    const items = recipes[menuName] || [];
    if (!items.length) {
        const empty = document.createElement("p");
        empty.textContent = "Nog geen ingrediënten ingesteld; voorraad wordt voor dit gerecht niet gecontroleerd.";
        card.append(empty);
    }

    items.forEach((recipeItem, index) => {
        const row = document.createElement("div");
        row.className = "recipe-row";
        const ingredient = inventory.find(item => item.id === recipeItem.ingredientId);
        const label = document.createElement("span");
        label.textContent = `${ingredient ? ingredient.name : recipeItem.name} — ${recipeItem.quantity} per gerecht`;

        const behavior = document.createElement("select");
        behavior.setAttribute("aria-label", `Wat doen als ${ingredient ? ingredient.name : recipeItem.name} op is?`);
        [
            ["whole", "Hele gerecht uitverkocht"],
            ["omit", "Gerecht verkopen zonder ingrediënt"]
        ].forEach(([value, text]) => {
            const option = document.createElement("option");
            option.value = value;
            option.textContent = text;
            behavior.append(option);
        });
        behavior.value = recipeItem.soldOutBehavior || "whole";
        behavior.addEventListener("change", () => {
            try {
                const current = window.YummyInventory.getRecipes();
                current[menuName][index].soldOutBehavior = behavior.value;
                window.YummyInventory.saveRecipes(current);
            } catch (error) {
                inventoryMessage(document.getElementById("inventory-message"), error.message, true);
            }
        });

        const remove = document.createElement("button");
        remove.type = "button";
        remove.className = "remove-recipe-button";
        remove.textContent = "Verwijderen";
        remove.addEventListener("click", () => {
            try {
                const current = window.YummyInventory.getRecipes();
                current[menuName].splice(index, 1);
                window.YummyInventory.saveRecipes(current);
                renderInventoryManager();
            } catch (error) {
                inventoryMessage(document.getElementById("inventory-message"), error.message, true);
            }
        });

        row.append(label, behavior, remove);
        card.append(row);
    });

    const addForm = document.createElement("form");
    addForm.className = "recipe-add-form";
    const ingredientSelect = document.createElement("select");
    ingredientSelect.required = true;
    ingredientSelect.setAttribute("aria-label", `Ingrediënt voor ${menuName}`);
    const placeholder = document.createElement("option");
    placeholder.value = "";
    placeholder.textContent = "Kies ingrediënt";
    ingredientSelect.append(placeholder);

    const existingIds = new Set(items.map(item => item.ingredientId));
    inventory.filter(item => !existingIds.has(item.id)).forEach(item => {
        const option = document.createElement("option");
        option.value = item.id;
        option.textContent = item.name;
        ingredientSelect.append(option);
    });

    const amount = document.createElement("input");
    amount.type = "number";
    amount.min = "1";
    amount.step = "1";
    amount.value = "1";
    amount.required = true;
    amount.setAttribute("aria-label", `Hoeveelheid ingrediënt voor ${menuName}`);

    const addButton = document.createElement("button");
    addButton.type = "submit";
    addButton.className = "order-button";
    addButton.textContent = "Ingrediënt toevoegen";
    addButton.disabled = inventorySelectHasNoChoices(ingredientSelect);
    addForm.append(ingredientSelect, amount, addButton);

    addForm.addEventListener("submit", event => {
        event.preventDefault();
        const quantity = Number(amount.value);
        if (!Number.isSafeInteger(quantity) || quantity < 1) return;

        try {
            const currentInventory = window.YummyInventory.getInventory();
            const selected = currentInventory.find(item => item.id === ingredientSelect.value);
            if (!selected) throw new Error("Kies een bestaand ingrediënt.");

            const currentRecipes = window.YummyInventory.getRecipes();
            currentRecipes[menuName] = currentRecipes[menuName] || [];
            currentRecipes[menuName].push({
                ingredientId: selected.id,
                name: selected.name,
                quantity,
                soldOutBehavior: "whole"
            });
            window.YummyInventory.saveRecipes(currentRecipes);
            renderInventoryManager();
        } catch (error) {
            inventoryMessage(document.getElementById("inventory-message"), error.message, true);
        }
    });

    card.append(addForm);
    container.append(card);
}

function inventorySelectHasNoChoices(select) {
    return select.options.length < 2;
}

async function lookupBarcode(barcodeInput, nameInput, message) {
    const barcode = barcodeInput.value.trim();
    if (!/^\d{8,14}$/.test(barcode)) {
        inventoryMessage(message, "Vul een barcode van 8 tot 14 cijfers in.", true);
        return;
    }

    inventoryMessage(message, "Product wordt opgezocht...", false);

    try {
        const response = await fetch(
            `https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(barcode)}.json?fields=product_name,product_name_nl,brands`
        );
        if (!response.ok) throw new Error("De productendienst is tijdelijk niet bereikbaar.");

        const result = await response.json();
        const product = result.product;
        const name = product && (product.product_name_nl || product.product_name);
        if (result.status !== 1 || !name) {
            inventoryMessage(message, "Product niet gevonden. Vul de naam zelf in.", true);
            return;
        }

        nameInput.value = name.trim();
        inventoryMessage(message, "Product gevonden. Controleer de naam en vul de voorraad in.", false);
    } catch (error) {
        inventoryMessage(message, `${error.message} Vul de naam zelf in.`, true);
    }
}

async function startBarcodeScan(video, barcodeInput, nameInput, message, scanButton) {
    if (!("BarcodeDetector" in window) || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        inventoryMessage(message, "Deze browser ondersteunt geen camera-barcode lezen. Typ de barcode handmatig in.", true);
        return;
    }

    try {
        const detector = new BarcodeDetector({ formats: ["ean_13", "ean_8", "upc_a", "upc_e"] });
        barcodeStream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: { ideal: "environment" } }
        });
        video.srcObject = barcodeStream;
        video.hidden = false;
        await video.play();
        scanButton.textContent = "Camera stoppen";
        inventoryMessage(message, "Richt de camera op de barcode.", false);

        let detecting = false;
        barcodeScanTimer = setInterval(async () => {
            if (detecting || !barcodeStream) return;
            detecting = true;

            try {
                const codes = await detector.detect(video);
                if (codes.length) {
                    barcodeInput.value = codes[0].rawValue;
                    stopBarcodeScan();
                    video.hidden = true;
                    scanButton.textContent = "Scan met camera";
                    await lookupBarcode(barcodeInput, nameInput, message);
                }
            } catch (error) {
                stopBarcodeScan();
                video.hidden = true;
                scanButton.textContent = "Scan met camera";
                inventoryMessage(message, `Barcode scannen is mislukt: ${error.message}`, true);
            } finally {
                detecting = false;
            }
        }, 300);
    } catch (error) {
        stopBarcodeScan();
        video.hidden = true;
        scanButton.textContent = "Scan met camera";
        inventoryMessage(message, `Camera openen is mislukt: ${error.message}`, true);
    }
}

function renderInventoryManager() {
    const container = document.getElementById("inventory-manager");
    if (!container) return;

    stopBarcodeScan();
    container.innerHTML = `
        <div class="inventory-layout">
            <section class="inventory-panel">
                <h3>Ingrediënt toevoegen</h3>
                <form id="ingredient-form" class="inventory-form">
                    <label for="ingredient-barcode">Streepjescode (optioneel)</label>
                    <div class="barcode-controls">
                        <input id="ingredient-barcode" inputmode="numeric" autocomplete="off" placeholder="Bijvoorbeeld 8712345678901">
                        <button type="button" id="lookup-barcode">Productnaam zoeken</button>
                        <button type="button" id="scan-barcode">Scan met camera</button>
                    </div>
                    <p class="inventory-help">Productnamen via <a href="https://openfoodfacts.github.io/openfoodfacts-server/api/" target="_blank" rel="noopener noreferrer">Open Food Facts API</a>. Niet gevonden? Vul de naam zelf in.</p>
                    <video id="barcode-video" playsinline hidden></video>
                    <label for="ingredient-name">Naam ingrediënt</label>
                    <input id="ingredient-name" required placeholder="Bijvoorbeeld tomaten">
                    <label for="ingredient-quantity">Aantal op voorraad</label>
                    <input id="ingredient-quantity" type="number" min="0" step="1" value="0" required>
                    <button class="order-button" type="submit">Ingrediënt opslaan</button>
                    <p id="inventory-message" class="inventory-message" aria-live="polite"></p>
                </form>
            </section>
            <section class="inventory-panel">
                <h3>Voorraad</h3>
                <div id="inventory-list"></div>
            </section>
        </div>
        <section class="inventory-panel recipe-manager">
            <h3>Menubeheer</h3>
            <p>Kies per gerecht de ingrediënten en bepaal wat er gebeurt als een ingrediënt op is.</p>
            <div id="recipe-list" class="recipe-list"></div>
        </section>`;

    const message = document.getElementById("inventory-message");
    try {
        const inventory = window.YummyInventory.getInventory();
        const recipes = window.YummyInventory.getRecipes();
        createInventoryTable(document.getElementById("inventory-list"), inventory);
        window.YummyInventory.menuItems.forEach(menuName => {
            createRecipeCard(document.getElementById("recipe-list"), menuName, inventory, recipes);
        });

        const barcodeInput = document.getElementById("ingredient-barcode");
        const nameInput = document.getElementById("ingredient-name");
        const video = document.getElementById("barcode-video");
        const scanButton = document.getElementById("scan-barcode");

        document.getElementById("lookup-barcode").addEventListener("click", () => {
            lookupBarcode(barcodeInput, nameInput, message);
        });

        scanButton.addEventListener("click", () => {
            if (barcodeStream) {
                stopBarcodeScan();
                video.hidden = true;
                scanButton.textContent = "Scan met camera";
            } else {
                startBarcodeScan(video, barcodeInput, nameInput, message, scanButton);
            }
        });

        document.getElementById("ingredient-form").addEventListener("submit", event => {
            event.preventDefault();
            const name = nameInput.value.trim();
            const barcode = barcodeInput.value.trim();
            const quantity = Number(document.getElementById("ingredient-quantity").value);
            if (!name || !Number.isSafeInteger(quantity) || quantity < 0) {
                inventoryMessage(message, "Vul een naam en een geldig aantal in.", true);
                return;
            }
            if (barcode && !/^\d{8,14}$/.test(barcode)) {
                inventoryMessage(message, "Vul een barcode van 8 tot 14 cijfers in.", true);
                return;
            }

            try {
                const current = window.YummyInventory.getInventory();
                const existing = barcode && current.find(item => item.barcode === barcode);
                if (existing) {
                    existing.quantity = Number(existing.quantity) + quantity;
                    if (!existing.name) existing.name = name;
                } else {
                    current.push({
                        id: "ingredient-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8),
                        name,
                        barcode,
                        quantity
                    });
                }

                window.YummyInventory.saveInventory(current);
                renderInventoryManager();
            } catch (error) {
                inventoryMessage(message, `Ingrediënt opslaan is mislukt: ${error.message}`, true);
            }
        });
    } catch (error) {
        inventoryMessage(message, `Voorraad laden is mislukt: ${error.message}`, true);
    }
}

window.renderInventoryManager = renderInventoryManager;
window.addEventListener("beforeunload", stopBarcodeScan);
window.addEventListener("storage", event => {
    if (["yummyInventory", "yummyRecipes"].includes(event.key)) {
        renderInventoryManager();
    }
});
