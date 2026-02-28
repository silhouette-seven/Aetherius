// --- CONFIGURATION ---
let GEMINI_API_KEY = localStorage.getItem('aetherius_api_key');
if (!GEMINI_API_KEY) {
    GEMINI_API_KEY = prompt("Please enter your Gemini API Key to use the Aetherius Capital Strategy Room:\n\nIf you don't have one, get it from https://aistudio.google.com/app/apikey");
    if (GEMINI_API_KEY) {
        localStorage.setItem('aetherius_api_key', GEMINI_API_KEY);
    }
}
const GEMINI_API_URL = `https://generativelanguage.googleapis.com/v1beta/models/gemini-3-flash-preview:generateContent?key=${GEMINI_API_KEY}`;
const INITIAL_CASH = 1000000;
const INDIAN_MARKET_INDEX = 'BSESN'; // S&P BSE SENSEX
const INDIAN_STOCKS = ['RELIANCE.BSE', 'TCS.BSE', 'HDFCBANK.BSE', 'ICICIBANK.BSE', 'INFY.BSE', 'HINDUNILVR.BSE', 'ITC.BSE', 'SBIN.BSE', 'BAJFINANCE.BSE', 'KOTAKBANK.BSE'];
const AI_ANALYSIS_DELAY = 20000; // 20 seconds between analyses
const PRICE_UPDATE_INTERVAL = 3000; // 3 seconds for price updates

// --- STATE MANAGEMENT ---
const state = {
    currentPage: 'dashboard',
    portfolio: {
        cash: INITIAL_CASH,
        holdings: {} // e.g. { 'RELIANCE.BSE': { quantity: 10, avgCost: 2800.00 } }
    },
    currentStock: {},
    isAiLoopRunning: false,
    aiLoopTimeoutId: null,
    aiRecommendations: { buy: new Map(), sell: new Map(), hold: new Map() },
    isAutoModeActive: false,
    aiChatHistory: [], // To persist chat logs
};

// --- UI ELEMENTS ---
const mainContent = document.getElementById('main-content');
const portfolioValueEl = document.getElementById('portfolio-value');
const cashValueEl = document.getElementById('cash-value');
const tradeModal = document.getElementById('trade-modal');
const closeModalBtn = document.getElementById('close-modal-btn');
const quantityInput = document.getElementById('quantity');
const buyBtn = document.getElementById('buy-btn');
const sellBtn = document.getElementById('sell-btn');

// --- MARKET SIMULATOR ---
const MarketSimulator = {
    _stockProfiles: new Map(),
    _companyDetails: {
        'RELIANCE.BSE': { name: 'Reliance Industries Ltd', sector: 'Energy', industry: 'Oil & Gas Refining & Marketing', basePrice: 2900 },
        'TCS.BSE': { name: 'Tata Consultancy Services Ltd', sector: 'Technology', industry: 'IT Services & Consulting', basePrice: 3800 },
        'HDFCBANK.BSE': { name: 'HDFC Bank Ltd', sector: 'Financials', industry: 'Banks', basePrice: 1500 },
        'ICICIBANK.BSE': { name: 'ICICI Bank Ltd', sector: 'Financials', industry: 'Banks', basePrice: 1100 },
        'INFY.BSE': { name: 'Infosys Ltd', sector: 'Technology', industry: 'IT Services & Consulting', basePrice: 1600 },
        'HINDUNILVR.BSE': { name: 'Hindustan Unilever Ltd', sector: 'Consumer Staples', industry: 'Household & Personal Products', basePrice: 2400 },
        'ITC.BSE': { name: 'ITC Ltd', sector: 'Consumer Staples', industry: 'Tobacco', basePrice: 430 },
        'SBIN.BSE': { name: 'State Bank of India', sector: 'Financials', industry: 'Banks', basePrice: 830 },
        'BAJFINANCE.BSE': { name: 'Bajaj Finance Ltd', sector: 'Financials', industry: 'Consumer Finance', basePrice: 7200 },
        'KOTAKBANK.BSE': { name: 'Kotak Mahindra Bank Ltd', sector: 'Financials', industry: 'Banks', basePrice: 1750 },
        'BSESN': { name: 'S&P BSE SENSEX', sector: 'Index', industry: 'Market Index', basePrice: 74000 }
    },
    initialize() {
        INDIAN_STOCKS.forEach(s => this.getStockData(s));
        this.getStockData(INDIAN_MARKET_INDEX);
    },
    _generateRandomWalk(days, basePrice, volatility = 0.05) {
        const series = {};
        let currentDate = new Date();
        let currentPrice = basePrice;
        for (let i = 0; i < days; i++) {
            const dateStr = currentDate.toISOString().split('T')[0];
            const change = currentPrice * (Math.random() - 0.49) * volatility;
            currentPrice += change;
            series[dateStr] = { '4. close': currentPrice.toFixed(2) };
            currentDate.setDate(currentDate.getDate() - 1);
        }
        return series;
    },
    getStockData(symbol) {
        if (this._stockProfiles.has(symbol)) return this._stockProfiles.get(symbol);

        const details = this._companyDetails[symbol];
        if (!details) return null;

        const basePrice = details.basePrice;
        const price = basePrice * (1 + (Math.random() - 0.5) * 0.1);
        const change = price * (Math.random() - 0.5) * 0.06;
        const changePercent = (change / (price - change)) * 100;

        const stockData = {
            overview: {
                Name: details.name, Symbol: symbol, Sector: details.sector, Industry: details.industry,
                MarketCapitalization: (price * 1e8).toString(), PERatio: (15 + Math.random() * 20).toFixed(2), EPS: (price / (15 + Math.random() * 20)).toFixed(2),
                '52WeekHigh': (basePrice * 1.2).toFixed(2), '52WeekLow': (basePrice * 0.8).toFixed(2), AnalystTargetPrice: (price * 1.1).toFixed(2),
                Description: `This is a simulated description for ${details.name}. It operates in the ${details.industry} industry within the ${details.sector} sector. This data is for demonstration purposes only.`
            },
            quote: {
                '01. symbol': symbol, '05. price': price.toFixed(2), '09. change': change.toFixed(2),
                '10. change percent': `${changePercent.toFixed(2)}%`, '06. volume': Math.floor(100000 + Math.random() * 2000000).toString(),
            },
            timeSeries: { 'Time Series (Daily)': this._generateRandomWalk(100, basePrice) }
        };
        this._stockProfiles.set(symbol, stockData);
        return stockData;
    },
    updateAllPrices() {
        for (const [symbol, data] of this._stockProfiles.entries()) {
            const oldPrice = parseFloat(data.quote['05. price']);
            const change = oldPrice * (Math.random() - 0.5) * 0.01; // Smaller, more realistic tick change
            const newPrice = oldPrice + change;

            data.quote['05. price'] = newPrice.toFixed(2);
            data.quote['09. change'] = (parseFloat(data.quote['09. change']) + change).toFixed(2);
            const oldPercent = parseFloat(data.quote['10. change percent']);
            const newPercent = oldPercent + (change / oldPrice * 100);
            data.quote['10. change percent'] = `${newPercent.toFixed(2)}%`;
        }
    }
};

