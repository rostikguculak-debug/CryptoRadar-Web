
const coins = [
  { id: "bitcoin", name: "Bitcoin", symbol: "BTC" },
  { id: "ethereum", name: "Ethereum", symbol: "ETH" },
  { id: "solana", name: "Solana", symbol: "SOL" }
];

const coinList = document.getElementById("coin-list");
const chartStatus = document.getElementById("chart-status");
const selectedPrice = document.getElementById("selected-price");
const selectedChange = document.getElementById("selected-change");

const PRICE_CACHE_TIME = 2 * 60 * 1000;
const CHART_CACHE_TIME = 10 * 60 * 1000;

let selectedCoin = "bitcoin";
let selectedDays = 1;
let priceChart = null;

let priceCache = null;
let priceRequest = null;

const chartCache = new Map();
const chartRequests = new Map();

let chartRequestId = 0;
let chartTimer = null;

function formatPrice(price) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: price < 1 ? 4 : 2
  }).format(price);
}


let nextApiRequestAt = 0;
let apiBlockedUntil = 0;
let apiQueue = Promise.resolve();

function wait(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function fetchJSON(url) {
  const request = async () => {
    const delay = Math.max(
      0,
      nextApiRequestAt - Date.now(),
      apiBlockedUntil - Date.now()
    );

    if (delay > 0) {
      await wait(delay);
    }

    if (Date.now() < apiBlockedUntil) {
      throw new Error(
        "CoinGecko временно ограничил запросы. Попробуй позже."
      );
    }

    nextApiRequestAt = Date.now() + 12000;

    let response;

    try {
      response = await fetch(url);
    } catch (error) {
      apiBlockedUntil = Date.now() + 65000;

      throw new Error(
        "API временно недоступен. Подожди около минуты."
      );
    }

    if (response.status === 429) {
      apiBlockedUntil = Date.now() + 65000;

      throw new Error(
        "Превышен лимит CoinGecko. Подожди около минуты."
      );
    }

    if (!response.ok) {
      throw new Error(`Ошибка сервера: ${response.status}`);
    }

    return await response.json();
  };

  const pending = apiQueue.then(request, request);

  apiQueue = pending.catch(() => {});

  return pending;
}


// Отображение текущих цен
function renderPrices(data) {
  coinList.innerHTML = coins.map(coin => {
    const info = data[coin.id];

    if (!info || typeof info.usd !== "number") {
      return "";
    }

    const change = info.usd_24h_change ?? 0;
    const changeClass = change >= 0 ? "positive" : "negative";
    const sign = change >= 0 ? "+" : "";

    return `
      <div class="coin">
        <div>
          <div class="coin-name">${coin.name}</div>
          <div class="coin-symbol">${coin.symbol}</div>
        </div>
        <div>
          <div class="coin-price">${formatPrice(info.usd)}</div>
          <div class="coin-change ${changeClass}">
            ${sign}${change.toFixed(2)}%
          </div>
        </div>
      </div>
    `;
  }).join("");
}

// Загрузка текущих цен с кэшированием
async function loadPrices() {
  const now = Date.now();

  if (priceCache && now - priceCache.time < PRICE_CACHE_TIME) {
    renderPrices(priceCache.data);
    return;
  }

  if (priceRequest) {
    return priceRequest;
  }

  const ids = coins.map(coin => coin.id).join(",");

  priceRequest = (async () => {
    try {
      const data = await fetchJSON(
        `https://api.coingecko.com/api/v3/simple/price?ids=${ids}&vs_currencies=usd&include_24hr_change=true`
      );

      priceCache = {
        data,
        time: Date.now()
      };

      renderPrices(data);

    } catch (error) {
      console.error("Ошибка загрузки цен:", error);

      if (!priceCache) {
        coinList.innerHTML =
          `<div class="error">${error.message}</div>`;
      }
    } finally {
      priceRequest = null;
    }
  })();

  return priceRequest;
}

// Получение исторических данных с кэшированием
async function getChartData(coin, days) {
  const key = `${coin}_${days}`;
  const now = Date.now();

  const cached = chartCache.get(key);

  if (cached && now - cached.time < CHART_CACHE_TIME) {
    return cached.data;
  }

  if (chartRequests.has(key)) {
    return chartRequests.get(key);
  }

  const request = (async () => {
    const data = await fetchJSON(
      `https://api.coingecko.com/api/v3/coins/${coin}/market_chart?vs_currency=usd&days=${days}`
    );

    if (!data.prices || data.prices.length === 0) {
      throw new Error("Исторические данные отсутствуют.");
    }

    chartCache.set(key, {
      data,
      time: Date.now()
    });

    return data;
  })();

  chartRequests.set(key, request);

  try {
    return await request;
  } finally {
    chartRequests.delete(key);
  }
}

// Построение графика
async function loadChart(requestId) {
  const coin = selectedCoin;
  const days = selectedDays;

  try {
    chartStatus.textContent = "Загружаем график...";

    const data = await getChartData(coin, days);

    // Игнорируем устаревшие ответы
    if (requestId !== chartRequestId) {
      return;
    }

    const labels = data.prices.map(item => {
      const date = new Date(item[0]);

      if (days === 1) {
        return date.toLocaleTimeString("ru-RU", {
          hour: "2-digit",
          minute: "2-digit"
        });
      }

      return date.toLocaleDateString("ru-RU", {
        day: "2-digit",
        month: "2-digit"
      });
    });

    const values = data.prices.map(item => item[1]);

    const firstPrice = values[0];
    const latestPrice = values[values.length - 1];

    if (firstPrice > 0) {
      const periodChange =
        ((latestPrice - firstPrice) / firstPrice) * 100;

      selectedPrice.textContent = formatPrice(latestPrice);

      selectedChange.textContent =
        `${periodChange >= 0 ? "+" : ""}${periodChange.toFixed(2)}% за период`;

      selectedChange.className =
        periodChange >= 0 ? "positive" : "negative";
    }

    if (!window.Chart) {
      throw new Error("Библиотека графиков не загрузилась.");
    }

    if (priceChart) {
      priceChart.destroy();
    }

    const ctx = document.getElementById("price-chart");

    priceChart = new Chart(ctx, {
      type: "line",
      data: {
        labels,
        datasets: [{
          label: coin.toUpperCase(),
          data: values,
          borderColor: "#62e6a5",
          backgroundColor: "rgba(98, 230, 165, 0.12)",
          borderWidth: 2,
          fill: true,
          tension: 0.35,
          pointRadius: 0
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: {
          intersect: false,
          mode: "index"
        },
        plugins: {
          legend: {
            display: false
          }
        },
        scales: {
          x: {
            ticks: {
              color: "#8792a8",
              maxTicksLimit: 5
            },
            grid: {
              display: false
            }
          },
          y: {
            ticks: {
              color: "#8792a8",
              callback: value => "$" + Number(value).toLocaleString()
            },
            grid: {
              color: "rgba(135, 146, 168, 0.12)"
            }
          }
        }
      }
    });

    chartStatus.textContent = "График успешно загружен";

  } catch (error) {
    if (requestId !== chartRequestId) {
      return;
    }

    chartStatus.textContent = error.message;
    console.error("Ошибка графика:", error);
  }
}

// Отложенный запуск графика
function scheduleChartLoad() {
  chartRequestId++;

  const currentRequestId = chartRequestId;

  clearTimeout(chartTimer);

  chartStatus.textContent = "Подготавливаем график...";

  chartTimer = setTimeout(() => {
    loadChart(currentRequestId);
  }, 400);
}

// Переключение криптовалют
document.querySelectorAll(".coin-tab").forEach(button => {
  button.addEventListener("click", () => {
    const coin = button.dataset.coin;

    if (!coins.some(item => item.id === coin)) {
      return;
    }

    selectedCoin = coin;

    document.querySelectorAll(".coin-tab").forEach(item => {
      item.classList.toggle("active", item === button);
    });

    scheduleChartLoad();
  });
});

// Переключение периода
document.querySelectorAll(".period-tab").forEach(button => {
  button.addEventListener("click", () => {
    const days = Number(button.dataset.days);

    if (![1, 7, 30].includes(days)) {
      return;
    }

    selectedDays = days;

    document.querySelectorAll(".period-tab").forEach(item => {
      item.classList.toggle("active", item === button);
    });

    scheduleChartLoad();
  });
});

// Telegram Mini App
if (window.Telegram && window.Telegram.WebApp) {
  window.Telegram.WebApp.ready();
  window.Telegram.WebApp.expand();
}

// Запуск приложения
loadPrices();
scheduleChartLoad();

// Обновление цен раз в минуту
setInterval(loadPrices, 60000);const alertCoin = document.getElementById("alert-coin");
const alertPrice = document.getElementById("alert-price");
const alertDirection = document.getElementById("alert-direction");
const alertStatus = document.getElementById("alert-form-status");

const coinNames = {
  bitcoin: "Bitcoin",
  ethereum: "Ethereum",
  solana: "Solana"
};

function sendAlertAction(payload) {
  const telegramApp =
    window.Telegram && window.Telegram.WebApp;

  if (
    !telegramApp ||
    typeof telegramApp.sendData !== "function"
  ) {
    alertStatus.textContent =
      "Открой CryptoRadar через кнопку в чате бота.";
    return;
  }

  try {
    telegramApp.sendData(JSON.stringify(payload));
  } catch (error) {
    console.error("Ошибка отправки:", error);
    alertStatus.textContent =
      "Не удалось отправить запрос. Попробуй ещё раз.";
  }
}

document
  .getElementById("create-alert-btn")
  .addEventListener("click", () => {
    const coinId = alertCoin.value;
    const targetPrice = Number(alertPrice.value);
    const direction = alertDirection.value;

    if (!Number.isFinite(targetPrice) || targetPrice <= 0) {
      alertStatus.textContent =
        "Введи корректную цену больше нуля.";
      return;
    }

    if (!coinNames[coinId]) {
      alertStatus.textContent =
        "Выбери поддерживаемую криптовалюту.";
      return;
    }

    if (!["up", "down"].includes(direction)) {
      alertStatus.textContent =
        "Выбери условие уведомления.";
      return;
    }

    sendAlertAction({
      action: "create_alert",
      coin_id: coinId,
      coin_name: coinNames[coinId],
      target_price: targetPrice,
      direction: direction
    });
  });

document
  .getElementById("show-alerts-btn")
  .addEventListener("click", () => {
    sendAlertAction({
      action: "list_alerts"
    });
  });

document
  .getElementById("delete-alerts-btn")
  .addEventListener("click", () => {
    const confirmed = window.confirm(
      "Удалить все активные уведомления?"
    );

    if (!confirmed) return;

    sendAlertAction({
      action: "delete_alerts"
    });
  });
