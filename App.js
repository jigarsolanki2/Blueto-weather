
(() => {
  "use strict";

  const $ = (id) => document.getElementById(id);

  document.addEventListener("DOMContentLoaded", () => {
    const settingsButton = $("settingsButton");
    const settingsPanel = $("settingsPanel");
    const closeSettings = $("closeSettings");
    const vaultPanel = $("vaultPanel");
    const closeVault = $("closeVault");

    settingsPanel?.classList.add("hidden");
    vaultPanel?.classList.add("hidden");

    // Live clock and date
    function updateClock() {
      const now = new Date();
      const format = $("clockFormat")?.value || "24";

      if ($("liveClock")) {
        $("liveClock").textContent = now.toLocaleTimeString([], {
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
          hour12: format === "12"
        });
      }

      if ($("liveDate")) {
        $("liveDate").textContent = now.toLocaleDateString([], {
          weekday: "long",
          year: "numeric",
          month: "long",
          day: "numeric"
        });
      }
    }

    updateClock();
    setInterval(updateClock, 1000);
    $("clockFormat")?.addEventListener("change", updateClock);

    // Weather city search
    function searchCity() {
      const city = $("cityInput")?.value.trim();

      if (!city) {
        if ($("searchMessage")) {
          $("searchMessage").textContent = "Please enter a city name.";
        }
        return;
      }

      if ($("searchMessage")) {
        $("searchMessage").textContent = "Searching weather...";
      }

      if (typeof window.searchWeatherCity === "function") {
        window.searchWeatherCity(city);
      }
    }

    $("searchButton")?.addEventListener("click", searchCity);

    $("cityInput")?.addEventListener("keydown", (event) => {
      if (event.key === "Enter") searchCity();
    });

    document.querySelectorAll("[data-city]").forEach((button) => {
      button.addEventListener("click", () => {
        const city = button.dataset.city;
        if ($("cityInput")) $("cityInput").value = city;
        window.searchWeatherCity?.(city);
      });
    });

    $("refreshButton")?.addEventListener("click", () => {
      window.refreshWeather?.();
    });

    $("temperatureUnit")?.addEventListener("change", (event) => {
      window.updateWeatherUnit?.(event.target.value);
    });

    // Theme
    function applyTheme(theme) {
      document.body.classList.remove("light-theme", "blue-theme");

      if (theme === "light") {
        document.body.classList.add("light-theme");
      } else if (theme === "blue") {
        document.body.classList.add("blue-theme");
      }

      try {
        localStorage.setItem("btw-theme", theme);
      } catch (error) {
        console.warn("Theme preference could not be saved.", error);
      }
    }

    const themeSelect = $("themeSelect");

    if (themeSelect) {
      let savedTheme = "dark";

      try {
        savedTheme = localStorage.getItem("btw-theme") || "dark";
      } catch {}

      const valid = Array.from(themeSelect.options)
        .some(option => option.value === savedTheme);

      themeSelect.value = valid ? savedTheme : "dark";
      applyTheme(themeSelect.value);

      themeSelect.addEventListener("change", (event) => {
        applyTheme(event.target.value);
      });
    }

    // Settings button alternates Settings and Private Vault.
    let nextPanel = "settings";

    function showSettings() {
      window.lockPrivateVault?.();
      vaultPanel?.classList.add("hidden");
      settingsPanel?.classList.remove("hidden");
      nextPanel = "vault";
      settingsPanel?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }

    function showVault() {
      settingsPanel?.classList.add("hidden");
      vaultPanel?.classList.remove("hidden");
      nextPanel = "settings";
      vaultPanel?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }

    settingsButton?.addEventListener("click", () => {
      if (nextPanel === "settings") {
        showSettings();
      } else {
        showVault();
      }
    });

    closeSettings?.addEventListener("click", () => {
      settingsPanel?.classList.add("hidden");
      nextPanel = "settings";
    });

    closeVault?.addEventListener("click", () => {
      window.lockPrivateVault?.();
      vaultPanel?.classList.add("hidden");
      nextPanel = "settings";
    });

    // Favorites
    const FAVORITES_KEY = "btw-favorite-cities";

    function getFavorites() {
      try {
        return JSON.parse(localStorage.getItem(FAVORITES_KEY)) || [];
      } catch {
        return [];
      }
    }

    function saveFavorites(favorites) {
      try {
        localStorage.setItem(FAVORITES_KEY, JSON.stringify(favorites));
      } catch (error) {
        console.warn("Favorites could not be saved.", error);
      }
      renderFavorites();
    }

    function renderFavorites() {
      const container = $("favoriteCities");
      if (!container) return;

      container.replaceChildren();

      const favorites = getFavorites();

      if (!favorites.length) {
        const empty = document.createElement("p");
        empty.className = "muted";
        empty.textContent = "Your favorite cities will appear here.";
        container.appendChild(empty);
        return;
      }

      favorites.forEach((city) => {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "favorite-city";
        button.textContent = city;
        button.title = "Show weather for " + city;

        button.addEventListener("click", () => {
          if ($("cityInput")) $("cityInput").value = city;
          window.searchWeatherCity?.(city);
        });

        container.appendChild(button);
      });
    }

    window.addFavoriteCity = (city) => {
      if (!city || typeof city !== "string") return;

      const favorites = getFavorites();

      if (!favorites.some(
        item => item.toLowerCase() === city.toLowerCase()
      )) {
        favorites.push(city);
        saveFavorites(favorites);
      }
    };

    window.removeFavoriteCity = (city) => {
      saveFavorites(
        getFavorites().filter(
          item => item.toLowerCase() !== city.toLowerCase()
        )
      );
    };

    renderFavorites();

    // Start weather functions
    window.loadDefaultWeather?.();
    window.startWeatherAutoRefresh?.();
  });
})();
