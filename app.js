
const coins = [
  { id: "bitcoin", name: "Bitcoin", symbol: "BTC" },
  { id: "ethereum", name: "Ethereum", symbol: "ETH" },
  { id: "solana", name: "Solana", symbol: "SOL" }
];

const coinList = document.getElementById("coin-list");
const chartStatus = document.getElementById("chart-status");
const selectedPrice = document.getElementById("selected-price");
const selectedChange = document.getElementById("selected-change");

let selectedCoin = "bitcoin";
let selectedDays = 1;
let priceChart = null;

function formatPrice(price) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: price < 1 ? 4 : 2
  }).format(price);
}

// Загрузка текущих цен
async function loadPrices() {
  try {
    const ids = coins.map(coin => coin.id).join(",");

    const response = await fetch(
      `https://api.coingecko.com/api/v3/simple/price?ids=${ids}&vs_currencies=usd&include_24hr_change=true`
    );

    if (!response.ok) {
      throw new Error(`Ошибка загрузки цен: ${response.status}`);
    }

    const data = await response.json();

    coinList.innerHTML = coins.map(coin => {
      const info = data[coin.id];

      if (!info) return "";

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

  } catch (error) {
    coinList.innerHTML =
      '<div class="error">Не удалось загрузить цены. Попробуй позже.</div>';
    console.error(error);
  }
}

// Загрузка исторических цен
async function loadChart() {
  try {
    chartStatus.textContent = "Загружаем график...";

    const response = await fetch(
      `https://api.coingecko.com/api/v3/coins/${selectedCoin}/market_chart?vs_currency=usd&days=${selectedDays}`
    );

    if (!response.ok) {
      throw new Error(`Ошибка загрузки графика: ${response.status}`);
    }

    const data = await response.json();

    if (!data.prices || data.prices.length === 0) {
      throw new Error("Исторические данные отсутствуют");
    }

    const labels = data.prices.map(item => {
      const date = new Date(item[0]);

      if (selectedDays === 1) {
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

const periodChange =
  ((latestPrice - firstPrice) / firstPrice) * 100;

selectedPrice.textContent = formatPrice(latestPrice);

selectedChange.textContent =
  `${periodChange >= 0 ? "+" : ""}${periodChange.toFixed(2)}% за период`;

selectedChange.className =
  periodChange >= 0 ? "positive" : "negative";


    if (priceChart) {
      priceChart.destroy();
    }

    const ctx = document.getElementById("price-chart");

    priceChart = new Chart(ctx, {
      type: "line",
      data: {
        labels,
        datasets: [{
          label: selectedCoin.toUpperCase(),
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
    chartStatus.textContent =
      "Не удалось загрузить график. Попробуй позже.";
    console.error("Ошибка графика:", error);
  }
}

// Переключение криптовалют
document.querySelectorAll(".coin-tab").forEach(button => {
  button.addEventListener("click", () => {
    document.querySelectorAll(".coin-tab").forEach(item => {
      item.classList.remove("active");
    });

    button.classList.add("active");
    selectedCoin = button.dataset.coin;
    loadChart();
  });
});

// Переключение периода
document.querySelectorAll(".period-tab").forEach(button => {
  button.addEventListener("click", () => {
    document.querySelectorAll(".period-tab").forEach(item => {
      item.classList.remove("active");
    });

    button.classList.add("active");
    selectedDays = Number(button.dataset.days);
    loadChart();
  });
});

// Telegram Mini App
if (window.Telegram && window.Telegram.WebApp) {
  window.Telegram.WebApp.ready();
  window.Telegram.WebApp.expand();
}

// Запуск приложения
loadPrices();
loadChart();

setInterval(loadPrices, 60000);
