// WeatherNow
// Flow: search -> loadWeather() -> fetchWeather() -> state.weather -> render()

// ---------- Settings ----------
const API_KEY = "your_key_here"; // paste your OpenWeatherMap key here
const BASE_URL = "https://api.openweathermap.org/data/2.5";
const MAX_HISTORY = 10;
const STORAGE = {
  unit: "weathernow-unit",
  history: "weathernow-history",
  cache: "weathernow-cache",
};

// ---------- Page elements ----------
const $ = (id) => document.getElementById(id);
const cityInput = $("city-input");
const messageBox = $("message");
const skeleton = $("skeleton");
const weatherBox = $("weather");
const notice = $("notice");

// ---------- localStorage helpers ----------
// AI-assisted: Claude — asked for safe localStorage helpers.
// localStorage only holds text, so values are converted with JSON.
// try/catch covers blocked storage or damaged data.
function readStorage(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
}

function writeStorage(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // The app still works, it just won't remember this value.
  }
}

// ---------- State ----------
// Everything that can change lives here. Temperatures are always Celsius.
const state = {
  unit: readStorage(STORAGE.unit, "C"),
  history: readStorage(STORAGE.history, []),
  weather: null, // { current, forecast, params, savedAt }
};

// Goes up by one per request, so slow old responses can be ignored.
let latestRequest = 0;

// ---------- API ----------
// AI-assisted: Claude — asked for async/await fetching with clear error messages.

// An error whose message is written for the user to read.
class WeatherError extends Error {
  constructor(message, isNetworkError = false) {
    super(message);
    this.isNetworkError = isNetworkError;
  }
}

const STATUS_MESSAGES = {
  401: "The API key isn't working. Check it in js/app.js. New keys can take a few hours to activate.",
  404: "City not found. Try a different search.",
  429: "Too many requests right now. Wait a minute, then try again.",
};

// params is { q: "Nairobi" } for a search or { lat, lon } for a location.
async function fetchJson(endpoint, params) {
  // URLSearchParams safely encodes spaces and accents in city names.
  const query = new URLSearchParams({ ...params, appid: API_KEY, units: "metric" });
  let response;

  try {
    response = await fetch(`${BASE_URL}/${endpoint}?${query}`);
  } catch {
    // fetch only throws when no response arrived at all.
    throw new WeatherError("Can't reach the weather service. Check your connection and try again.", true);
  }

  // Statuses such as 404 don't throw by themselves, so check for them.
  if (!response.ok) {
    throw new WeatherError(
      STATUS_MESSAGES[response.status] ?? "The weather service has a problem. Try again shortly."
    );
  }
  return response.json();
}

// Runs both requests at the same time instead of one after the other.
async function fetchWeather(params) {
  const [current, forecast] = await Promise.all([
    fetchJson("weather", params),
    fetchJson("forecast", params),
  ]);
  return { current, forecast, params, savedAt: Date.now() };
}

// Loads weather and decides what the page shows: results, saved data or an error.
async function loadWeather(params, { addToHistory = false } = {}) {
  if (API_KEY === "your_key_here") {
    showMessage("Add your OpenWeatherMap API key to js/app.js to get started.");
    return;
  }

  const requestId = ++latestRequest;
  showOnly(skeleton);

  try {
    const weather = await fetchWeather(params);
    if (requestId !== latestRequest) return; // a newer search has started

    state.weather = weather;
    writeStorage(STORAGE.cache, weather);
    if (addToHistory) {
      const { name, sys: { country } } = weather.current;
      saveToHistory(country ? `${name}, ${country}` : name);
    }
    render();
  } catch (error) {
    if (requestId !== latestRequest) return;

    const cached = readStorage(STORAGE.cache, null);
    if (error.isNetworkError && cached) {
      state.weather = cached;
      render();
      showOfflineNotice(cached);
    } else if (error instanceof WeatherError) {
      showMessage(error.message);
    } else {
      console.error(error);
      showMessage("Something went wrong showing this city. Try a different search.");
    }
  }
}

// ---------- Formatting ----------
// Converts only when displaying, so the toggle never needs a new request.
function formatTemp(celsius) {
  const value = state.unit === "F" ? (celsius * 9) / 5 + 32 : celsius;
  return `${Math.round(value)}°`;
}

// Shows a time as it is in the searched city, not on the user's computer.
// timestamp and offset are in seconds. Adding the city's offset and then
// formatting as UTC gives the city's local time.
function formatCityTime(timestamp, offset, options) {
  const date = new Date((timestamp + offset) * 1000);
  return new Intl.DateTimeFormat("en-GB", { ...options, timeZone: "UTC" }).format(date);
}

