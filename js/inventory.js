(function() {
    const inventoryKey = "yummyInventory";
    const recipesKey = "yummyRecipes";
    const menuItems = [
        "Spaghetti Carbonara",
        "Penne Arrabbiata",
        "Pasta Pesto"
    ];

    function readArray(key) {
        const value = localStorage.getItem(key);
        if (!value) return [];

        const parsed = JSON.parse(value);
        if (!Array.isArray(parsed)) {
            throw new Error("Ongeldige voorraadgegevens.");
        }

        return parsed;
    }

    function readRecipes() {
        const value = localStorage.getItem(recipesKey);
        if (!value) return {};

        const parsed = JSON.parse(value);
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
            throw new Error("Ongeldige receptgegevens.");
        }

        return parsed;
    }

    function getInventory() {
        return readArray(inventoryKey);
    }

    function saveInventory(inventory) {
        localStorage.setItem(inventoryKey, JSON.stringify(inventory));
    }

    function getRecipes() {
        return readRecipes();
    }

    function saveRecipes(recipes) {
        localStorage.setItem(recipesKey, JSON.stringify(recipes));
    }

    function getCartAvailability(products) {
        const inventory = getInventory();
        const recipes = getRecipes();
        const requirements = new Map();
        const unavailableIds = new Set();

        products.forEach(product => {
            (recipes[product.name] || []).forEach(recipeItem => {
                const ingredient = inventory.find(item => item.id === recipeItem.ingredientId);
                const required = Number(recipeItem.quantity) * Number(product.quantity);
                const requirement = requirements.get(recipeItem.ingredientId) || {
                    ingredientId: recipeItem.ingredientId,
                    name: ingredient ? ingredient.name : "Onbekend ingrediënt",
                    required: 0,
                    available: ingredient ? Number(ingredient.quantity) : 0,
                    behaviors: []
                };

                requirement.required += required;
                requirement.behaviors.push(recipeItem.soldOutBehavior || "whole");
                requirements.set(recipeItem.ingredientId, requirement);
            });
        });

        const soldOutIngredients = [];
        const unavailableIngredients = [];

        requirements.forEach(requirement => {
            if (requirement.available >= requirement.required) return;

            if (requirement.behaviors.some(behavior => behavior !== "omit")) {
                soldOutIngredients.push(requirement.name);
            } else {
                unavailableIngredients.push(requirement.name);
                unavailableIds.add(requirement.ingredientId);
            }
        });

        return {
            soldOutIngredients,
            unavailableIngredients,
            unavailableIds
        };
    }

    function snapshotProducts(products, availability) {
        const recipes = getRecipes();

        return products.map(product => ({
            ...product,
            recipeSnapshot: (recipes[product.name] || []).map(recipeItem => ({
                ingredientId: recipeItem.ingredientId,
                name: recipeItem.name,
                quantity: Number(recipeItem.quantity) * Number(product.quantity),
                soldOutBehavior: recipeItem.soldOutBehavior || "whole",
                unavailable: availability.unavailableIds.has(recipeItem.ingredientId)
            }))
        }));
    }

    function deductOrder(order) {
        const inventory = getInventory();
        const recipes = getRecipes();
        const requirements = new Map();

        order.products.forEach(product => {
            const recipe = Array.isArray(product.recipeSnapshot)
                ? product.recipeSnapshot
                : (recipes[product.name] || []).map(recipeItem => ({
                    ingredientId: recipeItem.ingredientId,
                    name: recipeItem.name,
                    quantity: Number(recipeItem.quantity) * Number(product.quantity),
                    soldOutBehavior: recipeItem.soldOutBehavior || "whole",
                    unavailable: false
                }));

            recipe.forEach(recipeItem => {
                if (recipeItem.unavailable) return;

                const requirement = requirements.get(recipeItem.ingredientId) || {
                    ingredientId: recipeItem.ingredientId,
                    name: recipeItem.name,
                    quantity: 0
                };
                requirement.quantity += Number(recipeItem.quantity);
                requirements.set(recipeItem.ingredientId, requirement);
            });
        });

        const shortfalls = [];
        requirements.forEach(requirement => {
            const ingredient = inventory.find(item => item.id === requirement.ingredientId);
            if (!ingredient) {
                shortfalls.push(requirement.name);
                return;
            }

            if (Number(ingredient.quantity) < requirement.quantity) {
                shortfalls.push(requirement.name);
            }

            ingredient.quantity = Math.max(0, Number(ingredient.quantity) - requirement.quantity);
        });

        saveInventory(inventory);
        return shortfalls;
    }

    window.YummyInventory = {
        menuItems,
        getInventory,
        saveInventory,
        getRecipes,
        saveRecipes,
        getCartAvailability,
        snapshotProducts,
        deductOrder
    };
})();
