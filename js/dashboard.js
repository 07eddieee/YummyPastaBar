const username = localStorage.getItem("username");
const role = localStorage.getItem("role");
const content = document.getElementById("dashboard-content");
const welcome = document.getElementById("welcome-message");
const description = document.getElementById("role-description");

const days = ["Maandag", "Dinsdag", "Woensdag", "Donderdag", "Vrijdag", "Zaterdag", "Zondag"];
let holidayCalendarPromise = null;

const getData = key => JSON.parse(localStorage.getItem(key)) || [];
const setData = (key, data) => localStorage.setItem(key, JSON.stringify(data));
const text = (tag, value) => {
    const el = document.createElement(tag);
    el.textContent = value;
    return el;
};

function ensureHolidayCalendar(forceRefresh = false) {
    if (forceRefresh || !holidayCalendarPromise) {
        holidayCalendarPromise = window.YummyBusinessHours.loadHolidayCalendar(forceRefresh)
            .catch(error => {
                holidayCalendarPromise = null;
                throw error;
            });
    }
    return holidayCalendarPromise;
}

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

function getOrderDate(order) {
    if (order.createdAt) {
        const createdAt = new Date(order.createdAt);
        if (!Number.isNaN(createdAt.getTime())) return createdAt;
    }

    const legacyDate = String(order.date || "").match(
        /^(\d{1,2})-(\d{1,2})-(\d{4})[,\s]+(\d{1,2}):(\d{2})(?::(\d{2}))?$/
    );
    if (legacyDate) {
        return new Date(
            Number(legacyDate[3]),
            Number(legacyDate[2]) - 1,
            Number(legacyDate[1]),
            Number(legacyDate[4]),
            Number(legacyDate[5]),
            Number(legacyDate[6] || 0)
        );
    }

    const parsedDate = new Date(order.date);
    return Number.isNaN(parsedDate.getTime()) ? null : parsedDate;
}

function historicalDemand(orders, scheduleStart) {
    const start = new Date(scheduleStart);
    start.setDate(start.getDate() - 14);
    start.setHours(0, 0, 0, 0);
    const end = new Date(start);
    end.setDate(end.getDate() + 7);
    const counts = new Map();
    let orderCount = 0;

    orders.forEach(order => {
        const orderDate = getOrderDate(order);
        if (!orderDate || orderDate < start || orderDate >= end) return;

        orderCount++;
        const weekday = (orderDate.getDay() + 6) % 7;
        const key = `${weekday}:${orderDate.getHours()}`;
        counts.set(key, (counts.get(key) || 0) + 1);
    });

    return { counts, orderCount, start, end };
}

function performanceForRole(orders, employeeField, durationField) {
    const performance = new Map();
    orders.forEach(order => {
        const employee = order[employeeField];
        const duration = Number(order[durationField]);
        if (!employee || !Number.isFinite(duration) || duration <= 0) return;

        const result = performance.get(employee) || { totalMinutes: 0, completed: 0 };
        result.totalMinutes += duration;
        result.completed++;
        performance.set(employee, result);
    });
    return performance;
}

function compareEmployees(first, second, performance) {
    const firstStats = performance.get(first.username);
    const secondStats = performance.get(second.username);
    if (firstStats && !secondStats) return -1;
    if (!firstStats && secondStats) return 1;
    if (firstStats && secondStats) {
        const firstAverage = firstStats.totalMinutes / firstStats.completed;
        const secondAverage = secondStats.totalMinutes / secondStats.completed;
        if (firstAverage !== secondAverage) return firstAverage - secondAverage;
        if (firstStats.completed !== secondStats.completed) {
            return secondStats.completed - firstStats.completed;
        }
    }
    return first.username.localeCompare(second.username, "nl");
}