// --- API & SIMULATION WRAPPERS ---
const fetchWithExponentialBackoff = async (url, options, retries = 3, initialDelay = 1000) => {
    let delay = initialDelay;
    for (let i = 0; i < retries; i++) {
        try {
            const response = await fetch(url, options);
            if (response.ok) return response;
            if (response.status >= 400 && response.status < 500) throw new Error(`Gemini API Client Error: ${response.status}`);
        } catch (error) { }
        await new Promise(resolve => setTimeout(resolve, delay));
        delay *= 2;
    }
    throw new Error(`Gemini API request failed after ${retries} attempts.`);
};

const api = {
    getIndianMarketOverview: async () => {
        const allStocks = INDIAN_STOCKS.map(symbol => {
            const data = MarketSimulator.getStockData(symbol);
            return {
                ticker: data.quote['01. symbol'], price: parseFloat(data.quote['05. price']),
                change_percentage: parseFloat(data.quote['10. change percent'].replace('%', '')),
                volume: parseInt(data.quote['06. volume'])
            };
        });
        return {
            top_gainers: [...allStocks].sort((a, b) => b.change_percentage - a.change_percentage),
            top_losers: [...allStocks].sort((a, b) => a.change_percentage - b.change_percentage),
            most_actively_traded: [...allStocks].sort((a, b) => b.volume - a.volume),
        };
    },
    getStockDetail: (symbol) => MarketSimulator.getStockData(symbol),
    getStockQuote: (symbol) => ({ 'Global Quote': MarketSimulator.getStockData(symbol)?.quote }),
    getIndexTimeSeries: () => MarketSimulator.getStockData(INDIAN_MARKET_INDEX).timeSeries,
    generateAIDiscussion: async (symbol, stockData) => {
        const systemPrompt = `
                    You are a team of elite financial analysts at Aetherius Capital. Your task is to hold a simulated discussion about an Indian stock and provide a recommendation.

                    Rules:
                    1.  Follow Personas: Strictly adhere to your designated persona.
                    2.  Be Interactive: Reference, build upon, or counter points made by others.
                    3.  Follow Order: The conversation MUST follow this order: Quant -> Macroeconomist -> Risk Manager -> Lead Analyst.
                    4.  Final Recommendation Format: The Lead Analyst's final line MUST start with "DECISION:", followed by BUY, HOLD, or SELL, and then the justification. Example: "Lead Analyst: DECISION: BUY - The company's strong fundamentals and positive sector outlook outweigh the current market risks."

                    Personas:
                    - Quantitative Analyst ('Quant'): Start by stating the key metrics (P/E, EPS, 52-week range) as objective facts.
                    - Macroeconomist: Provide context on the stock's sector and relevant Indian economic trends.
                    - Risk Manager: Challenge the previous points, highlighting potential downsides and risks.
                    - Lead Analyst: Synthesize all viewpoints and deliver the final, decisive recommendation using the specified format.
                `;
        const userQuery = `Conduct a strategy session for ${symbol} using the provided data. Follow all rules. Do not include any markdown characters like '*' in your response.`;

        const payload = {
            contents: [{ parts: [{ text: userQuery }, { text: `Stock Data: ${JSON.stringify(stockData)}` }] }],
            systemInstruction: { parts: [{ text: systemPrompt }] },
        };

        try {
            const response = await fetchWithExponentialBackoff(GEMINI_API_URL, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            });
            const result = await response.json();
            return result.candidates?.[0]?.content?.parts?.[0]?.text || "No response from AI agents.";
        } catch (error) {
            return "The AI discussion room is temporarily unavailable. Please try again later.";
        }
    }
};

