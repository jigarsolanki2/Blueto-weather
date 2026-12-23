/* ==========================================
   BlueTo Weather - Live Weather Engine
   File: js/weather.js
   Weather API: Open-Meteo
   Created by JIGAR SOLANKI
========================================== */

"use strict";

const WEATHER_API = "https://api.open-meteo.com/v1/forecast";
const GEO_API = "https://geocoding-api.open-meteo.com/v1/search";

let currentWeatherLocation = {
  name: "Ahmedabad",
  latitude: 23.0225,
  longitude: 72.5714,
  country: "India"
};

let weatherRefreshTimer = null;
let currentWeatherData = null;

const WEATHER_CODES = {
  0: { description: "Clear sky", icon: "☀️" },
  1: { description: "Mainly clear", icon: "🌤️" },
  2: { description: "Partly cloudy", icon: "⛅" },
  3: { description: "Overcast", icon: "☁️" },
  45: { description: "Fog", icon: "🌫️" },
  48: { description: "Depositing rime fog", icon: "🌫️" },
  51: { description: "Light drizzle", icon: "🌦️" },
  53: { description: "Moderate drizzle", icon: "🌦️" },
  55: { description: "Dense drizzle", icon: "🌧️" },
  56: { description: "Freezing drizzle", icon: "🌧️" },
  57: { description: "Heavy freezing drizzle", icon: "🌧️" },
  61: { description: "Slight rain", icon: "🌦️" },
  63: { description: "Moderate rain", icon: "🌧️" },
  65: { description: "Heavy rain", icon: "🌧️" },
  66: { description: "Freezing rain", icon: "🌧️" },
  67: { description: "Heavy freezing rain", icon: "🌧️" },
  71: { description: "Slight snowfall", icon: "🌨️" },
  73: { description: "Moderate snowfall", icon: "❄️" },
  75: { description: "Heavy snowfall", icon: "❄️" },
  77: { description: "Snow grains", icon: "❄️" },
  80: { description: "Slight rain showers", icon: "🌦️" },
  81: { description: "Moderate rain showers", icon: "🌧️" },
  82: { description: "Violent rain showers", icon: "⛈️" },
  85: { description: "Snow showers", icon: "🌨️" },
  86: { description: "Heavy snow showers", icon: "❄️" },
  95: { description: "Thunderstorm", icon: "⛈️" },
  96: { description: "Thunderstorm with hail", icon: "⛈️" },
  99: { description: "Heavy thunderstorm with hail", icon: "⛈️" }
};


/* ==========================================
   SAFE ELEMENT HELPERS
========================================== */

function weatherElement(id) {
  return document.getElementById(id);
}

function setWeatherText(id, value) {
  const element = weatherElement(id);

  if (element) {
    element.textContent = value;
  }
}

function getWeatherInfo(code) {
  return WEATHER_CODES[code] || {
    description: "Weather information unavailable",
    icon: "🌤️"
  };
}

function getTemperatureUnit() {
  const select = weatherElement("temperatureUnit");

  return select ? select.value : "celsius";
}

function formatTemperature(value) {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) {
    return "--°";
  }

  const temperature = Number(value);

  if (getTemperatureUnit() === "fahrenheit") {
    return Math.round((temperature * 9 / 5) + 32) + "°F";
  }

  return Math.round(temperature) + "°C";
}


/* ==========================================
   CITY SEARCH
========================================== */

async function findWeatherCity(cityName) {

  if (!cityName || !cityName.trim()) {
    throw new Error("Please enter a city name.");
  }

  const url =
    `${GEO_API}?name=${encodeURIComponent(cityName.trim())}` +
    "&count=5&language=en&format=json";

  const response = await fetch(url);

  if (!response.ok) {
    throw new Error("City search service is unavailable.");
  }

  const data = await response.json();

  if (!data.results || data.results.length === 0) {
    throw new Error("City not found. Please try another city.");
  }

  return data.results.map(city => ({
    name: city.name,
    latitude: city.latitude,
    longitude: city.longitude,
    country: city.country || "",
    admin1: city.admin1 || "",
    timezone: city.timezone || "auto"
  }));
}


/* ==========================================
   LOAD WEATHER FOR A CITY
========================================== */

async function searchWeatherCity(cityName) {

  const message = weatherElement("searchMessage");

  try {

    if (message) {
      message.textContent = "Searching for city...";
    }

    const cities = await findWeatherCity(cityName);

    const city = cities[0];

    currentWeatherLocation = city;

    await loadWeather();

    if (message) {
      message.textContent =
        `Showing live weather for ${city.name}, ${city.country}.`;
    }

    return city;

  } catch (error) {

    if (message) {
      message.textContent = error.message;
    }

    throw error;
  }
}


