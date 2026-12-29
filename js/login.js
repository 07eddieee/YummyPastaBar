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

if (loginForm) {

    loginForm.addEventListener("submit", function(event) {

        event.preventDefault();

        const username = document.getElementById("username").value;
        const password = document.getElementById("password").value;
        const role = document.getElementById("role").value;

        const errorMessage = document.getElementById("login-error");

        const user = demoUsers.find(function(account) {

            return account.username === username &&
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

    });

}