// --- RENDERING ---
const formatCurrency = (amount) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(amount);
const formatPercent = (percent) => `${parseFloat(percent).toFixed(2)}%`;
const formatLargeNumber = (num) => {
    if (!num || isNaN(num)) return 'N/A';
    num = Number(num);
    if (num >= 1e12) return `₹${(num / 1e12).toFixed(2)}T`;
    if (num >= 1e9) return `₹${(num / 1e9).toFixed(2)}B`;
    if (num >= 1e7) return `₹${(num / 1e7).toFixed(2)}Cr`;
    if (num >= 1e6) return `₹${(num / 1e6).toFixed(2)}M`;
    return num.toLocaleString('en-IN');
};

const render = {
    loading: () => { mainContent.innerHTML = `<div class="flex justify-center items-center h-full"><div class="animate-spin rounded-full h-32 w-32 border-t-2 border-b-2 border-blue-500"></div></div>`; },
    dashboard: () => {
        mainContent.innerHTML = `
                    <div class="fade-in">
                        <h1 class="text-3xl font-bold mb-2">Welcome to Aetherius Capital</h1>
                        <p class="text-gray-400 mb-8">Your AI-powered edge in the Indian financial markets.</p>
                        <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                             <div class="bg-gray-800 p-6 rounded-lg border border-gray-700 cursor-pointer hover:bg-gray-700/50 transition-colors" onclick="window.location.hash='#ai-strategy-room'">
                                <h2 class="text-xl font-semibold mb-2 text-purple-400">AI Strategy Room</h2>
                                <p class="text-gray-400">Watch our AI team analyze the market in real-time.</p>
                            </div>
                            <div class="bg-gray-800 p-6 rounded-lg border border-gray-700 cursor-pointer hover:bg-gray-700/50 transition-colors" onclick="window.location.hash='#market'">
                                <h2 class="text-xl font-semibold mb-2 text-blue-400">Market Overview</h2>
                                <p class="text-gray-400">View top gainers, losers, and active stocks.</p>
                            </div>
                            <div class="bg-gray-800 p-6 rounded-lg border border-gray-700 cursor-pointer hover:bg-gray-700/50 transition-colors" onclick="window.location.hash='#portfolio'">
                                <h2 class="text-xl font-semibold mb-2 text-green-400">My Portfolio</h2>
                                <p class="text-gray-400">Analyze your holdings and track performance.</p>
                            </div>
                        </div>
                    </div>
                `;
    },
    marketOverview: async () => {
        const data = await api.getIndianMarketOverview();
        const indexData = await api.getIndexTimeSeries();

        const createStockList = (title, stocks) => `
                    <div class="bg-gray-800/50 p-6 rounded-lg border border-gray-700/50">
                        <h2 class="text-xl font-semibold mb-4 text-white">${title}</h2>
                        <ul class="space-y-3">
                            ${stocks.slice(0, 5).map(stock => `
                                <li class="flex justify-between items-center p-3 rounded-md hover:bg-gray-700/60 transition-colors duration-200 cursor-pointer" onclick="handleStockClick('${stock.ticker}')">
                                    <div><p class="font-bold">${stock.ticker.replace('.BSE', '')}</p></div>
                                    <div class="text-right">
                                        <p class="font-semibold">${formatCurrency(stock.price)}</p>
                                        <p class="text-sm ${stock.change_percentage < 0 ? 'text-red-400' : 'text-green-400'}">${formatPercent(stock.change_percentage)}</p>
                                    </div>
                                </li>`).join('')}
                        </ul>
                    </div>`;

        mainContent.innerHTML = `
                    <div class="fade-in">
                        <h1 class="text-3xl font-bold mb-6">Indian Market Overview</h1>
                        <div class="bg-gray-800/50 p-6 rounded-lg border border-gray-700/50 mb-6 h-96"><canvas id="marketChart"></canvas></div>
                        <div id="market-lists" class="grid grid-cols-1 lg:grid-cols-3 gap-6">
                            ${createStockList('Top Gainers', data.top_gainers)}
                            ${createStockList('Top Losers', data.top_losers)}
                            ${createStockList('Most Active', data.most_actively_traded)}
                        </div>
                    </div>`;
        if (indexData && indexData['Time Series (Daily)']) renderChart('marketChart', INDIAN_MARKET_INDEX, indexData);
    },
    stockDetail: async (symbol) => {
        const stockFullData = api.getStockDetail(symbol);
        if (!stockFullData) {
            mainContent.innerHTML = `<p class="text-red-400">Could not fetch data for ${symbol}.</p>`; return;
        }

        state.currentStock = { symbol, quote: stockFullData.quote, overview: stockFullData.overview };
        const { quote, overview } = state.currentStock;
        const change = parseFloat(quote['09. change']);
        const changeClass = change >= 0 ? 'text-green-400' : 'text-red-400';

        mainContent.innerHTML = `
                    <div class="fade-in">
                        <div class="flex flex-col md:flex-row justify-between items-start mb-6">
                            <div>
                                <h1 class="text-4xl font-bold">${overview.Name} (${symbol.replace('.BSE', '')})</h1>
                                <p class="text-lg text-gray-400">${overview.Sector} | ${overview.Industry}</p>
                            </div>
                            <div class="text-right mt-4 md:mt-0">
                                <p class="text-4xl font-bold" id="stock-detail-price">${formatCurrency(quote['05. price'])}</p>
                                <p class="text-xl ${changeClass}" id="stock-detail-change">${change >= 0 ? '+' : ''}${formatCurrency(change)} (${formatPercent(quote['10. change percent'])})</p>
                            </div>
                        </div>
                        <div class="bg-gray-800/50 p-6 rounded-lg border border-gray-700/50 mb-6 h-96"><canvas id="stockChart"></canvas></div>
                        <div class="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-6">
                            <div class="bg-gray-800/50 p-6 rounded-lg border border-gray-700/50 col-span-1 lg:col-span-2">
                                <h2 class="text-xl font-semibold mb-4">Key Metrics</h2>
                                <div class="grid grid-cols-2 md:grid-cols-3 gap-4 text-sm">
                                    ${metricItem('Market Cap', formatLargeNumber(overview.MarketCapitalization))} ${metricItem('P/E Ratio', overview.PERatio)}
                                    ${metricItem('EPS', overview.EPS)} ${metricItem('52 Week High', formatCurrency(overview['52WeekHigh']))}
                                    ${metricItem('52 Week Low', formatCurrency(overview['52WeekLow']))} ${metricItem('Analyst Target', formatCurrency(overview.AnalystTargetPrice))}
                                </div>
                            </div>
                            <div class="bg-gray-800/50 p-6 rounded-lg border border-gray-700/50 flex flex-col justify-center space-y-4">
                                <button id="open-trade-modal-btn" class="w-full bg-blue-600 hover:bg-blue-700 text-white font-bold py-3 px-4 rounded-lg transition-colors duration-200">Trade</button>
                                <button id="manual-ai-btn" class="w-full bg-purple-600 hover:bg-purple-700 text-white font-bold py-3 px-4 rounded-lg transition-colors duration-200">Start AI Discussion</button>
                            </div>
                        </div>
                         <div id="manual-ai-discussion-room" class="bg-gray-800/50 p-6 rounded-lg border border-gray-700/50 mb-6 hidden"></div>
                        <div class="bg-gray-800/50 p-6 rounded-lg border border-gray-700/50 mb-6">
                            <h2 class="text-xl font-semibold mb-4">About ${overview.Name}</h2>
                            <p class="text-gray-300 leading-relaxed">${overview.Description || 'No description available.'}</p>
                        </div>
                    </div>`;

        if (stockFullData.timeSeries) renderChart('stockChart', symbol, stockFullData.timeSeries);
        document.getElementById('open-trade-modal-btn').addEventListener('click', () => openTradeModal(symbol, quote['05. price']));
        document.getElementById('manual-ai-btn').addEventListener('click', () => startManualAIDiscussion(symbol));
    },
    portfolio: async () => {
        let content = `
                    <h1 class="text-3xl font-bold mb-6">My Portfolio</h1>
                    <div id="portfolio-table-container" class="bg-gray-800/50 rounded-lg border border-gray-700/50 overflow-hidden"></div>`;
        mainContent.innerHTML = `<div class="fade-in">${content}</div>`;
        await render.updatePortfolioTable();
    },
    updatePortfolioTable: async () => {
        const container = document.getElementById('portfolio-table-container');
        if (!container) return;

        let tableContent = `
                    <table class="w-full text-left">
                        <thead class="bg-gray-700/50"><tr>
                            <th class="p-4">Symbol</th><th class="p-4">Quantity</th><th class="p-4">Avg Cost</th>
                            <th class="p-4">Current Price</th><th class="p-4">Market Value</th><th class="p-4">Total P/L</th>
                        </tr></thead><tbody>`;

        const holdings = state.portfolio.holdings;
        if (Object.keys(holdings).length === 0) {
            tableContent += `<tr><td colspan="6" class="text-center p-8 text-gray-400">You have no holdings.</td></tr>`;
        } else {
            for (const symbol in holdings) {
                const holding = holdings[symbol];
                const quoteData = api.getStockQuote(symbol);
                const currentPrice = parseFloat(quoteData['Global Quote']['05. price']);
                const marketValue = holding.quantity * currentPrice;
                const pnl = marketValue - (holding.quantity * holding.avgCost);
                tableContent += `
                            <tr class="border-t border-gray-700/50 hover:bg-gray-700/30 cursor-pointer" onclick="handleStockClick('${symbol}')">
                                <td class="p-4 font-bold">${symbol.replace('.BSE', '')}</td><td class="p-4">${holding.quantity}</td>
                                <td class="p-4">${formatCurrency(holding.avgCost)}</td><td class="p-4">${formatCurrency(currentPrice)}</td>
                                <td class="p-4">${formatCurrency(marketValue)}</td><td class="p-4 ${pnl >= 0 ? 'text-green-400' : 'text-red-400'}">${formatCurrency(pnl)}</td>
                            </tr>`;
            }
        }
        tableContent += `</tbody></table>`;
        container.innerHTML = tableContent;
    },
    updatePortfolioSummary: async () => {
        let holdingsValue = Object.keys(state.portfolio.holdings).reduce((acc, symbol) => {
            const holding = state.portfolio.holdings[symbol];
            const quote = api.getStockQuote(symbol)['Global Quote'];
            return acc + (holding.quantity * parseFloat(quote['05. price']));
        }, 0);
        portfolioValueEl.textContent = formatCurrency(state.portfolio.cash + holdingsValue);
        cashValueEl.textContent = formatCurrency(state.portfolio.cash);
    },
    aiStrategyRoom: () => {
        mainContent.innerHTML = `
                    <div class="fade-in">
                        <div class="flex flex-col md:flex-row justify-between items-center mb-6 gap-4">
                             <div>
                                <h1 class="text-3xl font-bold mb-2">AI Strategy Room</h1>
                                <p class="text-gray-400">Live feed and recommendations from the Aetherius Capital AI analyst team.</p>
                             </div>
                             <div id="ai-controls" class="flex items-center space-x-4 flex-shrink-0">
                                <label for="auto-mode-toggle" class="flex items-center cursor-pointer">
                                    <span class="mr-3 text-gray-300">Auto Mode</span>
                                    <div class="relative">
                                        <input type="checkbox" id="auto-mode-toggle" class="sr-only">
                                        <div class="block bg-gray-600 w-14 h-8 rounded-full"></div>
                                        <div class="dot absolute left-1 top-1 bg-white w-6 h-6 rounded-full transition"></div>
                                    </div>
                                </label>
                                <button id="start-ai-btn" class="bg-green-600 hover:bg-green-700 text-white font-bold py-2 px-4 rounded-lg">Start Analysis</button>
                                <button id="stop-ai-btn" class="bg-red-600 hover:bg-red-700 text-white font-bold py-2 px-4 rounded-lg hidden">Stop Analysis</button>
                             </div>
                        </div>
                        <div class="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-8" id="ai-recommendations"></div>
                        <div id="ai-feed" class="space-y-8">
                            <!-- Chat history will be rendered here -->
                        </div>
                    </div>`;
        render.updateAiRecommendations();

        const feed = document.getElementById('ai-feed');
        if (state.aiChatHistory.length === 0) {
            feed.innerHTML = `<p class="text-center text-gray-500 py-8">Autonomous analysis is stopped. Press Start to begin.</p>`;
        } else {
            feed.innerHTML = state.aiChatHistory.join('');
        }

        document.getElementById('start-ai-btn').addEventListener('click', startAIStrategyLoop);
        document.getElementById('stop-ai-btn').addEventListener('click', stopAIStrategyLoop);
        document.getElementById('auto-mode-toggle').addEventListener('change', (e) => {
            state.isAutoModeActive = e.target.checked;
            logToAiFeed(state.isAutoModeActive ? "Auto-Trading Mode ENABLED." : "Auto-Trading Mode DISABLED.", !state.isAutoModeActive);
        });
        document.getElementById('auto-mode-toggle').checked = state.isAutoModeActive;
        updateAIControls();
    },
    updateAiRecommendations: () => {
        const container = document.getElementById('ai-recommendations');
        if (!container) return;

        const createRecommendationList = (title, recommendations, color) => {
            let listItems = '';
            if (recommendations.size > 0) {
                recommendations.forEach((rec, symbol) => {
                    listItems += `<li class="p-3 rounded-md hover:bg-gray-700/60 transition-colors duration-200 cursor-pointer" onclick="handleStockClick('${symbol}')">
                                <p class="font-bold">${symbol.replace('.BSE', '')}</p>
                                <p class="text-sm text-gray-400 truncate">${rec.justification}</p>
                            </li>`;
                });
            } else {
                listItems = `<li class="p-3 text-gray-500">No recommendations yet.</li>`;
            }
            return `<div class="bg-gray-800/50 p-4 rounded-lg border border-gray-700/50">
                                <h2 class="text-lg font-semibold mb-3 text-${color}-400">${title}</h2>
                                <ul class="space-y-2">${listItems}</ul>
                            </div>`;
        };

        container.innerHTML = `
                    ${createRecommendationList('Buy Recommendations', state.aiRecommendations.buy, 'green')}
                    ${createRecommendationList('Hold Recommendations', state.aiRecommendations.hold, 'yellow')}
                    ${createRecommendationList('Sell Recommendations', state.aiRecommendations.sell, 'red')}
                `;
    }
};

