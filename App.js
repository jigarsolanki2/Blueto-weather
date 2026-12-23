(() => {
  "use strict";

  const $ = (id) => document.getElementById(id);

  document.addEventListener("DOMContentLoaded", () => {
    const settingsButton = $("settingsButton");
    const settingsPanel = $("settingsPanel");
    const closeSettings = $("closeSettings");
    const vaultPanel = $("vaultPanel");
    const closeVault = $("closeVault");

    // Keep Settings and Vault hidden when the page first opens.
    settingsPanel?.classList.add("hidden");
    vaultPanel?.classList.add("hidden");

    // Live clock and date.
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

    // Weather city search.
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

    // Quick city buttons.
    document.querySelectorAll("[data-city]").forEach((button) => {
      button.addEventListener("click", () => {
        const city = button.dataset.city;
        if ($("cityInput")) $("cityInput").value = city;
        window.searchWeatherCity?.(city);
      });
    });

    // Refresh weather.
    $("refreshButton")?.addEventListener("click", () => {
      window.refreshWeather?.();
    });

    // Temperature unit.
    $("temperatureUnit")?.addEventListener("change", (event) => {
      window.updateWeatherUnit?.(event.target.value);
    });

    // Theme system: matches the CSS classes in Style.css.
    function applyTheme(theme) {
      document.body.classList.remove("light-theme", "blue-theme");

      if (theme === "light" || theme === "light-theme") {
        document.body.classList.add("light-theme");
      } else if (
        theme === "blue" ||
        theme === "blue-theme" ||
        theme === "holographic"
      ) {
        document.body.classList.add("blue-theme");
      }

      localStorage.setItem("btw-theme", theme);
    }

    const themeSelect = $("themeSelect");

    if (themeSelect) {
      const savedTheme = localStorage.getItem("btw-theme") || "dark";
      const hasSavedOption = Array.from(themeSelect.options).some(
        (option) => option.value === savedTheme
      );

      themeSelect.value = hasSavedOption ? savedTheme : "dark";
      applyTheme(themeSelect.value);

      themeSelect.addEventListener("change", (event) => {
        applyTheme(event.target.value);
      });
    }

    // Settings button: first click opens Settings.
    // Second click opens the private Vault.
    settingsButton?.addEventListener("click", () => {
      const settingsOpen =
        settingsPanel && !settingsPanel.classList.contains("hidden");

      if (settingsOpen) {
        settingsPanel.classList.add("hidden");
        vaultPanel?.classList.remove("hidden");
      } else {
        vaultPanel?.classList.add("hidden");
        settingsPanel?.classList.remove("hidden");
      }
    });

    closeSettings?.addEventListener("click", () => {
      settingsPanel?.classList.add("hidden");
    });

    closeVault?.addEventListener("click", () => {
      vaultPanel?.classList.add("hidden");
    });

    // Favorites.
    const FAVORITES_KEY = "btw-favorite-cities";

    function getFavorites() {
      try {
        return JSON.parse(localStorage.getItem(FAVORITES_KEY)) || [];
      } catch {
        return [];
      }
    }

    function saveFavorites(favorites) {
      localStorage.setItem(FAVORITES_KEY, JSON.stringify(favorites));
      renderFavorites();
    }

    function renderFavorites() {
      const container = $("favoriteCities");
      if (!container) return;

      container.innerHTML = "";

      getFavorites().forEach((city) => {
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
        (item) => item.toLowerCase() === city.toLowerCase()
      )) {
        favorites.push(city);
        saveFavorites(favorites);
      }
    };

    window.removeFavoriteCity = (city) => {
      saveFavorites(
        getFavorites().filter(
          (item) => item.toLowerCase() !== city.toLowerCase()
        )
      );
    };

    renderFavorites();

    // Load weather and automatic refresh.
    window.loadDefaultWeather?.();
    window.startWeatherAutoRefresh?.();
  });
})();