// "2026-12-30" in the city's local time. Used to group and compare days.
function cityDateKey(timestamp, offset) {
  return new Date((timestamp + offset) * 1000).toISOString().slice(0, 10);
}

const capitalise = (text) => text.charAt(0).toUpperCase() + text.slice(1);
const iconUrl = (icon) => `https://openweathermap.org/img/wn/${icon}@2x.png`;
const nowInSeconds = () => Math.floor(Date.now() / 1000);

// ---------- Forecast processing ----------
// AI-assisted: Claude — asked to turn 3-hourly entries into 5 daily summaries.
// The API gives 40 entries, one every 3 hours. Group them by day, then find
// each day's highest and lowest temperature.
// The current weather has the same shape as an entry, so it is added to today.
function getDailyForecast(current, { list, city: { timezone } }) {
  const days = {};
  for (const entry of [current, ...list]) {
    const key = cityDateKey(entry.dt, timezone);
    days[key] = [...(days[key] ?? []), entry];
  }

  return Object.entries(days)
    .slice(0, 5)
    .map(([key, entries]) => {
      // Use the entry closest to noon for the icon and condition.
      const hoursFromNoon = ({ dt }) => Math.abs(new Date((dt + timezone) * 1000).getUTCHours() - 12);
      const midday = entries.reduce((best, entry) =>
        hoursFromNoon(entry) < hoursFromNoon(best) ? entry : best
      );
      const [{ description, icon }] = midday.weather;
      const isToday = key === cityDateKey(nowInSeconds(), timezone);

      return {
        dayName: isToday ? "Today" : formatCityTime(midday.dt, timezone, { weekday: "long" }),
        description,
        icon: icon.replace("n", "d"), // always show the daytime icon
        high: Math.max(...entries.map(({ main }) => main.temp_max)),
        low: Math.min(...entries.map(({ main }) => main.temp_min)),
      };
    });
}

// ---------- Theme ----------
// Weather ids: 2xx storm, 3xx drizzle, 5xx rain, 6xx snow, 7xx mist,
// 800 clear, 80x clouds. Icon codes end in "n" at night, for example "01n".
function getTheme({ id, icon }) {
  if (icon.endsWith("n")) return "night";
  if (id < 600) return "rainy";
  if (id < 700) return "snowy";
  if (id === 800) return "sunny";
  return "cloudy";
}

// ---------- Rendering ----------
// Shows one of the three main areas and hides the other two.
function showOnly(element) {
  for (const area of [messageBox, skeleton, weatherBox]) {
    area.hidden = area !== element;
  }
  notice.hidden = true;
}

function showMessage(text) {
  messageBox.textContent = text;
  showOnly(messageBox);
}

function showOfflineNotice({ current, savedAt }) {
  const minutes = Math.floor((Date.now() - savedAt) / 60000);
  const age = minutes === 1 ? "1 minute" : `${minutes} minutes`;
  notice.textContent = `You're offline. Showing saved weather for ${current.name}. Last updated: ${age} ago.`;
  notice.hidden = false;
}

// Creates an element. textContent (not innerHTML) means text from the API
// or the user can never run as code.
function createElement(tag, className, text = "") {
  const element = document.createElement(tag);
  element.className = className;
  element.textContent = text;
  return element;
}