const metricItem = (label, value) => `<div><p class="text-gray-400">${label}</p><p class="font-semibold text-lg">${value || 'N/A'}</p></div>`;

function renderChart(canvasId, label, timeSeriesData) {
    const ctx = document.getElementById(canvasId);
    if (!ctx) return;
    const existingChart = Chart.getChart(ctx);
    if (existingChart) existingChart.destroy();

    const labels = Object.keys(timeSeriesData['Time Series (Daily)']).reverse();
    const dataPoints = labels.map(label => parseFloat(timeSeriesData['Time Series (Daily)'][label]['4. close']));
    const borderColor = dataPoints[dataPoints.length - 1] >= dataPoints[0] ? '#4ade80' : '#f87171';

    new Chart(ctx.getContext('2d'), {
        type: 'line', data: { labels, datasets: [{ data: dataPoints, borderColor, tension: 0.1, pointRadius: 0 }] },
        options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { x: { display: false }, y: { ticks: { color: '#9ca3af' }, grid: { color: 'rgba(255,255,255,0.1)' } } } }
    });
}

function navigate() {
    const hash = window.location.hash.substring(1) || 'dashboard';
    state.currentPage = hash.split('/')[0];
    const param = hash.split('/')[1];

    document.querySelectorAll('.nav-link').forEach(link => {
        link.classList.toggle('bg-gray-800', link.getAttribute('href') === `#${state.currentPage}`);
        link.classList.toggle('text-white', link.getAttribute('href') === `#${state.currentPage}`);
        link.classList.toggle('glowing-border', link.getAttribute('href') === `#${state.currentPage}`);
    });
    render.loading();
    switch (state.currentPage) {
        case 'market': render.marketOverview(); break;
        case 'stock': render.stockDetail(param?.toUpperCase()); break;
        case 'portfolio': render.portfolio(); break;
        case 'ai-strategy-room': render.aiStrategyRoom(); break;
        default: render.dashboard(); break;
    }
}