/* ==========================================
   FETCH WEATHER DATA
========================================== */

async function loadWeather() {

  const refreshButton = weatherElement("refreshButton");

  if (refreshButton) {
    refreshButton.disabled = true;
    refreshButton.textContent = "Loading...";
  }

  try {

    const { latitude, longitude } = currentWeatherLocation;

    const params = new URLSearchParams({

      latitude: latitude,
      longitude: longitude,

      current: [
        "temperature_2m",
        "relative_humidity_2m",
        "apparent_temperature",
        "is_day",
        "precipitation",
        "rain",
        "weather_code",
        "cloud_cover",
        "pressure_msl",
        "wind_speed_10m",
        "wind_direction_10m"
      ].join(","),

      hourly: [
        "temperature_2m",
        "precipitation_probability",
        "weather_code",
        "relative_humidity_2m"
      ].join(","),

      daily: [
        "weather_code",
        "temperature_2m_max",
        "temperature_2m_min",
        "precipitation_probability_max",
        "sunrise",
        "sunset",
        "uv_index_max"
      ].join(","),

      timezone: "auto",
      forecast_days: "7",
      forecast_hours: "24"
    });

    const response = await fetch(`${WEATHER_API}?${params}`);

    if (!response.ok) {
      throw new Error("Weather service is temporarily unavailable.");
    }

    const data = await response.json();

    if (!data.current || !data.hourly || !data.daily) {
      throw new Error("Incomplete weather information received.");
    }

    currentWeatherData = data;

    renderCurrentWeather(data);
    renderHourlyForecast(data);
    renderDailyForecast(data);
    renderWeatherInsight(data);

    setWeatherText(
      "lastUpdated",
      "Updated: " + new Date().toLocaleTimeString()
    );

  } catch (error) {

    console.error("Weather error:", error);

    setWeatherText(
      "weatherDescription",
      "Unable to load weather"
    );

    setWeatherText(
      "searchMessage",
      error.message || "Please try again."
    );

  } finally {

    if (refreshButton) {
      refreshButton.disabled = false;
      refreshButton.textContent = "↻ Refresh";
    }
  }
}


/* ==========================================
   CURRENT WEATHER DISPLAY
========================================== */

function renderCurrentWeather(data) {

  const current = data.current;
  const weather = getWeatherInfo(current.weather_code);

  setWeatherText(
    "cityName",
    currentWeatherLocation.name
  );

  setWeatherText(
    "weatherDescription",
    currentWeatherLocation.country || "Current location"
  );

  setWeatherText(
    "weatherIcon",
    weather.icon
  );

  setWeatherText(
    "temperature",
    formatTemperature(current.temperature_2m)
  );

  setWeatherText(
    "feelsLike",
    formatTemperature(current.apparent_temperature)
  );

  setWeatherText(
    "weatherCondition",
    weather.description
  );

  setWeatherText(
    "humidity",
    current.relative_humidity_2m + "%"
  );

  setWeatherText(
    "windSpeed",
    Math.round(current.wind_speed_10m) + " km/h"
  );

  setWeatherText(
    "rainChance",
    current.precipitation + " mm"
  );

  setWeatherText(
    "pressure",
    Math.round(current.pressure_msl) + " hPa"
  );
}


/* ==========================================
   HOURLY FORECAST
========================================== */

function renderHourlyForecast(data) {

  const container = weatherElement("hourlyForecast");

  if (!container) return;

  const hourly = data.hourly;

  const now = new Date();

  let startIndex = hourly.time.findIndex(time => {
    return new Date(time) >= now;
  });

  if (startIndex === -1) {
    startIndex = 0;
  }

  const forecastHours = hourly.time.slice(
    startIndex,
    startIndex + 6
  );

  container.innerHTML = "";

  forecastHours.forEach((time, index) => {

    const actualIndex = startIndex + index;

    const weather = getWeatherInfo(
      hourly.weather_code[actualIndex]
    );

    const date = new Date(time);

    const hourLabel = date.toLocaleTimeString([], {
      hour: "numeric",
      minute: "2-digit"
    });

    const temperature = formatTemperature(
      hourly.temperature_2m[actualIndex]
    );

    const rainProbability =
      hourly.precipitation_probability[actualIndex];

    const card = document.createElement("article");

    card.className = "hour-card";

    const timeElement = document.createElement("span");
    timeElement.className = "hour-time";
    timeElement.textContent = hourLabel;

    const iconElement = document.createElement("div");
    iconElement.className = "hour-icon";
    iconElement.textContent = weather.icon;

    const tempElement = document.createElement("strong");
    tempElement.textContent = temperature;

    const rainElement = document.createElement("p");
    rainElement.className = "muted";
    rainElement.textContent = `Rain ${rainProbability ?? 0}%`;

    card.append(
      timeElement,
      iconElement,
      tempElement,
      rainElement
    );

    container.appendChild(card);
  });
}


