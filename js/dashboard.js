const username = localStorage.getItem("username");
const role = localStorage.getItem("role");
const content = document.getElementById("dashboard-content");
const welcome = document.getElementById("welcome-message");
const description = document.getElementById("role-description");

const days = ["Maandag", "Dinsdag", "Woensdag", "Donderdag", "Vrijdag", "Zaterdag", "Zondag"];

const getData = key => JSON.parse(localStorage.getItem(key)) || [];
const setData = (key, data) => localStorage.setItem(key, JSON.stringify(data));
const text = (tag, value) => {
    const el = document.createElement(tag);
    el.textContent = value;
    return el;
};

function nextWeek() {
    const date = new Date();
    date.setDate(date.getDate() + (date.getDay() === 0 ? 1 : 8 - date.getDay()));
    date.setHours(0, 0, 0, 0);
    return days.map((name, i) => {
        const d = new Date(date);
        d.setDate(date.getDate() + i);
        return { name, date: d };
    });
}

function weekKey() {
    const d = nextWeek()[0].date;
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function button(label, callback) {
    const btn = text("button", label);
    btn.className = "order-button";
    btn.type = "button";
    btn.onclick = callback;
    return btn;
}

function orderCard(order) {
    const card = document.createElement("div");
    card.className = "order-card";
    card.append(text("h3", "Bestelling #" + order.id));
    card.append(text("p", "Datum: " + order.date));
    const list = document.createElement("ul");
    order.products.forEach(p => list.append(text("li", `${p.quantity}x ${p.name}`)));
    card.append(list, text("p", "Totaal: €" + Number(order.total).toFixed(2)));
    return card;
}

function updateStatus(id, status) {
    const orders = getData("yummyOrders");
    const order = orders.find(o => o.id === id);
    if (order) {
        order.status = status;
        setData("yummyOrders", orders);
    }
}

function renderOrders(type) {
    const container = document.getElementById(type + "-orders");
    if (!container) return;
    container.innerHTML = "";
    let orders = getData("yummyOrders");

    if (type === "customer") orders = orders.filter(o => o.customer === username);
    if (type === "kitchen") orders = orders.filter(o => ["Nieuw", "In bereiding"].includes(o.status));
    if (type === "delivery") orders = orders.filter(o => ["Klaar", "Onderweg"].includes(o.status));

    if (!orders.length) {
        container.textContent = "Er zijn momenteel geen bestellingen.";
        return;
    }

    orders.forEach(order => {
        const card = orderCard(order);
        card.append(text("p", "Status: " + order.status));

        if (type === "kitchen" && order.status === "Nieuw")
            card.append(button("Start bereiding", () => {
                updateStatus(order.id, "In bereiding");
                renderOrders(type);
            }));

        if (type === "kitchen" && order.status === "In bereiding")
            card.append(button("Bestelling is klaar", () => {
                updateStatus(order.id, "Klaar");
                renderOrders(type);
            }));

        if (type === "delivery" && order.status === "Klaar")
            card.append(button("Start bezorging", () => {
                updateStatus(order.id, "Onderweg");
                renderOrders(type);
            }));

        if (type === "delivery" && order.status === "Onderweg")
            card.append(button("Bestelling bezorgd", () => {
                updateStatus(order.id, "Bezorgd");
                renderOrders(type);
            }));

        container.append(card);
    });
}

function renderAdmin() {
    const orders = getData("yummyOrders");
    const stats = document.getElementById("admin-statistics");
    const container = document.getElementById("admin-orders");
    if (!stats || !container) return;

    stats.innerHTML = `
        <div class="dashboard-stats">
            <div class="stat-card"><h4>${orders.length}</h4><p>Totaal</p></div>
            <div class="stat-card"><h4>${orders.filter(o => o.status === "Nieuw").length}</h4><p>Nieuw</p></div>
            <div class="stat-card"><h4>${orders.filter(o => o.status === "In bereiding").length}</h4><p>In bereiding</p></div>
            <div class="stat-card"><h4>${orders.filter(o => o.status === "Bezorgd").length}</h4><p>Bezorgd</p></div>
        </div>`;
    container.innerHTML = "<h3>Alle bestellingen</h3>";
    orders.forEach(o => container.append(orderCard(o)));
}

function renderAvailability() {
    const container = document.getElementById("staff-availability");
    if (!container) return;

    const dates = nextWeek();
    const saved = getData("yummyAvailability").find(a => a.username === username && a.weekStart === weekKey());
    const fixed = getData("yummyFixedUnavailability").find(a => a.username === username);
    const fixedDays = fixed?.days || [];

    container.innerHTML = `
        <div class="availability-card">
            <h3>Mijn beschikbaarheid</h3>
            <p>Geef verplicht aan wanneer je volgende week kunt werken.</p>
            <form id="availability-form">
                <div id="availability-days"></div>
                <hr>
                <h4>Vaste dagen waarop je nooit kunt</h4>
                <div id="fixed-days"></div>
                <label for="fixed-reason">Reden (bijvoorbeeld school of sport)</label>
                <input id="fixed-reason" placeholder="Reden" value="${fixed?.reason || ""}">
                <button class="order-button" type="submit">Beschikbaarheid doorgeven</button>
                <p id="availability-message"></p>
            </form>
        </div>`;

    const dayBox = document.getElementById("availability-days");
    const fixedBox = document.getElementById("fixed-days");

    dates.forEach((day, i) => {
        const row = document.createElement("div");
        row.className = "availability-row";
        row.innerHTML = `
            <div class="availability-day"><strong>${day.name}</strong><small>${day.date.toLocaleDateString("nl-NL")}</small></div>
            <select class="choice" required>
                <option value="">Maak een keuze</option>
                <option value="yes">Ik kan werken</option>
                <option value="no">Ik kan niet werken</option>
            </select>
            <div class="availability-times">
                <input type="time" class="start">
                <span>tot</span>
                <input type="time" class="end">
            </div>`;

        const choice = row.querySelector(".choice");
        const start = row.querySelector(".start");
        const end = row.querySelector(".end");
        const old = saved?.days[i];

        if (old) {
            choice.value = old.available ? "yes" : "no";
            start.value = old.start || "";
            end.value = old.end || "";
        }

        if (fixedDays.includes(i)) {
            choice.value = "no";
            choice.disabled = true;
        }

        const update = () => {
            start.disabled = end.disabled = choice.value !== "yes";
            start.required = end.required = choice.value === "yes";
        };

        choice.onchange = update;
        update();
        dayBox.append(row);

        const label = document.createElement("label");
        label.className = "fixed-day-option";
        label.innerHTML = `<input type="checkbox" value="${i}" ${fixedDays.includes(i) ? "checked" : ""}> Iedere ${day.name} kan ik nooit werken`;
        const checkbox = label.querySelector("input");

        checkbox.onchange = () => {
            choice.disabled = checkbox.checked;
            choice.value = checkbox.checked ? "no" : "";
            if (checkbox.checked) start.value = end.value = "";
            update();
        };

        fixedBox.append(label);
    });

    document.getElementById("availability-form").onsubmit = e => {
        e.preventDefault();
        const rows = [...dayBox.querySelectorAll(".availability-row")];
        const availability = [];

        for (const row of rows) {
            const choice = row.querySelector(".choice");
            const start = row.querySelector(".start");
            const end = row.querySelector(".end");

            if (!choice.value || (choice.value === "yes" && (!start.value || !end.value || start.value >= end.value))) {
                alert("Vul alle dagen en geldige tijden in.");
                return;
            }

            availability.push({
                available: choice.value === "yes",
                start: choice.value === "yes" ? start.value : null,
                end: choice.value === "yes" ? end.value : null
            });
        }

        const selected = [...fixedBox.querySelectorAll("input:checked")].map(x => Number(x.value));
        const reason = document.getElementById("fixed-reason").value.trim();

        if (selected.length && !reason) {
            alert("Vul een reden in voor je vaste vrije dagen.");
            return;
        }

        const all = getData("yummyAvailability").filter(a => !(a.username === username && a.weekStart === weekKey()));
        all.push({ username, role, weekStart: weekKey(), days: availability, submittedAt: new Date().toLocaleString("nl-NL") });
        setData("yummyAvailability", all);

        const fixedData = getData("yummyFixedUnavailability").filter(a => a.username !== username);
        if (selected.length) fixedData.push({ username, days: selected, reason });
        setData("yummyFixedUnavailability", fixedData);

        document.getElementById("availability-message").textContent = "Je beschikbaarheid is opgeslagen!";
        renderAdminAvailability();
    };
}

function renderAdminAvailability() {
    const container = document.getElementById("admin-availability");
    if (!container) return;

    container.innerHTML = "";
    const entries = getData("yummyAvailability").filter(a => a.weekStart === weekKey());
    const fixed = getData("yummyFixedUnavailability");

    if (!entries.length) {
        container.textContent = "Nog geen beschikbaarheid doorgegeven.";
        return;
    }

    entries.forEach(a => {
        const card = document.createElement("div");
        card.className = "availability-card";
        card.append(text("h4", `${a.username} (${a.role})`));

        a.days.forEach((d, i) => card.append(text("p", `${days[i]}: ${d.available ? d.start + " tot " + d.end : "Niet beschikbaar"}`)));

        const f = fixed.find(x => x.username === a.username);
        if (f?.days.length) {
            card.append(text("p", "Vaste vrije dagen: " + f.days.map(i => days[i]).join(", ")));
            card.append(text("p", "Reden: " + f.reason));
        }

        card.append(text("small", "Ingediend: " + a.submittedAt));
        container.append(card);
    });
}

if (content) {
    if (!username || !role) {
        location.href = "login.html";
    } else {
        welcome.textContent = "Welkom, " + username + "!";

        const views = {
            customer: ["Je bent ingelogd als klant.", `<h3>Welkom bij Yummy Pasta!</h3><a href="index.html" class="primary-button">Bekijk het menu</a><h3>Mijn bestellingen</h3><div id="customer-orders"></div>`],
            kitchen: ["Je bent ingelogd als keukenmedewerker.", `<h3>Keuken dashboard</h3><div id="staff-availability"></div><h3>Bestellingen</h3><div id="kitchen-orders"></div>`],
            delivery: ["Je bent ingelogd als bezorger.", `<h3>Bezorger dashboard</h3><div id="staff-availability"></div><h3>Bestellingen</h3><div id="delivery-orders"></div>`],
            admin: ["Je bent ingelogd als beheerder.", `<h3>Beheerder dashboard</h3><div id="admin-statistics"></div><div id="admin-orders"></div><h3>Beschikbaarheid medewerkers</h3><div id="admin-availability"></div>`]
        };

        if (!views[role]) {
            localStorage.removeItem("username");
            localStorage.removeItem("role");
            location.href = "login.html";
        } else {
            description.textContent = views[role][0];
            content.innerHTML = views[role][1];

            if (role === "customer") renderOrders("customer");
            if (role === "kitchen" || role === "delivery") {
                renderAvailability();
                renderOrders(role);
            }
            if (role === "admin") {
                renderAdmin();
                renderAdminAvailability();
            }
        }
    }
}

const schedule = document.getElementById("schedule-body");
if (schedule) {
    const employees = [
        ["Mohammed", "Keuken", ["10:00-16:00", "Vrij", "12:00-20:00", "Vrij", "10:00-18:00", "12:00-20:00", "Vrij"]],
        ["Sarah", "Keuken", ["Vrij", "10:00-18:00", "10:00-16:00", "12:00-20:00", "Vrij", "10:00-18:00", "12:00-20:00"]],
        ["Ali", "Bezorger", ["12:00-20:00", "12:00-20:00", "Vrij", "16:00-22:00", "16:00-22:00", "Vrij", "12:00-20:00"]],
        ["Lisa", "Bezorger", ["Vrij", "16:00-22:00", "16:00-22:00", "12:00-20:00", "12:00-20:00", "12:00-20:00", "Vrij"]]
    ];

    employees.forEach(([name, job, shifts]) => {
        const row = document.createElement("tr");
        row.append(text("td", name), text("td", job));
        shifts.forEach(shift => {
            const cell = document.createElement("td");
            const span = text("span", shift);
            span.className = shift === "Vrij" ? "day-off" : "shift";
            cell.append(span);
            row.append(cell);
        });
        schedule.append(row);
    });
}

window.addEventListener("storage", e => {
    if (e.key === "yummyOrders") {
        if (["customer", "kitchen", "delivery"].includes(role)) renderOrders(role);
        if (role === "admin") renderAdmin();
    }

    if (["yummyAvailability", "yummyFixedUnavailability"].includes(e.key) && role === "admin") {
        renderAdminAvailability();
    }
});

const logout = document.getElementById("logout-button");
if (logout) logout.onclick = () => {
    localStorage.removeItem("username");
    localStorage.removeItem("role");
    location.href = "index.html";
};