window.handleStockClick = (symbol) => { window.location.hash = `#stock/${symbol}`; };

function openTradeModal(symbol, price) {
    tradeModal.querySelector('#modal-stock-symbol').textContent = symbol.replace('.BSE', '');
    tradeModal.querySelector('#modal-stock-price').textContent = formatCurrency(price);
    tradeModal.querySelector('#modal-cash-available').textContent = formatCurrency(state.portfolio.cash);
    buyBtn.onclick = () => handleTrade('buy', symbol, parseFloat(price));
    sellBtn.onclick = () => handleTrade('sell', symbol, parseFloat(price));
    tradeModal.classList.remove('hidden');
}

function closeModal() {
    quantityInput.value = '';
    tradeModal.querySelector('#total-cost').textContent = formatCurrency(0);
    tradeModal.classList.add('hidden');
}

// Core trade execution logic
function executeTrade(type, symbol, price, quantity) {
    if (!quantity || quantity <= 0) return false;
    const cost = quantity * price;

    if (type === 'buy') {
        if (cost > state.portfolio.cash) return false; // Not enough cash
        state.portfolio.cash -= cost;
        const h = state.portfolio.holdings[symbol];
        if (h) {
            h.avgCost = ((h.avgCost * h.quantity) + cost) / (h.quantity + quantity);
            h.quantity += quantity;
        } else {
            state.portfolio.holdings[symbol] = { quantity, avgCost: price };
        }
    } else { // sell
        const h = state.portfolio.holdings[symbol];
        if (!h || quantity > h.quantity) return false; // Not enough shares
        state.portfolio.cash += cost;
        h.quantity -= quantity;
        if (h.quantity === 0) delete state.portfolio.holdings[symbol];
    }
    render.updatePortfolioSummary();
    if (state.currentPage === 'portfolio') render.updatePortfolioTable();
    return true; // Trade was successful
}