function buildRolePlan(roleName, dates, availability, demand, performance, config, holidayCalendar) {
    const ordersPerWorker = roleName === "delivery" ? 3 : 5;
    const plan = [];

    dates.forEach((day, dayIndex) => {
        const hours = window.YummyBusinessHours.getScheduleForDate(day.date, config, holidayCalendar);
        if (!hours.isOpen) return;

        const openMinute = window.YummyBusinessHours.timeToMinutes(hours.openTime);
        const closeMinute = window.YummyBusinessHours.timeToMinutes(hours.closeTime);
        if (openMinute === null || closeMinute === null) return;

        for (let hour = Math.floor(openMinute / 60); hour * 60 < closeMinute; hour++) {
            const startMinute = Math.max(hour * 60, openMinute);
            const endMinute = Math.min((hour + 1) * 60, closeMinute);
            const count = demand.counts.get(`${dayIndex}:${hour}`) || 0;
            const required = Math.ceil(count / ordersPerWorker);
            if (!required) continue;

            const availableStaff = availability
                .filter(entry => entry.role === roleName)
                .filter(entry => {
                    const shift = entry.days && entry.days[dayIndex];
                    if (!shift || !shift.available) return false;
                    const startParts = shift.start && shift.start.split(":").map(Number);
                    const endParts = shift.end && shift.end.split(":").map(Number);
                    if (!startParts || !endParts) return false;
                    const start = startParts[0] * 60 + startParts[1];
                    const end = endParts[0] * 60 + endParts[1];
                    return Number.isFinite(start) && Number.isFinite(end)
                        && start <= startMinute && end >= endMinute;
                })
                .map(entry => ({ username: entry.username }))
                .sort((first, second) => compareEmployees(first, second, performance));

            plan.push({
                day,
                dayIndex,
                hour,
                startMinute,
                endMinute,
                count,
                required,
                assigned: availableStaff.slice(0, required)
            });
        }
    });

    return plan;
}

