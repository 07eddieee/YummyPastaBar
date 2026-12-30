(function() {
    const configKey = "yummyBusinessHours";
    const calendarKey = "yummyHolidayCalendar";
    let calendarRequest = null;

    function defaultConfig() {
        return {
            weeklyHours: [
                { weekday: 0, isOpen: false, openTime: "", closeTime: "" },
                { weekday: 1, isOpen: true, openTime: "12:00", closeTime: "22:00" },
                { weekday: 2, isOpen: true, openTime: "12:00", closeTime: "22:00" },
                { weekday: 3, isOpen: true, openTime: "12:00", closeTime: "22:00" },
                { weekday: 4, isOpen: true, openTime: "12:00", closeTime: "22:00" },
                { weekday: 5, isOpen: true, openTime: "12:00", closeTime: "22:00" },
                { weekday: 6, isOpen: true, openTime: "14:00", closeTime: "23:00" }
            ],
            exceptions: [],
            holidayOverrides: []
        };
    }

    function timeToMinutes(value) {
        if (typeof value !== "string" || !/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) {
            return null;
        }
        const [hour, minute] = value.split(":").map(Number);
        return hour * 60 + minute;
    }

    function isDateKey(value) {
        if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
        const date = new Date(`${value}T12:00:00`);
        return !Number.isNaN(date.getTime())
            && date.getFullYear() === Number(value.slice(0, 4))
            && date.getMonth() + 1 === Number(value.slice(5, 7))
            && date.getDate() === Number(value.slice(8, 10));
    }

    function validatePeriod(period, label) {
        if (!period || typeof period.isOpen !== "boolean") {
            throw new Error(`${label}: kies of de zaak open of dicht is.`);
        }
        if (!period.isOpen) return;

        const open = timeToMinutes(period.openTime);
        const close = timeToMinutes(period.closeTime);
        if (open === null || close === null || open >= close) {
            throw new Error(`${label}: vul geldige openingstijden in.`);
        }
    }

    function validateConfig(config) {
        if (!config || typeof config !== "object"
            || !Array.isArray(config.weeklyHours)
            || !Array.isArray(config.exceptions)
            || !Array.isArray(config.holidayOverrides)) {
            throw new Error("De opgeslagen openingstijden zijn ongeldig.");
        }

        const weekdays = new Set();
        config.weeklyHours.forEach(hours => {
            if (!Number.isInteger(hours.weekday) || hours.weekday < 0 || hours.weekday > 6
                || weekdays.has(hours.weekday)) {
                throw new Error("De wekelijkse openingstijden zijn ongeldig.");
            }
            weekdays.add(hours.weekday);
            validatePeriod(hours, "Wekelijkse openingstijden");
        });
        if (weekdays.size !== 7) {
            throw new Error("Vul openingstijden in voor alle dagen van de week.");
        }

        const exceptionDates = new Set();
        config.exceptions.forEach(exception => {
            if (!isDateKey(exception.date) || !String(exception.reason || "").trim()
                || exceptionDates.has(exception.date)) {
                throw new Error("De uitzonderingsdagen zijn ongeldig.");
            }
            exceptionDates.add(exception.date);
            validatePeriod(exception, `Uitzondering ${exception.date}`);
        });

        const holidayDates = new Set();
        config.holidayOverrides.forEach(holiday => {
            if (!isDateKey(holiday.date) || !String(holiday.name || "").trim()
                || holidayDates.has(holiday.date)) {
                throw new Error("De feestdaginstellingen zijn ongeldig.");
            }
            holidayDates.add(holiday.date);
            validatePeriod(holiday, `Feestdag ${holiday.date}`);
        });
        return config;
    }

    function readConfig() {
        const stored = localStorage.getItem(configKey);
        if (!stored) return defaultConfig();
        return validateConfig(JSON.parse(stored));
    }

    function saveConfig(config) {
        validateConfig(config);
        localStorage.setItem(configKey, JSON.stringify(config));
    }

    function readCalendarCache() {
        const stored = localStorage.getItem(calendarKey);
        if (!stored) return null;

        const cache = JSON.parse(stored);
        if (!cache || !Array.isArray(cache.years) || !Array.isArray(cache.holidays)) {
            throw new Error("De opgeslagen feestdagenkalender is ongeldig.");
        }
        return cache;
    }

    async function loadHolidayCalendar(forceRefresh) {
        const now = new Date();
        const years = [now.getFullYear(), now.getFullYear() + 1];
        const cached = readCalendarCache();
        const fetchedAt = cached && new Date(cached.fetchedAt).getTime();
        const cacheIsFresh = Number.isFinite(fetchedAt)
            && now.getTime() - fetchedAt >= 0
            && now.getTime() - fetchedAt < 7 * 24 * 60 * 60 * 1000;
        if (!forceRefresh && cached && cacheIsFresh
            && years.every(year => cached.years.includes(year))) {
            return cached.holidays;
        }
        if (!forceRefresh && calendarRequest) return calendarRequest;

        const request = (async () => {
            const holidayLists = await Promise.all(years.map(async year => {
                const response = await fetch(`https://date.nager.at/api/v3/PublicHolidays/${year}/NL`);
                if (!response.ok) {
                    throw new Error(`Feestdagen ophalen is mislukt (HTTP ${response.status}).`);
                }
                const holidays = await response.json();
                if (!Array.isArray(holidays)) {
                    throw new Error("De feestdagenservice stuurde ongeldige gegevens terug.");
                }
                return holidays.map(holiday => {
                    if (!holiday || !isDateKey(holiday.date)) {
                        throw new Error("De feestdagenservice stuurde een ongeldige datum terug.");
                    }
                    return {
                        date: holiday.date,
                        name: holiday.localName || holiday.name || "Feestdag"
                    };
                });
            }));

            const holidays = holidayLists.flat().sort((first, second) => first.date.localeCompare(second.date));
            localStorage.setItem(calendarKey, JSON.stringify({
                years,
                holidays,
                fetchedAt: new Date().toISOString()
            }));
            return holidays;
        })();
        calendarRequest = request;
        try {
            return await request;
        } catch (error) {
            if (calendarRequest === request) calendarRequest = null;
            throw error;
        }
    }

    function getHolidayCalendar() {
        const cache = readCalendarCache();
        if (!cache) throw new Error("De feestdagenkalender is nog niet geladen.");
        return cache.holidays;
    }

    function localDateKey(date) {
        return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
    }

    function scheduleForDate(date, config, holidays) {
        const currentConfig = config || readConfig();
        const calendar = holidays || getHolidayCalendar();
        const dateKey = localDateKey(date);
        const exception = currentConfig.exceptions.find(item => item.date === dateKey);
        if (exception) {
            return { ...exception, source: "exception" };
        }

        const holiday = calendar.find(item => item.date === dateKey);
        if (holiday) {
            const override = currentConfig.holidayOverrides.find(item => item.date === dateKey);
            if (!override) {
                return {
                    date: dateKey,
                    name: holiday.name,
                    isOpen: false,
                    openTime: "",
                    closeTime: "",
                    pending: true,
                    source: "holiday"
                };
            }
            return { ...override, source: "holiday" };
        }

        const weeklyHours = currentConfig.weeklyHours.find(item => item.weekday === date.getDay());
        if (!weeklyHours) throw new Error("Voor deze dag zijn geen openingstijden ingesteld.");
        return { ...weeklyHours, source: "weekly" };
    }

    function isOpenAt(date) {
        const schedule = scheduleForDate(date);
        if (!schedule.isOpen) return false;

        const now = date.getHours() * 60 + date.getMinutes();
        return now >= timeToMinutes(schedule.openTime)
            && now < timeToMinutes(schedule.closeTime);
    }

    window.YummyBusinessHours = {
        readConfig,
        saveConfig,
        loadHolidayCalendar,
        getHolidayCalendar,
        getScheduleForDate: scheduleForDate,
        isOpenAt,
        localDateKey,
        timeToMinutes
    };
})();