// Handles trade from the modal
function handleTrade(type, symbol, price) {
    const quantity = parseInt(quantityInput.value);
    const success = executeTrade(type, symbol, price, quantity);
    if (success) {
        closeModal();
    } else {
        const totalCostEl = document.getElementById('total-cost');
        totalCostEl.textContent = "Trade Failed!";
        totalCostEl.classList.add('text-red-500');
        setTimeout(() => {
            totalCostEl.classList.remove('text-red-500');
            const currentQuantity = parseFloat(quantityInput.value) || 0;
            totalCostEl.textContent = formatCurrency(currentQuantity * price);
        }, 2000);
    }
}

function parseAndRenderDiscussion(discussion, container) {
    let content = '';
    discussion.split('\n').forEach(line => {
        if (!line.trim()) return;
        const parts = line.split(':');
        const role = parts[0].trim();
        let message = parts.slice(1).join(':').trim();

        if (!message) return;

        if (role === 'Lead Analyst' && message.startsWith('DECISION')) {
            const decisionParts = message.split(' ');
            const decision = decisionParts[1];
            const justification = decisionParts.slice(2).join(' ');
            const decisionClass = `decision-${decision.toLowerCase()}`;

            let colorClass = 'text-white';
            if (decision.toLowerCase() === 'buy') colorClass = 'text-green-400';
            else if (decision.toLowerCase() === 'sell') colorClass = 'text-red-400';
            else if (decision.toLowerCase() === 'hold') colorClass = 'text-yellow-400';

            content += `
                        <div class="decision-card ${decisionClass}">
                            <p class="font-bold text-lg"><strong class="text-white">${role}:</strong> <span class="${colorClass}">${decision}</span></p>
                            <p class="text-gray-300">${justification}</p>
                        </div>`;
        } else {
            content += `
                        <div class="flex items-start space-x-3 mt-3">
                           <p class="text-purple-300 flex-shrink-0"><strong>${role}:</strong></p>
                           <p class="text-gray-300 flex-1 break-words">${message}</p>
                        </div>`;
        }
    });
    container.innerHTML = content;
}