function formatTime(minutes) {
    const hour = Math.floor(minutes / 60);
    const minute = minutes % 60;
    return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

function renderRolePlan(roleName, plan) {
    const section = document.createElement("section");
    section.className = "schedule-role-card";
    const heading = text("h3", roleName === "delivery" ? "Koeriers" : "Keuken");
    section.append(heading);

    const capacity = roleName === "delivery" ? 3 : 5;
    section.append(text(
        "p",
        `Per uur: 1 ${roleName === "delivery" ? "koerier" : "keukenmedewerker"} per maximaal ${capacity} bestellingen.`
    ));

    const daysWithDemand = new Map();
    plan.forEach(slot => {
        const slots = daysWithDemand.get(slot.dayIndex) || [];
        slots.push(slot);
        daysWithDemand.set(slot.dayIndex, slots);
    });

    nextWeek().forEach((day, dayIndex) => {
        const daySection = document.createElement("div");
        daySection.className = "schedule-day-card";
        const headingText = `${day.name} ${day.date.toLocaleDateString("nl-NL")}`;
        daySection.append(text("h4", headingText));
        const slots = daysWithDemand.get(dayIndex) || [];

        if (!slots.length) {
            daySection.append(text("p", "Geen bestellingen in die uren vorige week."));
        } else {
            const table = document.createElement("table");
            table.className = "schedule-detail-table";
            const head = document.createElement("thead");
            const headerRow = document.createElement("tr");
            ["Tijd", "Bestellingen", "Nodig", "Ingepland", "Tekort"].forEach(label => {
                headerRow.append(text("th", label));
            });
            head.append(headerRow);
            const body = document.createElement("tbody");

            slots.forEach(slot => {
                const row = document.createElement("tr");
                const assignedNames = slot.assigned.map(employee => employee.username).join(", ");
                const shortage = Math.max(0, slot.required - slot.assigned.length);
                [
                    `${formatTime(slot.startMinute)}-${formatTime(slot.endMinute)}`,
                    String(slot.count),
                    String(slot.required),
                    assignedNames || "Niemand",
                    String(shortage)
                ].forEach((value, index) => {
                    const cell = text("td", value);
                    if (index === 4 && shortage > 0) cell.className = "schedule-shortage";
                    row.append(cell);
                });
                body.append(row);
            });

            table.append(head, body);
            daySection.append(table);
        }
        section.append(daySection);
    });

    return section;
}

function renderStaffPlan(roleName, plan) {
    const section = document.createElement("section");
    section.className = "schedule-role-card";
    section.append(text("h3", "Mijn ingeplande diensten"));
    section.append(text("p", `Voor volgende week (${roleName === "delivery" ? "koerier" : "keuken"}).`));

    const assignments = new Map();
    plan.forEach(slot => {
        if (!slot.assigned.some(employee => employee.username === username)) return;
        const slots = assignments.get(slot.dayIndex) || [];
        slots.push(slot);
        assignments.set(slot.dayIndex, slots);
    });

    let hasAssignments = false;
    nextWeek().forEach((day, dayIndex) => {
        const slots = assignments.get(dayIndex) || [];
        if (!slots.length) return;
        hasAssignments = true;
        const ranges = [];
        let start = slots[0].startMinute;
        let end = slots[0].endMinute;
        slots.slice(1).forEach(slot => {
            if (slot.startMinute !== end) {
                ranges.push(`${formatTime(start)}-${formatTime(end)}`);
                start = slot.startMinute;
            }
            end = slot.endMinute;
        });
        ranges.push(`${formatTime(start)}-${formatTime(end)}`);
        section.append(text("p", `${day.name} ${day.date.toLocaleDateString("nl-NL")}: ${ranges.join(", ")}`));
    });

    if (!hasAssignments) {
        section.append(text("p", "Je bent volgende week nog niet ingepland."));
    }
    return section;
}

function renderSchedule() {
    const container = document.getElementById("schedule-body");
    if (!container || !["admin", "delivery", "kitchen"].includes(role)) return;
    container.replaceChildren();

    const dates = nextWeek();
    const orders = getData("yummyOrders");
    const demand = historicalDemand(orders, dates[0].date);
    let config;
    let holidayCalendar;
    try {
        config = window.YummyBusinessHours.readConfig();
        holidayCalendar = window.YummyBusinessHours.getHolidayCalendar();
    } catch (error) {
        container.append(text("p", `Rooster niet beschikbaar: ${error.message}`));
        return;
    }
    const availability = getData("yummyAvailability")
        .filter(entry => entry.weekStart === weekKey());
    const courierPerformance = performanceForRole(orders, "deliveryStaff", "deliveryDurationMinutes");
    const kitchenPerformance = performanceForRole(orders, "kitchenStaff", "kitchenDurationMinutes");
    const courierPlan = buildRolePlan("delivery", dates, availability, demand, courierPerformance, config, holidayCalendar);
    const kitchenPlan = buildRolePlan("kitchen", dates, availability, demand, kitchenPerformance, config, holidayCalendar);

    const note = demand.orderCount
        ? `Bezetting op basis van ${demand.orderCount} bestelling(en) uit ${demand.start.toLocaleDateString("nl-NL")} t/m ${new Date(demand.end.getTime() - 86400000).toLocaleDateString("nl-NL")}.`
        : "Geen bestellingen uit de laatst volledig afgeronde week gevonden; er is daardoor geen historische vraag om in te plannen.";
    container.append(text("p", note));

    if (role === "admin") {
        const grid = document.createElement("div");
        grid.className = "schedule-role-grid";
        grid.append(
            renderRolePlan("delivery", courierPlan),
            renderRolePlan("kitchen", kitchenPlan)
        );
        container.append(grid);
    } else {
        container.append(renderStaffPlan(role, role === "delivery" ? courierPlan : kitchenPlan));
    }
}

function button(label, callback) {
    const btn = text("button", label);
    btn.className = "order-button";
    btn.type = "button";
    btn.onclick = callback;
    return btn;
}

function orderCard(order, showDeliveryDetails = false) {
    const card = document.createElement("div");
    card.className = "order-card";
    card.append(text("h3", "Bestelling #" + order.id));
    card.append(text("p", "Datum: " + order.date));
    if (showDeliveryDetails) {
        const customer = order.customerDetails || {};
        const address = order.deliveryAddress || {};
        card.append(text("p", "Klant: " + (customer.name || "Onbekend")));
        card.append(text("p", "Telefoon: " + (customer.phone || "Niet opgegeven")));
        card.append(text("p", "Bezorgadres: " + [
            address.street,
            address.houseNumber,
            address.postalCode,
            address.city
        ].filter(Boolean).join(", ")));
        if (address.addition) {
            card.append(text("p", "Bezorginstructies: " + address.addition));
        }
    }
    const list = document.createElement("ul");
    order.products.forEach(p => list.append(text("li", `${p.quantity}x ${p.name}`)));
    card.append(list, text("p", "Totaal: €" + Number(order.total).toFixed(2)));
    if (order.inventoryShortfalls?.length) {
        card.append(text("p", "Voorraad controleren: " + order.inventoryShortfalls.join(", ")));
    }
    return card;
}

function updateStatus(id, status) {
    const orders = getData("yummyOrders");
    const order = orders.find(o => o.id === id);
    if (order) {
        try {
            const now = new Date();
            const nowIso = now.toISOString();

            if (status === "In bereiding") {
                order.kitchenStaff = username;
                order.kitchenStartedAt = nowIso;
            }
            if (status === "Klaar" && order.kitchenStartedAt) {
                const startedAt = new Date(order.kitchenStartedAt);
                if (!Number.isNaN(startedAt.getTime())) {
                    order.kitchenDurationMinutes = Math.max(0, (now - startedAt) / 60000);
                    order.kitchenCompletedAt = nowIso;
                }
            }
            if (status === "Onderweg") {
                order.deliveryStaff = username;
                order.deliveryStartedAt = nowIso;
            }
            if (status === "Bezorgd" && order.deliveryStartedAt) {
                const startedAt = new Date(order.deliveryStartedAt);
                if (!Number.isNaN(startedAt.getTime())) {
                    order.deliveryDurationMinutes = Math.max(0, (now - startedAt) / 60000);
                    order.deliveredAt = nowIso;
                }
            }

            if (status === "Bezorgd" && order.status !== "Bezorgd" && !order.inventoryDeducted) {
                order.inventoryShortfalls = window.YummyInventory.deductOrder(order);
                order.inventoryDeducted = true;
            }

            order.status = status;
            setData("yummyOrders", orders);
            renderSchedule();
            if (status === "Bezorgd" && role === "delivery") renderInventoryManager();
        } catch (error) {
            alert(`Bestelling bijwerken is mislukt: ${error.message}`);
            return false;
        }
    }
    return true;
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
        const card = orderCard(order, type === "delivery");
        card.append(text("p", "Status: " + order.status));
        if (type === "kitchen" && order.status === "Nieuw")
            card.append(button("Start bereiding", () => {
                if (updateStatus(order.id, "In bereiding")) renderOrders(type);
            }));

        if (type === "kitchen" && order.status === "In bereiding")
            card.append(button("Bestelling is klaar", () => {
                if (updateStatus(order.id, "Klaar")) renderOrders(type);
            }));

        if (type === "delivery" && order.status === "Klaar")
            card.append(button("Start bezorging", () => {
                if (updateStatus(order.id, "Onderweg")) renderOrders(type);
            }));

        if (type === "delivery" && order.status === "Onderweg")
            card.append(button("Bestelling bezorgd", () => {
                if (updateStatus(order.id, "Bezorgd")) renderOrders(type);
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
        renderSchedule();
    };
}

function renderAdminAvailability() {
    const container = document.getElementById("admin-availability");
    if (!container) return;

    container.replaceChildren();
    const entries = getData("yummyAvailability").filter(a => a.weekStart === weekKey());
    const fixed = getData("yummyFixedUnavailability");
    const dates = nextWeek();

    [
        { role: "delivery", label: "Koeriers" },
        { role: "kitchen", label: "Keuken" }
    ].forEach(group => {
        const section = document.createElement("section");
        section.className = "availability-role-section";
        section.append(text("h3", group.label));
        const staffEntries = entries
            .filter(entry => entry.role === group.role)
            .sort((first, second) => first.username.localeCompare(second.username, "nl"));

        if (!staffEntries.length) {
            section.append(text("p", "Nog geen beschikbaarheid doorgegeven."));
        }

        staffEntries.forEach(entry => {
            const card = document.createElement("div");
            card.className = "availability-card";
            card.append(text("h4", entry.username));
            const daysList = document.createElement("ul");
            (entry.days || []).forEach((availability, index) => {
                const dayDate = dates[index]
                    ? dates[index].date.toLocaleDateString("nl-NL")
                    : "";
                const time = availability.available
                    ? `${availability.start} tot ${availability.end}`
                    : "Niet beschikbaar";
                daysList.append(text("li", `${days[index]} ${dayDate}: ${time}`));
            });
            card.append(daysList);

            const fixedDays = fixed.find(item => item.username === entry.username);
            if (fixedDays && fixedDays.days.length) {
                card.append(text(
                    "p",
                    `Vaste vrije dagen: ${fixedDays.days.map(index => days[index]).join(", ")}. Reden: ${fixedDays.reason}`
                ));
            }
            card.append(text("small", "Ingediend: " + entry.submittedAt));
            section.append(card);
        });
        container.append(section);
    });
}

function renderBusinessHoursManager() {
    const container = document.getElementById("business-hours-manager");
    if (!container) return;
    container.replaceChildren();

    let config;
    try {
        config = window.YummyBusinessHours.readConfig();
    } catch (error) {
        container.append(text("p", `Openingstijden laden is niet gelukt: ${error.message}`));
        return;
    }

    const weeklyHeading = text("h4", "Normale openingstijden per weekdag");
    container.append(weeklyHeading);
    const weeklyForm = document.createElement("form");
    weeklyForm.className = "business-hours-form";
    const weekdayRows = [];

    [1, 2, 3, 4, 5, 6, 0].forEach(weekday => {
        const hours = config.weeklyHours.find(item => item.weekday === weekday);
        const row = document.createElement("div");
        row.className = "business-hours-row";
        const dayName = days[(weekday + 6) % 7];
        row.append(text("strong", dayName));

        const openLabel = document.createElement("label");
        const openCheckbox = document.createElement("input");
        openCheckbox.type = "checkbox";
        openCheckbox.checked = hours.isOpen;
        openLabel.append(openCheckbox, document.createTextNode(" Open"));
        row.append(openLabel);

        const openTime = document.createElement("input");
        openTime.type = "time";
        openTime.value = hours.openTime || "";
        openTime.setAttribute("aria-label", `${dayName} opentijd`);
        const closeTime = document.createElement("input");
        closeTime.type = "time";
        closeTime.value = hours.closeTime || "";
        closeTime.setAttribute("aria-label", `${dayName} sluitingstijd`);

        const updateTimeFields = () => {
            openTime.disabled = closeTime.disabled = !openCheckbox.checked;
            openTime.required = closeTime.required = openCheckbox.checked;
        };
        openCheckbox.addEventListener("change", updateTimeFields);
        updateTimeFields();
        row.append(openTime, text("span", "tot"), closeTime);
        weeklyForm.append(row);
        weekdayRows.push({ weekday, openCheckbox, openTime, closeTime });
    });

    const weeklyMessage = document.createElement("p");
    weeklyMessage.className = "business-hours-message";
    weeklyMessage.setAttribute("role", "status");
    const weeklySave = text("button", "Openingstijden opslaan");
    weeklySave.type = "submit";
    weeklySave.className = "order-button";
    weeklyForm.append(weeklySave, weeklyMessage);
    weeklyForm.addEventListener("submit", event => {
        event.preventDefault();
        try {
            const latest = window.YummyBusinessHours.readConfig();
            latest.weeklyHours = weekdayRows.map(row => ({
                weekday: row.weekday,
                isOpen: row.openCheckbox.checked,
                openTime: row.openCheckbox.checked ? row.openTime.value : "",
                closeTime: row.openCheckbox.checked ? row.closeTime.value : ""
            }));
            window.YummyBusinessHours.saveConfig(latest);
            weeklyMessage.textContent = "De normale openingstijden zijn opgeslagen.";
            weeklyMessage.classList.remove("error");
            renderSchedule();
        } catch (error) {
            weeklyMessage.textContent = error.message;
            weeklyMessage.classList.add("error");
        }
    });
    container.append(weeklyForm);

    const exceptionSection = document.createElement("section");
    exceptionSection.className = "business-hours-subsection";
    exceptionSection.append(
        text("h4", "Eenmalige datumuitzondering"),
        text("p", "Deze aanpassing geldt alleen op de gekozen datum. Daarna gelden de normale tijden weer.")
    );
    const exceptionForm = document.createElement("form");
    exceptionForm.className = "business-hours-form";
    const exceptionDate = document.createElement("input");
    exceptionDate.type = "date";
    exceptionDate.required = true;
    const exceptionState = document.createElement("select");
    exceptionState.required = true;
    exceptionState.append(new Option("Kies open of dicht", ""), new Option("Open", "open"), new Option("Gesloten", "closed"));
    const exceptionOpen = document.createElement("input");
    exceptionOpen.type = "time";
    exceptionOpen.disabled = true;
    const exceptionClose = document.createElement("input");
    exceptionClose.type = "time";
    exceptionClose.disabled = true;
    const exceptionReason = document.createElement("input");
    exceptionReason.type = "text";
    exceptionReason.required = true;
    exceptionReason.placeholder = "Bijvoorbeeld besloten feest";
    const exceptionMessage = document.createElement("p");
    exceptionMessage.className = "business-hours-message";
    exceptionMessage.setAttribute("role", "status");

    function labeledField(labelText, input) {
        const wrapper = document.createElement("label");
        wrapper.className = "business-hours-field";
        wrapper.append(text("span", labelText), input);
        return wrapper;
    }

    const updateExceptionTimes = () => {
        const isOpen = exceptionState.value === "open";
        exceptionOpen.disabled = exceptionClose.disabled = !isOpen;
        exceptionOpen.required = exceptionClose.required = isOpen;
    };
    exceptionState.addEventListener("change", updateExceptionTimes);
    exceptionForm.append(
        labeledField("Datum", exceptionDate),
        labeledField("Op die datum", exceptionState),
        labeledField("Open vanaf", exceptionOpen),
        labeledField("Sluit om", exceptionClose),
        labeledField("Reden", exceptionReason)
    );
    const exceptionSave = text("button", "Uitzondering opslaan");
    exceptionSave.type = "submit";
    exceptionSave.className = "order-button";
    exceptionForm.append(exceptionSave, exceptionMessage);
    exceptionForm.addEventListener("submit", event => {
        event.preventDefault();
        try {
            const latest = window.YummyBusinessHours.readConfig();
            const isOpen = exceptionState.value === "open";
            latest.exceptions = latest.exceptions.filter(item => item.date !== exceptionDate.value);
            latest.exceptions.push({
                date: exceptionDate.value,
                isOpen,
                openTime: isOpen ? exceptionOpen.value : "",
                closeTime: isOpen ? exceptionClose.value : "",
                reason: exceptionReason.value.trim()
            });
            window.YummyBusinessHours.saveConfig(latest);
            exceptionDate.value = "";
            exceptionState.value = "";
            exceptionOpen.value = "";
            exceptionClose.value = "";
            exceptionReason.value = "";
            updateExceptionTimes();
            exceptionMessage.textContent = "De datumuitzondering is opgeslagen.";
            exceptionMessage.classList.remove("error");
            renderExceptions(latest);
            renderSchedule();
        } catch (error) {
            exceptionMessage.textContent = error.message;
            exceptionMessage.classList.add("error");
        }
    });
    exceptionSection.append(exceptionForm);

    const exceptionList = document.createElement("div");
    exceptionList.className = "business-hours-list";
    exceptionSection.append(exceptionList);
    function renderExceptions(currentConfig) {
        exceptionList.replaceChildren();
        if (!currentConfig.exceptions.length) {
            exceptionList.append(text("p", "Er zijn geen datumuitzonderingen ingesteld."));
            return;
        }
        currentConfig.exceptions
            .slice()
            .sort((first, second) => first.date.localeCompare(second.date))
            .forEach(exception => {
                const row = document.createElement("div");
                row.className = "business-hours-list-row";
                const hoursText = exception.isOpen
                    ? `${exception.openTime} tot ${exception.closeTime}`
                    : "Gesloten";
                row.append(text("span", `${exception.date}: ${hoursText}. ${exception.reason}`));
                const remove = text("button", "Verwijderen");
                remove.type = "button";
                remove.addEventListener("click", () => {
                    try {
                        const latest = window.YummyBusinessHours.readConfig();
                        latest.exceptions = latest.exceptions.filter(item => item.date !== exception.date);
                        window.YummyBusinessHours.saveConfig(latest);
                        renderExceptions(latest);
                        renderSchedule();
                    } catch (error) {
                        exceptionMessage.textContent = error.message;
                        exceptionMessage.classList.add("error");
                    }
                });
                row.append(remove);
                exceptionList.append(row);
            });
    }
    renderExceptions(config);
    container.append(exceptionSection);

    const holidaySection = document.createElement("section");
    holidaySection.className = "business-hours-subsection";
    holidaySection.append(
        text("h4", "Feestdagen in Nederland"),
        text("p", "Een feestdag is standaard gesloten totdat je een keuze opslaat. Een datumuitzondering gaat voor een feestdagkeuze.")
    );
    const holidayStatus = document.createElement("p");
    holidayStatus.className = "business-hours-message";
    holidayStatus.setAttribute("role", "status");
    const holidayList = document.createElement("div");
    holidayList.className = "business-hours-list";
    const refreshHolidays = text("button", "Feestdagen vernieuwen");
    refreshHolidays.type = "button";
    refreshHolidays.className = "order-button";
    holidaySection.append(refreshHolidays, holidayStatus, holidayList);

    function renderHolidayChoices(holidays) {
        holidayList.replaceChildren();
        const today = window.YummyBusinessHours.localDateKey(new Date());
        const until = new Date();
        until.setFullYear(until.getFullYear() + 1);
        const lastDate = window.YummyBusinessHours.localDateKey(until);
        const upcoming = holidays.filter(item => item.date >= today && item.date <= lastDate);
        if (!upcoming.length) {
            holidayList.append(text("p", "Geen komende feestdagen gevonden."));
            return;
        }

        upcoming.forEach(holiday => {
            const currentConfig = window.YummyBusinessHours.readConfig();
            const existing = currentConfig.holidayOverrides.find(item => item.date === holiday.date);
            const form = document.createElement("form");
            form.className = "holiday-choice-row";
            const date = new Date(`${holiday.date}T12:00:00`);
            form.append(text("strong", `${date.toLocaleDateString("nl-NL")} - ${holiday.name}`));

            const choice = document.createElement("select");
            choice.required = true;
            choice.append(
                new Option("Maak een keuze", ""),
                new Option("Open", "open"),
                new Option("Gesloten", "closed")
            );
            choice.value = existing ? existing.isOpen ? "open" : "closed" : "";

            const openTime = document.createElement("input");
            openTime.type = "time";
            openTime.value = existing?.openTime || "";
            openTime.setAttribute("aria-label", `${holiday.name} opentijd`);
            const closeTime = document.createElement("input");
            closeTime.type = "time";
            closeTime.value = existing?.closeTime || "";
            closeTime.setAttribute("aria-label", `${holiday.name} sluitingstijd`);
            const message = document.createElement("p");
            message.className = "business-hours-message";
            message.setAttribute("role", "status");
            const updateHolidayTimes = () => {
                const isOpen = choice.value === "open";
                openTime.disabled = closeTime.disabled = !isOpen;
                openTime.required = closeTime.required = isOpen;
            };
            choice.addEventListener("change", updateHolidayTimes);
            updateHolidayTimes();

            const save = text("button", "Keuze opslaan");
            save.type = "submit";
            save.className = "order-button";
            form.append(
                labeledField("Besluit", choice),
                labeledField("Open vanaf", openTime),
                labeledField("Sluit om", closeTime),
                save,
                message
            );
            if (!existing) message.textContent = "Nog geen keuze opgeslagen; deze feestdag blijft dicht.";

            form.addEventListener("submit", event => {
                event.preventDefault();
                try {
                    const latest = window.YummyBusinessHours.readConfig();
                    const isOpen = choice.value === "open";
                    latest.holidayOverrides = latest.holidayOverrides.filter(item => item.date !== holiday.date);
                    latest.holidayOverrides.push({
                        date: holiday.date,
                        name: holiday.name,
                        isOpen,
                        openTime: isOpen ? openTime.value : "",
                        closeTime: isOpen ? closeTime.value : ""
                    });
                    window.YummyBusinessHours.saveConfig(latest);
                    message.textContent = isOpen
                        ? `Opgeslagen: open van ${openTime.value} tot ${closeTime.value}.`
                        : "Opgeslagen: gesloten.";
                    message.classList.remove("error");
                    renderSchedule();
                } catch (error) {
                    message.textContent = error.message;
                    message.classList.add("error");
                }
            });
            holidayList.append(form);
        });
    }

    refreshHolidays.addEventListener("click", async () => {
        holidayStatus.textContent = "Feestdagen ophalen...";
        holidayStatus.classList.remove("error");
        refreshHolidays.disabled = true;
        try {
            const holidays = await ensureHolidayCalendar(true);
            holidayStatus.textContent = "Feestdagen zijn bijgewerkt.";
            holidayStatus.classList.remove("error");
            renderHolidayChoices(holidays);
            renderSchedule();
        } catch (error) {
            holidayStatus.textContent = `Feestdagen ophalen is niet gelukt: ${error.message}`;
            holidayStatus.classList.add("error");
        } finally {
            refreshHolidays.disabled = false;
        }
    });
    container.append(holidaySection);

    holidayStatus.textContent = "Feestdagen laden...";
    ensureHolidayCalendar().then(holidays => {
        holidayStatus.textContent = "Feestdagen opgehaald via Nager.Date.";
        holidayStatus.classList.remove("error");
        renderHolidayChoices(holidays);
        renderSchedule();
    }).catch(error => {
        holidayStatus.textContent = `Feestdagen ophalen is niet gelukt: ${error.message}`;
        holidayStatus.classList.add("error");
        holidayList.append(text("p", "Controleer je internetverbinding of vernieuw de feestdagen later."));
        renderSchedule();
    });
}

if (content) {
    if (!username || !role) {
        location.href = "login.html";
    } else {
        welcome.textContent = "Welkom, " + username + "!";

        const views = {
            customer: ["Je bent ingelogd als klant.", `<h3>Menu</h3><a href="index.html#menu" class="primary-button">Bekijk het menu</a><h3>Mijn bestellingen</h3><div id="customer-orders"></div>`],
            kitchen: ["Je bent ingelogd als keukenmedewerker.", `<h3>Keuken dashboard</h3><div id="staff-availability"></div><h3>Bestellingen</h3><div id="kitchen-orders"></div>`],
            delivery: ["Je bent ingelogd als bezorger.", `<h3>Bezorger dashboard</h3><div id="staff-availability"></div><h3>Bestellingen</h3><div id="delivery-orders"></div>`],
            admin: ["Je bent ingelogd als beheerder.", `<h3>Openingstijden en feestdagen</h3><div id="business-hours-manager"></div><h3>Menubeheer en voorraad</h3><div id="inventory-manager"></div><h3>Beheerder dashboard</h3><div id="admin-statistics"></div><div id="admin-orders"></div><h3>Beschikbaarheid medewerkers</h3><div id="admin-availability"></div>`]
        };

        if (!views[role]) {
            localStorage.removeItem("username");
            localStorage.removeItem("role");
            location.href = "login.html";
        } else {
            document.getElementById("dashboard-title").textContent =
                role === "customer" ? "Klant dashboard" : "Medewerkers dashboard";
            document.querySelector(".schedule-section").hidden = role === "customer";
            description.textContent = views[role][0];
            content.innerHTML = views[role][1];

            if (role === "customer") renderOrders("customer");
            if (role === "kitchen" || role === "delivery") {
                renderAvailability();
                renderOrders(role);
            }
            if (role === "admin") {
                renderBusinessHoursManager();
                renderInventoryManager();
                renderAdmin();
                renderAdminAvailability();
            }
        }
    }
}

renderSchedule();
if (["admin", "delivery", "kitchen"].includes(role)) {
    ensureHolidayCalendar().then(renderSchedule).catch(renderSchedule);
}

window.addEventListener("storage", e => {
    if (e.key === "yummyOrders") {
        if (["customer", "kitchen", "delivery"].includes(role)) renderOrders(role);
        if (role === "admin") renderAdmin();
        renderSchedule();
    }

    if (["yummyAvailability", "yummyFixedUnavailability"].includes(e.key)) {
        if (role === "admin") renderAdminAvailability();
        renderSchedule();
    }

    if (e.key === "yummyBusinessHours") {
        if (role === "admin") renderBusinessHoursManager();
        renderSchedule();
    }

    if (e.key === "yummyHolidayCalendar") {
        try {
            holidayCalendarPromise = Promise.resolve(window.YummyBusinessHours.getHolidayCalendar());
        } catch (error) {
            holidayCalendarPromise = null;
        }
        if (role === "admin") renderBusinessHoursManager();
        renderSchedule();
    }
});

const logout = document.getElementById("logout-button");
if (logout) logout.onclick = () => {
    localStorage.removeItem("username");
    localStorage.removeItem("role");
    location.href = "index.html";
};
