# WeatherNow

A weather dashboard that shows current conditions and a 5-day forecast for any city, using live data from OpenWeatherMap.

**Live URL:** TODO: add your Vercel link

**Screenshot:** TODO: save one as `images/screenshot.png`, then replace this line with `![WeatherNow](images/screenshot.png)`

## Features

- City search with suggestions from the last 10 searches
- Temperature, "feels like", humidity, wind speed and pressure
- 5-day forecast, with bars comparing each day's temperature range
- Celsius/Fahrenheit toggle that is remembered and needs no new request
- Loading placeholders and clear error messages
- Background that changes with the weather and at night
- "Use my location" button
- Saved weather shown when there is no connection

## Tech stack

HTML5, CSS3, vanilla JavaScript, OpenWeatherMap API, localStorage. Deployed on Vercel.

## API setup

1. Sign up at [openweathermap.org](https://openweathermap.org/) and open "API keys" in your profile.
2. Copy your key. New keys can take a few hours to activate.
3. In `js/app.js`, replace `your_key_here` with your key.

## Run locally

```bash
git clone https://github.com/YOUR-USERNAME/week-3-weather-dashboard.git
cd week-3-weather-dashboard
npx serve
```

Open the address it prints. The VS Code Live Server extension works too.

## Good to know

- The free forecast covers 5 days from now in 3-hour steps, so today's high and low cover now until midnight, not the whole day.
- Offline mode saves the weather data, not the page itself. Keep the tab open to see it.

## AI usage

Built with help from Claude. AI-assisted sections are marked with comments in the code.