async function startManualAIDiscussion(symbol) {
    const room = document.getElementById('manual-ai-discussion-room');
    room.classList.remove('hidden');
    room.innerHTML = `<div class="flex items-center space-x-2 text-gray-400"><div class="animate-spin rounded-full h-5 w-5 border-t-2 border-b-2 border-purple-400"></div><p>AI agents are convening for ${symbol}...</p></div>`;
    const stockData = api.getStockDetail(symbol);
    const discussion = await api.generateAIDiscussion(symbol, stockData);
    parseAndRenderDiscussion(discussion, room);
}

function updateAiRecommendations(symbol, decision, justification) {
    state.aiRecommendations.buy.delete(symbol);
    state.aiRecommendations.sell.delete(symbol);
    state.aiRecommendations.hold.delete(symbol);
    state.aiRecommendations[decision.toLowerCase()].set(symbol, { justification });
    if (state.currentPage === 'ai-strategy-room') {
        render.updateAiRecommendations();
    }
}

function logToAiFeed(message, isError = false) {
    const logEl = document.createElement('div');
    logEl.className = `fade-in text-center p-3 my-4 rounded-lg ${isError ? 'bg-red-900/50 text-red-300' : 'bg-blue-900/50 text-blue-300'}`;
    logEl.textContent = message;

    state.aiChatHistory.unshift(logEl.outerHTML);
    if (state.aiChatHistory.length > 50) state.aiChatHistory.pop();

    const feed = document.getElementById('ai-feed');
    if (feed) {
        feed.prepend(logEl);
    }
}

async function handleAutoTrade(symbol, decision) {
    const AUTO_TRADE_QUANTITY = 10;
    const currentPrice = parseFloat(api.getStockQuote(symbol)['Global Quote']['05. price']);
    let quantityToTrade = 0;
    let success = false;
    let tradeLogMessage = '';

    if (decision === 'BUY') {
        quantityToTrade = AUTO_TRADE_QUANTITY;
        success = executeTrade('buy', symbol, currentPrice, quantityToTrade);
        if (success) {
            tradeLogMessage = `AUTO-TRADE EXECUTED: Bought ${quantityToTrade} shares of ${symbol.replace('.BSE', '')} at ${formatCurrency(currentPrice)}.`;
        } else {
            tradeLogMessage = `AUTO-TRADE FAILED: Insufficient cash to buy ${quantityToTrade} shares of ${symbol.replace('.BSE', '')}.`;
        }
    } else if (decision === 'SELL') {
        const holding = state.portfolio.holdings[symbol];
        if (holding && holding.quantity > 0) {
            quantityToTrade = Math.min(holding.quantity, AUTO_TRADE_QUANTITY);
            success = executeTrade('sell', symbol, currentPrice, quantityToTrade);
            if (success) {
                tradeLogMessage = `AUTO-TRADE EXECUTED: Sold ${quantityToTrade} shares of ${symbol.replace('.BSE', '')} at ${formatCurrency(currentPrice)}.`;
            }
        } else {
            tradeLogMessage = `AUTO-TRADE SKIPPED: No holdings of ${symbol.replace('.BSE', '')} to sell.`;
        }
    }
    if (tradeLogMessage) logToAiFeed(tradeLogMessage, !success);
}