function renderTime() {
  if (!state.weather) return;
  $("local-time").textContent = formatCityTime(nowInSeconds(), state.weather.current.timezone, {
    weekday: "long",
    day: "numeric",
    month: "long",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function renderCurrent() {
  // Destructuring pulls out just the parts of the response we need.
  const {
    name,
    sys: { country },
    main: { temp, feels_like, humidity, pressure },
    wind: { speed },
    weather: [condition],
  } = state.weather.current;

  $("city-name").textContent = country ? `${name}, ${country}` : name;
  $("temperature").textContent = formatTemp(temp);
  $("description").textContent = capitalise(condition.description);
  $("weather-icon").src = iconUrl(condition.icon);
  $("feels-like").textContent = formatTemp(feels_like);
  $("humidity").textContent = `${humidity}%`;
  $("wind").textContent = `${Math.round(speed * 3.6)} km/h`; // API sends m/s
  $("pressure").textContent = `${pressure} hPa`;
  document.body.dataset.theme = getTheme(condition);
  renderTime();
}

function renderForecast() {
  const days = getDailyForecast(state.weather.current, state.weather.forecast);

  // The coldest and warmest points of all 5 days set the bar's scale.
  const coldest = Math.min(...days.map(({ low }) => low));
  const warmest = Math.max(...days.map(({ high }) => high));
  const toPercent = (temp) => ((temp - coldest) / (warmest - coldest || 1)) * 100;

  const cards = days.map(({ dayName, icon, description, high, low }) => {
    const card = createElement("li", "day");

    const image = createElement("img", "icon");
    image.src = iconUrl(icon);
    image.alt = "";
    image.width = 64;
    image.height = 64;

    const temps = createElement("p", "day-temps");
    const highText = createElement("span", "high", formatTemp(high));
    const lowText = createElement("span", "low", formatTemp(low));
    highText.title = "High";
    lowText.title = "Low";
    temps.append(highText, lowText);

    const range = createElement("div", "range");
    const fill = createElement("span", "");
    fill.style.left = `${toPercent(low)}%`;
    fill.style.right = `${100 - toPercent(high)}%`;
    range.append(fill);

    card.append(
      createElement("h3", "", dayName),
      image,
      createElement("p", "day-condition", capitalise(description)),
      temps,
      range
    );
    return card;
  });

  $("forecast-list").replaceChildren(...cards);
}

function renderUnitToggle() {
  const toggle = $("unit-toggle");
  for (const label of toggle.children) {
    label.classList.toggle("active", label.dataset.unit === state.unit);
  }
  toggle.setAttribute("aria-label", `Switch to ${state.unit === "C" ? "Fahrenheit" : "Celsius"}`);
}

function render() {
  renderCurrent();
  renderForecast();
  showOnly(weatherBox);
}

// ---------- Search history ----------
// AI-assisted: Claude — asked for a 10-item history with no duplicates.
// Puts the newest city first, removes its older copy, and keeps 10.
function saveToHistory(city) {
  state.history = [city, ...state.history.filter((item) => item !== city)].slice(0, MAX_HISTORY);
  writeStorage(STORAGE.history, state.history);
  renderHistory();
}

// Fills both the clickable chips and the autocomplete suggestions.
function renderHistory() {
  const chips = state.history.map((city) => {
    const item = document.createElement("li");
    const button = createElement("button", "chip", city);
    button.type = "button";
    button.addEventListener("click", () => searchCity(city));
    item.append(button);
    return item;
  });
  const suggestions = state.history.map((city) => {
    const option = document.createElement("option");
    option.value = city;
    return option;
  });

  $("history-list").replaceChildren(...chips);
  $("city-suggestions").replaceChildren(...suggestions);
  $("history").hidden = state.history.length === 0;
}

// ---------- User actions ----------
function searchCity(text) {
  const city = text.trim();
  if (!city) {
    latestRequest++; // cancels any search still loading
    showMessage("Type a city name to search.");
    cityInput.focus();
    return;
  }
  cityInput.value = "";
  loadWeather({ q: city }, { addToHistory: true });
}

// AI-assisted: Claude — asked for a "Use my location" button.
// The browser asks for permission, then calls one of the two functions.
function useMyLocation() {
  if (!navigator.geolocation) {
    showMessage("This browser can't share your location. Search for your city instead.");
    return;
  }

  const requestId = ++latestRequest;
  showOnly(skeleton);
  navigator.geolocation.getCurrentPosition(
    ({ coords: { latitude, longitude } }) => {
      if (requestId !== latestRequest) return; // the user searched meanwhile
      // Two decimals is about 1 km: enough for weather, and more private.
      loadWeather({ lat: latitude.toFixed(2), lon: longitude.toFixed(2) });
    },
    () => {
      if (requestId !== latestRequest) return;
      showMessage("Couldn't get your location. Allow location access, or search for your city instead.");
    },
    { timeout: 10000 }
  );
}

function toggleUnit() {
  state.unit = state.unit === "C" ? "F" : "C";
  writeStorage(STORAGE.unit, state.unit);
  renderUnitToggle();
  if (state.weather) {
    // Only redraw the numbers. No request, and any notice stays visible.
    renderCurrent();
    renderForecast();
  }
}

function clearHistory() {
  state.history = [];
  writeStorage(STORAGE.history, state.history);
  renderHistory();
}

// ---------- Start ----------
$("search-form").addEventListener("submit", (event) => {
  event.preventDefault(); // stop the form from reloading the page
  searchCity(cityInput.value);
});
$("unit-toggle").addEventListener("click", toggleUnit);
$("location-button").addEventListener("click", useMyLocation);
$("clear-history").addEventListener("click", clearHistory);

renderUnitToggle();
renderHistory();
setInterval(renderTime, 10000); // keeps the clock right

// Reopen the last place viewed. If offline, this shows the saved copy.
const lastWeather = readStorage(STORAGE.cache, null);
if (lastWeather) loadWeather(lastWeather.params);
