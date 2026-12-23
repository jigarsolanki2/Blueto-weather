// BlueTo Weather - Main App

document.addEventListener("DOMContentLoaded", () => {
  const $ = (id) => document.getElementById(id);

  // Live Clock and Date
  function updateClock() {
    const now = new Date();
    const format = $("clockFormat")?.value || "24";

    if ($("liveClock")) {
      $("liveClock").textContent = now.toLocaleTimeString("en-IN", {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hour12: format === "12"
      });
    }

    if ($("liveDate")) {
      $("liveDate").textContent = now.toLocaleDateString("en-IN", {
        weekday: "long",
        day: "numeric",
        month: "long",
        year: "numeric"
      });
    }
  }

  updateClock();
  setInterval(updateClock, 1000);

  // Weather Search
  $("searchButton")?.addEventListener("click", async () => {
    const city = $("cityInput")?.value.trim();

    if (!city) {
      if ($("searchMessage")) {
        $("searchMessage").textContent = "Please enter a city name.";
      }
      return;
    }

    try {
      await window.searchWeatherCity?.(city);
      if ($("searchMessage")) $("searchMessage").textContent = "";
    } catch (error) {
      if ($("searchMessage")) {
        $("searchMessage").textContent = "City not found. Please try again.";
      }
    }
  });

  $("cityInput")?.addEventListener("keydown", (event) => {
    if (event.key === "Enter") $("searchButton")?.click();
  });

  // Quick City Search
  document.querySelectorAll("[data-city]").forEach((button) => {
    button.addEventListener("click", () => {
      const city = button.dataset.city;
      if ($("cityInput")) $("cityInput").value = city;
      $("searchButton")?.click();
    });
  });

  // Refresh Weather
  $("refreshButton")?.addEventListener("click", () => {
    window.refreshWeather?.();
  });

  // Settings Panel
  const settingsButton = $("settingsButton");
  const settingsPanel = $("settingsPanel");
  const vaultPanel = $("vaultPanel");

  settingsButton?.addEventListener("click", () => {
    if (settingsPanel && settingsPanel.classList.contains("active")) {
      settingsPanel.classList.remove("active");

      if (vaultPanel) {
        vaultPanel.classList.add("active");
      }
    } else {
      settingsPanel?.classList.add("active");
      vaultPanel?.classList.remove("active");
    }
  });

  $("closeSettings")?.addEventListener("click", () => {
    settingsPanel?.classList.remove("active");
  });

  $("closeVault")?.addEventListener("click", () => {
    vaultPanel?.classList.remove("active");
  });

  // Temperature Unit
  $("temperatureUnit")?.addEventListener("change", (event) => {
    window.updateWeatherUnit?.(event.target.value);
  });

  // Clock Format
  $("clockFormat")?.addEventListener("change", updateClock);

  // Theme Settings
  $("themeSelect")?.addEventListener("change", (event) => {
    const theme = event.target.value;
    document.body.dataset.theme = theme;
    localStorage.setItem("btw-theme", theme);
  });

  const savedTheme = localStorage.getItem("btw-theme");
  if (savedTheme && $("themeSelect")) {
    $("themeSelect").value = savedTheme;
    document.body.dataset.theme = savedTheme;
  }

  // Favorite Cities
  const favorites = JSON.parse(
    localStorage.getItem("btw-favorites") || "[]"
  );

  function renderFavorites() {
    const container = $("favoriteCities");
    if (!container) return;

    container.innerHTML = "";

    favorites.forEach((city) => {
      const button = document.createElement("button");
      button.className = "favorite-city";
      button.textContent = city;

      button.addEventListener("click", () => {
        if ($("cityInput")) $("cityInput").value = city;
        $("searchButton")?.click();
      });

      container.appendChild(button);
    });
  }

  window.addFavoriteCity = function (city) {
    if (!city || favorites.includes(city)) return;

    favorites.push(city);
    localStorage.setItem("btw-favorites", JSON.stringify(favorites));
    renderFavorites();
  };

  window.removeFavoriteCity = function (city) {
    const index = favorites.indexOf(city);
    if (index === -1) return;

    favorites.splice(index, 1);
    localStorage.setItem("btw-favorites", JSON.stringify(favorites));
    renderFavorites();
  };

  renderFavorites();

  // Start Weather
  window.loadDefaultWeather?.();
  window.startWeatherAutoRefresh?.();

  console.log("BlueTo Weather App Started");
});