async function runAIStrategyLoop() {
    if (!state.isAiLoopRunning) return;

    // Smarter stock selection
    const ownedSymbols = Object.keys(state.portfolio.holdings);
    let symbol;
    // 75% chance to review an owned stock if any exist, otherwise look for new opportunities
    if (ownedSymbols.length > 0 && Math.random() < 0.75) {
        symbol = ownedSymbols[Math.floor(Math.random() * ownedSymbols.length)];
    } else {
        symbol = INDIAN_STOCKS[Math.floor(Math.random() * INDIAN_STOCKS.length)];
    }

    const stockData = api.getStockDetail(symbol);
    if (stockData) {
        const discussion = await api.generateAIDiscussion(symbol, stockData);
        const discussionEl = document.createElement('div');
        discussionEl.className = 'fade-in bg-gray-800/50 p-6 rounded-lg border border-gray-700/50';
        const time = new Date().toLocaleTimeString('en-IN');
        discussionEl.innerHTML = `<h2 class="text-xl font-bold mb-1">${symbol.replace('.BSE', '')}</h2><p class="text-sm text-gray-400 mb-4">${time}</p>`;
        const contentContainer = document.createElement('div');
        parseAndRenderDiscussion(discussion, contentContainer);
        discussionEl.appendChild(contentContainer);

        // Persist chat
        state.aiChatHistory.unshift(discussionEl.outerHTML);
        if (state.aiChatHistory.length > 50) state.aiChatHistory.pop(); // Cap history size

        const feed = document.getElementById('ai-feed');
        if (feed) {
            const placeholder = feed.querySelector('p');
            if (placeholder) placeholder.remove();
            feed.prepend(discussionEl);
        }

        const lastLine = discussion.trim().split('\n').pop();
        if (lastLine.includes('DECISION:')) {
            const parts = lastLine.split('DECISION:')[1].trim().split(' ');
            const decision = parts[0].toUpperCase();
            const justification = parts.slice(1).join(' ');
            updateAiRecommendations(symbol, decision, justification);

            if (state.isAutoModeActive && (decision === 'BUY' || decision === 'SELL')) {
                handleAutoTrade(symbol, decision);
            }
        }
    }
    state.aiLoopTimeoutId = setTimeout(runAIStrategyLoop, AI_ANALYSIS_DELAY);
}

function updateAIControls() {
    const startBtn = document.getElementById('start-ai-btn');
    const stopBtn = document.getElementById('stop-ai-btn');
    if (!startBtn || !stopBtn) return;

    if (state.isAiLoopRunning) {
        startBtn.classList.add('hidden');
        stopBtn.classList.remove('hidden');
    } else {
        startBtn.classList.remove('hidden');
        stopBtn.classList.add('hidden');
    }
}

function startAIStrategyLoop() {
    if (state.isAiLoopRunning) return;
    state.isAiLoopRunning = true;
    const feed = document.getElementById('ai-feed');
    if (feed && state.aiChatHistory.length === 0) {
        feed.innerHTML = `<p class="text-center text-gray-500 py-8">Starting autonomous analysis...</p>`;
    }
    runAIStrategyLoop();
    updateAIControls();
}

function stopAIStrategyLoop() {
    if (!state.isAiLoopRunning) return;
    state.isAiLoopRunning = false;
    clearTimeout(state.aiLoopTimeoutId);
    logToAiFeed('Autonomous analysis stopped by user.', true);
    updateAIControls();
}

function realtimeUpdateUI() {
    render.updatePortfolioSummary();
    if (state.currentPage === 'portfolio') {
        render.updatePortfolioTable();
    } else if (state.currentPage === 'market') {
        // Market view updates are handled on load, real-time update is complex without a framework
    } else if (state.currentPage === 'stock') {
        const symbol = window.location.hash.split('/')[1]?.toUpperCase();
        if (symbol) {
            const quote = api.getStockQuote(symbol)['Global Quote'];
            const priceEl = document.getElementById('stock-detail-price');
            const changeEl = document.getElementById('stock-detail-change');
            if (priceEl && changeEl) {
                const change = parseFloat(quote['09. change']);
                priceEl.textContent = formatCurrency(quote['05. price']);
                changeEl.textContent = `${change >= 0 ? '+' : ''}${formatCurrency(change)} (${formatPercent(quote['10. change percent'])})`;
                changeEl.className = `text-xl ${change >= 0 ? 'text-green-400' : 'text-red-400'}`;
            }

            const chart = Chart.getChart('stockChart');
            if (chart) {
                const newPrice = parseFloat(quote['05. price']);
                chart.data.labels.push(new Date().toLocaleTimeString());
                chart.data.datasets[0].data.push(newPrice);
                if (chart.data.labels.length > 100) { // Keep chart from growing too large
                    chart.data.labels.shift();
                    chart.data.datasets[0].data.shift();
                }
                const dataPoints = chart.data.datasets[0].data;
                if (dataPoints.length > 1) {
                    chart.data.datasets[0].borderColor = dataPoints[dataPoints.length - 1] >= dataPoints[dataPoints.length - 2] ? '#4ade80' : '#f87171';
                }
                chart.update('none');
            }
        }
    }
}

// --- INITIALIZATION ---
closeModalBtn.addEventListener('click', closeModal);
tradeModal.addEventListener('click', (e) => { if (e.target === tradeModal) closeModal(); });
quantityInput.addEventListener('input', () => {
    const quantity = parseFloat(quantityInput.value) || 0;
    const priceText = tradeModal.querySelector('#modal-stock-price').textContent;
    const price = parseFloat(priceText.replace(/[^0-9.-]+/g, ""));
    if (!isNaN(price)) tradeModal.querySelector('#total-cost').textContent = formatCurrency(quantity * price);
});

window.addEventListener('hashchange', navigate);
window.addEventListener('load', () => {
    MarketSimulator.initialize();
    navigate();
    render.updatePortfolioSummary();
    setInterval(() => {
        MarketSimulator.updateAllPrices();
        realtimeUpdateUI();
    }, PRICE_UPDATE_INTERVAL);
});