/* ==========================================
   SEVEN DAY FORECAST
========================================== */

function renderDailyForecast(data) {

  const container = weatherElement("dailyForecast");

  if (!container) return;

  const daily = data.daily;

  container.innerHTML = "";

  daily.time.forEach((day, index) => {

    const date = new Date(day + "T12:00:00");

    const dayName = index === 0
      ? "Today"
      : date.toLocaleDateString("en-US", {
          weekday: "long"
        });

    const weather = getWeatherInfo(
      daily.weather_code[index]
    );

    const maximum = formatTemperature(
      daily.temperature_2m_max[index]
    );

    const minimum = formatTemperature(
      daily.temperature_2m_min[index]
    );

    const item = document.createElement("div");

    item.className = "daily-item";

    const dayElement = document.createElement("span");
    dayElement.className = "daily-day";
    dayElement.textContent = dayName;

    const iconElement = document.createElement("span");
    iconElement.className = "daily-icon";
    iconElement.textContent = weather.icon;

    const conditionElement = document.createElement("span");
    conditionElement.className = "daily-condition";
    conditionElement.textContent = weather.description;

    const temperatureElement = document.createElement("span");
    temperatureElement.className = "daily-temperature";
    temperatureElement.textContent =
      `${maximum} / ${minimum}`;

    item.append(
      dayElement,
      iconElement,
      conditionElement,
      temperatureElement
    );

    container.appendChild(item);
  });
}


/* ==========================================
   WEATHER INSIGHTS
========================================== */

function renderWeatherInsight(data) {

  const current = data.current;

  let insight = "Enjoy your day and stay updated.";

  if (current.precipitation > 0) {

    insight =
      "Precipitation is currently being recorded. " +
      "Consider carrying an umbrella.";

  } else if (current.wind_speed_10m > 30) {

    insight =
      "Wind speeds are elevated. Take care when outdoors.";

  } else if (current.temperature_2m > 35) {

    insight =
      "High temperatures are being recorded. " +
      "Stay hydrated and avoid prolonged heat exposure.";

  } else if (current.temperature_2m < 10) {

    insight =
      "Cool conditions are being recorded. " +
      "Consider wearing warm clothing.";

  } else {

    insight =
      "Current conditions are available. " +
      "Check the forecast before planning outdoor activities.";

  }

  setWeatherText("weatherInsight", insight);
}


/* ==========================================
   UPDATE TEMPERATURE UNIT
========================================== */

function updateWeatherUnit() {

  if (!currentWeatherData) return;

  renderCurrentWeather(currentWeatherData);
  renderHourlyForecast(currentWeatherData);
  renderDailyForecast(currentWeatherData);
}


/* ==========================================
   AUTOMATIC WEATHER REFRESH
========================================== */

function startWeatherAutoRefresh() {

  if (weatherRefreshTimer) {
    clearInterval(weatherRefreshTimer);
  }

  weatherRefreshTimer = setInterval(() => {

    loadWeather();

  }, 15 * 60 * 1000);
}


/* ==========================================
   MANUAL REFRESH
========================================== */

function refreshWeather() {
  return loadWeather();
}


/* ==========================================
   GET DEVICE LOCATION
========================================== */

function loadDefaultWeather() {

  if (!navigator.geolocation) {

    loadWeather();
    return;
  }

  navigator.geolocation.getCurrentPosition(

    async position => {

      currentWeatherLocation = {

        name: "Your Location",
        latitude: position.coords.latitude,
        longitude: position.coords.longitude,
        country: ""

      };

      await loadWeather();

    },

    () => {

      // If location permission is denied,
      // use the default city.

      loadWeather();

    },

    {
      enableHighAccuracy: false,
      timeout: 10000,
      maximumAge: 300000
    }

  );
}


/* ==========================================
   PUBLIC FUNCTIONS
========================================== */

window.searchWeatherCity = searchWeatherCity;
window.loadWeather = loadWeather;
window.refreshWeather = refreshWeather;
window.loadDefaultWeather = loadDefaultWeather;
window.updateWeatherUnit = updateWeatherUnit;
window.startWeatherAutoRefresh = startWeatherAutoRefresh;
window.getCurrentWeatherLocation = () => ({
  ...currentWeatherLocation
});
