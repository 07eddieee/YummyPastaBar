const demoUsers = [
    {
        username: "klant",
        password: "1234",
        role: "customer"
    },
    {
        username: "keuken",
        password: "1234",
        role: "kitchen"
    },
    {
        username: "bezorger",
        password: "1234",
        role: "delivery"
    },
    {
        username: "admin",
        password: "1234",
        role: "admin"
    }
];

const loginForm = document.getElementById("login-form");
const registerForm = document.getElementById("register-form");
const showRegisterButton = document.getElementById("show-register");
const showLoginButton = document.getElementById("show-login");
const showLoginRow = document.getElementById("show-login-row");

if (loginForm) {

    loginForm.addEventListener("submit", function(event) {

        event.preventDefault();

        const username = document.getElementById("username").value.trim();
        const password = document.getElementById("password").value;
        const role = document.getElementById("role").value;
        const errorMessage = document.getElementById("login-error");

        try {
            const customerAccounts = JSON.parse(localStorage.getItem("yummyCustomerAccounts") || "[]");
            if (!Array.isArray(customerAccounts)) {
                throw new Error("Ongeldige accountgegevens.");
            }

            const user = [...demoUsers, ...customerAccounts].find(function(account) {

                return account.username.toLowerCase() === username.toLowerCase() &&
                       account.password === password &&
                       account.role === role;

            });

            if (user) {

                localStorage.setItem("username", user.username);
                localStorage.setItem("role", user.role);

                window.location.href = "dashboard.html";

            } else {

                errorMessage.textContent =
                    "Verkeerde gebruikersnaam, wachtwoord of accounttype.";
            }
        } catch (error) {
            errorMessage.textContent =
                "Inloggen is niet gelukt. Controleer de opgeslagen accountgegevens en probeer opnieuw.";
        }

    });

}

if (registerForm) {
    showRegisterButton.addEventListener("click", function() {
        loginForm.hidden = true;
        showLoginRow.hidden = false;
        registerForm.hidden = false;
        document.getElementById("register-username").focus();
    });

    showLoginButton.addEventListener("click", function() {
        registerForm.hidden = true;
        showLoginRow.hidden = true;
        loginForm.hidden = false;
        document.getElementById("username").focus();
    });

    registerForm.addEventListener("submit", function(event) {
        event.preventDefault();

        const usernameInput = document.getElementById("register-username");
        const username = usernameInput.value.trim();
        const password = document.getElementById("register-password").value;
        const confirmPassword = document.getElementById("confirm-password").value;
        const errorMessage = document.getElementById("register-error");
        errorMessage.textContent = "";

        if (username.length < 3) {
            errorMessage.textContent = "Kies een gebruikersnaam van minimaal 3 tekens.";
            usernameInput.focus();
            return;
        }

        if (password !== confirmPassword) {
            errorMessage.textContent = "De wachtwoorden komen niet overeen.";
            return;
        }

        try {
            const customerAccounts = JSON.parse(localStorage.getItem("yummyCustomerAccounts") || "[]");
            if (!Array.isArray(customerAccounts)) {
                throw new Error("Ongeldige accountgegevens.");
            }

            const usernameExists = [...demoUsers, ...customerAccounts].some(function(account) {
                return account.username.toLowerCase() === username.toLowerCase();
            });

            if (usernameExists) {
                errorMessage.textContent = "Deze gebruikersnaam is al in gebruik.";
                return;
            }

            const account = { username, password, role: "customer" };
            customerAccounts.push(account);
            localStorage.setItem("yummyCustomerAccounts", JSON.stringify(customerAccounts));
            localStorage.setItem("username", account.username);
            localStorage.setItem("role", account.role);
            window.location.href = "dashboard.html";
        } catch (error) {
            errorMessage.textContent =
                "Account aanmaken is niet gelukt. Controleer de browseropslag en probeer opnieuw.";
        }
    });
}
