const express = require('express');
const axios = require('axios');
const cors = require('cors');
const si = require('systeminformation');
const fs = require('fs');
const csv = require('csv-parser');
require('dotenv').config();

const app = express();
app.use(cors());
app.use(express.json());

// --- ADMIN CONFIG ---
const ADMIN_PASSWORD = 'corecheck2024';
const LOG_FILE = './search_logs.json';

// Load or init log file
let searchLogs = [];
try {
    searchLogs = JSON.parse(fs.readFileSync(LOG_FILE, 'utf8'));
    console.log(`✅ Search Logs Loaded: ${searchLogs.length} entries`);
} catch (e) {
    searchLogs = [];
    fs.writeFileSync(LOG_FILE, '[]');
    console.log('✅ Search Logs Initialized');
}

const saveLog = (entry) => {
    searchLogs.push(entry);
    // Keep last 1000 entries
    if (searchLogs.length > 1000) searchLogs = searchLogs.slice(-1000);
    fs.writeFileSync(LOG_FILE, JSON.stringify(searchLogs, null, 2));
};

// --- 1. DATASET LOADING ---
let gameDataset = [];
try {
    gameDataset = JSON.parse(fs.readFileSync('./games_data.json', 'utf8'));
    console.log(`✅ Secondary Database Ready: ${gameDataset.length} games.`);
} catch (e) {
    console.error("❌ games_data.json not found.");
}

let gpuBenchmarks = [];
let cpuBenchmarks = [];

const loadCSV = (path) => new Promise((resolve) => {
    const results = [];
    fs.createReadStream(path)
        .pipe(csv())
        .on('data', (row) => results.push(row))
        .on('end', () => resolve(results))
        .on('error', () => resolve([]));
});

(async () => {
    gpuBenchmarks = await loadCSV('./GPU_benchmarks_v7.csv');
    cpuBenchmarks = await loadCSV('./CPU_benchmark_v4.csv');
    console.log(`✅ GPU Benchmarks: ${gpuBenchmarks.length} entries`);
    console.log(`✅ CPU Benchmarks: ${cpuBenchmarks.length} entries`);
})();

// --- 2. KNOWN HARDWARE SCORES (loaded from hardware_scores.json) ---
let hardwareScores = { gpus: [], cpus: [] };
try {
    hardwareScores = JSON.parse(fs.readFileSync('./hardware_scores.json', 'utf8'));
    console.log(`✅ Hardware Scores Loaded: ${hardwareScores.gpus.length} GPUs, ${hardwareScores.cpus.length} CPUs`);
} catch (e) {
    console.error('❌ hardware_scores.json not found');
}

// Unified GPU score lookup: hardware_scores.json FIRST, then CSV fallback
const getGPUScore = (rawName) => {
    if (!rawName) return null;
    // Clean: remove parenthesized memory sizes like "(3 GB)", "(4 GB)"
    const cleaned = rawName.replace(/\s*\(\d+\s*GB\)/gi, '').replace(/\s+/g, ' ').trim();
    const lower = cleaned.toLowerCase();

    // 1. hardware_scores.json (covers new GPUs like RX 7800 XT, RTX 4090)
    for (const entry of hardwareScores.gpus) {
        if (entry.keywords.some(k => lower.includes(k))) {
            return { score: entry.score, name: entry.name };
        }
    }

    // 2. CSV fallback for older hardware
    const parts = cleaned.split('/');
    for (let part of parts) {
        part = part.trim()
            .replace(/^nvidia\s+/i, '').replace(/^amd\s+/i, '').replace(/^intel\s+/i, '')
            .replace(/geforce\s+/i, '').replace(/radeon\s+/i, '')
            .replace(/\s+(\d+)\s*GB.*/i, ' $1GB').trim();
        if (!part) continue;
        const matches = gpuBenchmarks.filter(g =>
            g.gpuName && g.gpuName.toLowerCase().includes(part.toLowerCase())
        );
        if (matches.length > 0) {
            const best = matches.sort((a, b) => parseInt(b.G3Dmark) - parseInt(a.G3Dmark))[0];
            return { score: parseInt(best.G3Dmark), name: best.gpuName };
        }
    }
    return null;
};

// Unified CPU score lookup: hardware_scores.json FIRST, then CSV fallback
const getCPUScore = (rawName) => {
    if (!rawName) return null;
    // Clean: remove @speed like "@3.3GHz", remove parentheses
    const cleaned = rawName.replace(/@[\d.]+\s*GHz/gi, '').replace(/\s*\([^)]*\)/g, '').replace(/\s+/g, ' ').trim();
    const lower = cleaned.toLowerCase();

    // 1. hardware_scores.json (covers new CPUs like Ryzen 9700X)
    for (const entry of hardwareScores.cpus) {
        if (entry.keywords.some(k => lower.includes(k))) {
            return { score: entry.score, name: entry.name };
        }
    }

    // 2. CSV fallback
    const parts = cleaned.split('/');
    for (let part of parts) {
        part = part.trim()
            .replace(/^intel\s+/i, '').replace(/^amd\s+/i, '').trim();
        if (!part) continue;
        const matches = cpuBenchmarks.filter(c =>
            c.cpuName && c.cpuName.toLowerCase().includes(part.toLowerCase())
        );
        if (matches.length > 0) {
            const best = matches.sort((a, b) => parseInt(b.cpuMark) - parseInt(a.cpuMark))[0];
            return { score: parseInt(best.cpuMark), name: best.cpuName };
        }
    }
    return null;
};

// Compare user hardware vs minimum required
const compareHardware = (userGPU, userCPU, userRAM, minSpecsHTML) => {
    const clean = minSpecsHTML.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

    // Find ALL occurrences of "Processor:" and take the last one (avoids OS line contamination)
    let minCPURaw = null;
    const allCpuMatches = [...clean.matchAll(/Processor[:\s]+(.+?)(?:Memory|RAM|Graphics|Storage|DirectX|OS:|$)/gi)];
    if (allCpuMatches.length > 0) {
        let raw = allCpuMatches[allCpuMatches.length - 1][1].trim();
        // If it still contains "Processor:" again (OS leaked in), extract after last Processor:
        const innerMatch = raw.match(/.*Processor[:\s]+(.+)/i);
        if (innerMatch) raw = innerMatch[1].trim();
        // Remove "or Equivalent" suffixes and clean up
        raw = raw.replace(/\s*,?\s*or\s+equivalent/gi, '').trim();
        minCPURaw = raw;
    }

    // Fixed GPU regex — stops at Storage/DirectX
    const gpuMatch = clean.match(/Graphics[:\s]+(.+?)(?:Storage|DirectX|Network|Additional|VR|\s{2,}|$)/i);
    const minGPURaw = gpuMatch ? gpuMatch[1].trim() : null;

    const ramMatch = clean.match(/Memory[:\s]+(\d+)\s*GB/i);
    const minRAM = ramMatch ? parseInt(ramMatch[1]) : null;

    const storageMatch = clean.match(/Storage[:\s]+(\d+)\s*GB/i);
    const minStorage = storageMatch ? parseInt(storageMatch[1]) : null;

    // GPU comparison
    // Helper: is the min spec a generic description (not a real model name)?
    const isGenericSpec = (raw) => {
        if (!raw) return true;
        const hasModel = /gtx\s*\d|rtx\s*\d|rx\s*\d{3,}|radeon r\d|geforce|intel (hd|uhd|iris)\s*\d|i\d-\d{4,}|ryzen\s*\d|fx-?\d{4,}|core i\d/i;
        return !hasModel.test(raw);
    };

    const userGPUResult = getGPUScore(userGPU);
    const minGPUResult = getGPUScore(minGPURaw);
    let gpuResult = { status: 'UNKNOWN', minName: minGPURaw, userScore: null, minScore: null };
    if (userGPUResult && minGPUResult) {
        gpuResult = {
            status: userGPUResult.score >= minGPUResult.score ? 'PASS' : 'FAIL',
            minName: minGPUResult.name,
            userScore: userGPUResult.score,
            minScore: minGPUResult.score
        };
    } else if (userGPUResult && isGenericSpec(minGPURaw)) {
        // User GPU found but min spec is generic (e.g. "DirectX 11 compatible")
        // Assume pass since any dedicated GPU beats generic requirements
        gpuResult = { status: 'LIKELY_PASS', minName: minGPURaw, userScore: userGPUResult.score, minScore: null };
    } else if (userGPUResult) {
        gpuResult = { status: 'UNKNOWN', minName: minGPURaw, userScore: userGPUResult.score, minScore: null };
    }

    // CPU comparison
    const userCPUResult = getCPUScore(userCPU);
    const minCPUResult = getCPUScore(minCPURaw);
    let cpuResult = { status: 'UNKNOWN', minName: minCPURaw, userScore: null, minScore: null };
    if (userCPUResult && minCPUResult) {
        cpuResult = {
            status: userCPUResult.score >= minCPUResult.score ? 'PASS' : 'FAIL',
            minName: minCPUResult.name,
            userScore: userCPUResult.score,
            minScore: minCPUResult.score
        };
    } else if (userCPUResult && isGenericSpec(minCPURaw)) {
        // Min spec is generic (e.g. "Dual Core 2.4 GHz") — assume pass for modern CPUs
        cpuResult = { status: 'LIKELY_PASS', minName: minCPURaw, userScore: userCPUResult.score, minScore: null };
    } else if (userCPUResult) {
        cpuResult = { status: 'UNKNOWN', minName: minCPURaw, userScore: userCPUResult.score, minScore: null };
    }

    let ramResult = { status: 'UNKNOWN', minRAM };
    if (minRAM !== null) ramResult = { status: userRAM >= minRAM ? 'PASS' : 'FAIL', minRAM };

    return { gpu: gpuResult, cpu: cpuResult, ram: ramResult, minStorage };
};

// Affordable upgrade recommendations by budget tier
const GPU_UPGRADES = [
    { name: 'NVIDIA GeForce GTX 1650', score: 8500,  price: '~50', type: 'Budget' },
    { name: 'NVIDIA GeForce GTX 1660', score: 11000, price: '~00', type: 'Mid-Range' },
    { name: 'NVIDIA GeForce RTX 3060', score: 17000, price: '~00', type: 'Performance' },
    { name: 'AMD Radeon RX 6600',      score: 15000, price: '~50', type: 'Performance' },
    { name: 'AMD Radeon RX 6700 XT',   score: 20000, price: '~80', type: 'High-End' },
];

const CPU_UPGRADES = [
    { name: 'Intel Core i5-10400',   score: 12000, price: '~30', type: 'Budget' },
    { name: 'Intel Core i5-12400',   score: 18000, price: '~80', type: 'Mid-Range' },
    { name: 'AMD Ryzen 5 5600',      score: 19000, price: '~50', type: 'Mid-Range' },
    { name: 'AMD Ryzen 5 7600',      score: 24000, price: '~30', type: 'Performance' },
    { name: 'Intel Core i7-12700',   score: 28000, price: '~00', type: 'High-End' },
];



const getUpgradeRecommendations = (compatibility, userGPU, userCPU, userRAM) => {
    const upgrades = [];

    // GPU upgrade check
    const userGPUData = getGPUScore(userGPU);
    const userGPUScore = userGPUData ? userGPUData.score : null;
    const minGPUData = compatibility.gpu.minScore;

    const isIntegrated = userGPU && /intel hd|intel uhd|intel iris/i.test(userGPU);

    if (isIntegrated || compatibility.gpu.status === 'FAIL' || compatibility.gpu.status === 'UNKNOWN') {
        const targetScore = compatibility.gpu.minScore || 5000;
        // Find cheapest upgrade that beats target
        const suitable = GPU_UPGRADES.filter(g => g.score >= targetScore * 1.1);
        const recommended = suitable.length > 0 ? suitable[0] : GPU_UPGRADES[GPU_UPGRADES.length - 1];
        
        upgrades.push({
            type: 'GPU',
            icon: '🖥️',
            reason: isIntegrated
                ? 'Integrated graphics are not suitable for this software'
                : `Your GPU score (${userGPUScore || 'unknown'}) is below the minimum required`,
            currentHardware: userGPU,
            recommended: recommended.name,
            recommendedType: recommended.type,
            price: recommended.price,
            score: recommended.score,
            improvement: userGPUScore
                ? `~${Math.round(((recommended.score - userGPUScore) / userGPUScore) * 100)}% performance boost`
                : 'Significant improvement expected'
        });
    }

    // CPU upgrade check
    const userCPUData = getCPUScore(userCPU);
    const userCPUScore = userCPUData ? userCPUData.score : null;

    if (compatibility.cpu.status === 'FAIL') {
        const targetScore = compatibility.cpu.minScore || 5000;
        const suitable = CPU_UPGRADES.filter(c => c.score >= targetScore * 1.1);
        const recommended = suitable.length > 0 ? suitable[0] : CPU_UPGRADES[CPU_UPGRADES.length - 1];

        upgrades.push({
            type: 'CPU',
            icon: '⚙️',
            reason: `Your CPU score (${userCPUScore || 'unknown'}) is below the minimum required`,
            currentHardware: userCPU,
            recommended: recommended.name,
            recommendedType: recommended.type,
            price: recommended.price,
            score: recommended.score,
            improvement: userCPUScore
                ? `~${Math.round(((recommended.score - userCPUScore) / userCPUScore) * 100)}% performance boost`
                : 'Significant improvement expected'
        });
    }

    // RAM upgrade check
    if (compatibility.ram.status === 'FAIL' && compatibility.ram.minRAM) {
        const recommended = compatibility.ram.minRAM <= 8 ? 8 : compatibility.ram.minRAM <= 16 ? 16 : 32;
        upgrades.push({
            type: 'RAM',
            icon: '💾',
            reason: `Only ${userRAM}GB detected. Minimum ${compatibility.ram.minRAM}GB required`,
            currentHardware: `${userRAM}GB RAM`,
            recommended: `${recommended}GB DDR4 RAM`,
            recommendedType: 'Essential',
            price: recommended <= 8 ? '~5' : recommended <= 16 ? '~0' : '~5',
            score: null,
            improvement: 'Meets minimum memory requirement'
        });
    }

    return upgrades;
};

// --- 4. STEAM WEB API HELPERS ---
const getSteamLiveStats = async (appId) => {
    try {
        const [playersRes, achRes] = await Promise.all([
            axios.get(`https://api.steampowered.com/ISteamUserStats/GetNumberOfCurrentPlayers/v1/?appid=${appId}`).catch(() => null),
            axios.get(`https://api.steampowered.com/ISteamUserStats/GetGlobalAchievementPercentagesForApp/v1/?gameid=${appId}`).catch(() => null)
        ]);
        const responseData = playersRes?.data?.response;
        const playerCount = (responseData?.result === 1) ? (responseData.player_count || 0) : 0;
        const rawData = achRes?.data?.achievementpercentages?.achievements?.achievement;
        const rawAchievements = Array.isArray(rawData) ? rawData : Object.values(rawData || {});
        const rarest = rawAchievements.sort((a, b) => parseFloat(a.percent) - parseFloat(b.percent)).slice(0, 3);
        return { playerCount, achievements: rarest };
    } catch (e) {
        return { playerCount: 0, achievements: [] };
    }
};

const getSteamNews = async (appId) => {
    try {
        const res = await axios.get(`https://api.steampowered.com/ISteamNews/GetNewsForApp/v2/?appid=${appId}&count=3&maxlength=200`).catch(() => null);
        const items = res?.data?.appnews?.newsitems || [];
        return items.map(item => ({
            title: item.title,
            url: item.url,
            date: new Date(item.date * 1000).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' })
        }));
    } catch (e) {
        return [];
    }
};

// --- 4. TWITCH AUTH ---
let twitchToken = '';
const getTwitchToken = async () => {
    try {
        const url = `https://id.twitch.tv/oauth2/token?client_id=${process.env.TWITCH_CLIENT_ID}&client_secret=${process.env.TWITCH_CLIENT_SECRET}&grant_type=client_credentials`;
        const res = await axios.post(url);
        twitchToken = res.data.access_token;
    } catch (e) {
        console.error("❌ Twitch Auth Failed");
    }
};

// --- 5. ROUTES ---

app.get('/get-my-specs', async (req, res) => {
    try {
        const [cpu, mem, graphics, os, disk] = await Promise.all([
            si.cpu(), si.mem(), si.graphics(), si.osInfo(), si.fsSize()
        ]);
        const mainDisk = disk.find(d => d.mount === '/' || d.mount === 'C:') || disk[0];
        res.json({
            cpu: `${cpu.manufacturer} ${cpu.brand}`,
            gpu: graphics.controllers.find(c => c.vram > 0)?.model || "Graphics Card",
            ram: Math.round(mem.total / (1024 ** 3)),
            os: os.distro,
            freeStorage: mainDisk ? Math.round(mainDisk.available / (1024 ** 3)) : null
        });
    } catch (e) {
        res.json({ cpu: "Ryzen 7 9700X", gpu: "RX 7800 XT", ram: 32, os: "Windows 11", freeStorage: 200 });
    }
});

// --- ADMIN: Login ---
app.post('/admin/login', (req, res) => {
    const { password } = req.body;
    if (password === ADMIN_PASSWORD) {
        res.json({ success: true });
    } else {
        res.status(401).json({ success: false, error: 'Invalid password' });
    }
});

// --- ADMIN: Stats ---
app.get('/admin/stats', (req, res) => {
    const { password } = req.query;
    if (password !== ADMIN_PASSWORD) return res.status(401).json({ error: 'Unauthorized' });

    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();

    // Total searches
    const totalSearches = searchLogs.length;
    const todaySearches = searchLogs.filter(l => l.timestamp >= todayStart).length;

    // Most searched software (top 10)
    const softwareCounts = {};
    searchLogs.forEach(l => {
        const name = l.softwareName || 'Unknown';
        softwareCounts[name] = (softwareCounts[name] || 0) + 1;
    });
    const topSoftware = Object.entries(softwareCounts)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 10)
        .map(([name, count]) => ({ name, count }));

    // Pass vs Fail distribution
    let passCount = 0, failCount = 0, unknownCount = 0;
    searchLogs.forEach(l => {
        if (l.compatScore >= 70) passCount++;
        else if (l.compatScore >= 40) unknownCount++;
        else if (l.compatScore !== null) failCount++;
        else unknownCount++;
    });

    // Common GPUs
    const gpuCounts = {};
    searchLogs.forEach(l => {
        if (l.userGPU) gpuCounts[l.userGPU] = (gpuCounts[l.userGPU] || 0) + 1;
    });
    const topGPUs = Object.entries(gpuCounts)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 8)
        .map(([name, count]) => ({ name, count }));

    // Common CPUs
    const cpuCounts = {};
    searchLogs.forEach(l => {
        if (l.userCPU) cpuCounts[l.userCPU] = (cpuCounts[l.userCPU] || 0) + 1;
    });
    const topCPUs = Object.entries(cpuCounts)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 8)
        .map(([name, count]) => ({ name, count }));

    // Average compat score
    const scoredLogs = searchLogs.filter(l => l.compatScore !== null);
    const avgScore = scoredLogs.length > 0
        ? Math.round(scoredLogs.reduce((sum, l) => sum + l.compatScore, 0) / scoredLogs.length)
        : 0;

    // Recent searches (last 20)
    const recentSearches = searchLogs.slice(-20).reverse().map(l => ({
        softwareName: l.softwareName,
        userGPU: l.userGPU,
        userCPU: l.userCPU,
        compatScore: l.compatScore,
        timestamp: new Date(l.timestamp).toLocaleString()
    }));

    // Searches per day (last 7 days)
    const dailyCounts = {};
    for (let i = 6; i >= 0; i--) {
        const d = new Date(now);
        d.setDate(d.getDate() - i);
        const key = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
        dailyCounts[key] = 0;
    }
    searchLogs.forEach(l => {
        const d = new Date(l.timestamp);
        const key = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
        if (dailyCounts[key] !== undefined) dailyCounts[key]++;
    });
    const dailyData = Object.entries(dailyCounts).map(([date, count]) => ({ date, count }));

    res.json({
        totalSearches,
        todaySearches,
        avgScore,
        passCount,
        failCount,
        unknownCount,
        topSoftware,
        topGPUs,
        topCPUs,
        recentSearches,
        dailyData
    });
});

// --- HARDWARE LIST (for Build Comparator dropdowns) ---
app.get('/hardware-list', (req, res) => {
    const gpus = hardwareScores.gpus
        .map(g => ({ name: g.name, score: g.score }))
        .sort((a, b) => b.score - a.score);
    const cpus = hardwareScores.cpus
        .map(c => ({ name: c.name, score: c.score }))
        .sort((a, b) => b.score - a.score);
    res.json({ gpus, cpus });
});


app.post('/search', async (req, res) => {
    const { gameName, userSpecs } = req.body;
    if (!gameName) return res.status(400).json({ error: "Missing game name" });

    if (!twitchToken) await getTwitchToken();

    try {
        const steamSearch = await axios.get(`https://store.steampowered.com/api/storesearch/?term=${encodeURIComponent(gameName)}&l=english&cc=US`);
        let steamData = null;
        let appId = null;

        if (steamSearch.data.items && steamSearch.data.items.length > 0) {
            const exactMatch = steamSearch.data.items.find(item =>
                item.name.toLowerCase() === gameName.toLowerCase()
            ) || steamSearch.data.items.find(item =>
                item.name.toLowerCase().includes(gameName.toLowerCase())
            ) || steamSearch.data.items[0];
            appId = exactMatch.id;
            console.log(`✅ Found Steam AppID: ${appId} for "${exactMatch.name}"`);
            const details = await axios.get(`https://store.steampowered.com/api/appdetails?appids=${appId}&cc=us`);
            steamData = details.data[appId]?.data;
        } else {
            console.warn(`⚠️ No Steam results found for: ${gameName}`);
        }

        const [igdbRes, liveStats, news] = await Promise.all([
            axios({
                url: "https://api.igdb.com/v4/games",
                method: 'POST',
                headers: { 'Client-ID': process.env.TWITCH_CLIENT_ID, 'Authorization': `Bearer ${twitchToken}` },
                data: `search "${gameName}"; fields name, cover.url; limit 1;`
            }).catch(() => null),
            appId ? getSteamLiveStats(appId) : Promise.resolve({ playerCount: 0, achievements: [] }),
            appId ? getSteamNews(appId) : Promise.resolve([])
        ]);

        const localMatch = gameDataset.find(g => g.Name.toLowerCase().includes(gameName.toLowerCase()));

        let compatibility = null;
        let upgrades = [];
        const minHTML = steamData?.pc_requirements?.minimum || '';
        if (minHTML && userSpecs) {
            compatibility = compareHardware(userSpecs.gpu, userSpecs.cpu, userSpecs.ram, minHTML);
            upgrades = getUpgradeRecommendations(compatibility, userSpecs.gpu, userSpecs.cpu, userSpecs.ram);
        }

        // Calculate compat score for logging
        let compatScore = null;
        if (compatibility) {
            let score = 0;
            if (compatibility.cpu.status === 'PASS') score += 25;
            else if (compatibility.cpu.status === 'UNKNOWN') score += 12;
            if (compatibility.gpu.status === 'PASS') score += 25;
            else if (compatibility.gpu.status === 'UNKNOWN') score += 12;
            if (compatibility.ram.status === 'PASS') score += 25;
            else if (compatibility.ram.status === 'UNKNOWN') score += 12;
            if (compatibility.minStorage && userSpecs?.freeStorage) {
                score += userSpecs.freeStorage >= compatibility.minStorage ? 25 : 0;
            } else score += 12;
            compatScore = Math.min(100, score);
        }

        // Log the search
        saveLog({
            softwareName: igdbRes?.data[0]?.name || gameName,
            userGPU: userSpecs?.gpu || 'Unknown',
            userCPU: userSpecs?.cpu || 'Unknown',
            userRAM: userSpecs?.ram || 0,
            compatScore,
            timestamp: Date.now()
        });

        const priceData = steamData?.price_overview;
        const price = priceData
            ? (priceData.discount_percent > 0
                ? { current: priceData.final_formatted, original: priceData.initial_formatted, discount: priceData.discount_percent }
                : { current: priceData.final_formatted, original: null, discount: 0 })
            : { current: steamData?.is_free ? "FREE TO PLAY" : "N/A", original: null, discount: 0 };

        const reviewDesc = steamData?.review_score_desc || null;
        const totalReviews = steamData?.recommendations?.total || null;
        const releaseDate = steamData?.release_date?.date || null;
        const comingSoon = steamData?.release_date?.coming_soon || false;
        const genres = steamData?.genres?.map(g => g.description) || [];
        const categories = steamData?.categories?.slice(0, 4).map(c => c.description) || [];

        res.json([{
            name: igdbRes?.data[0]?.name || localMatch?.Name || gameName,
            coverUrl: igdbRes?.data[0]?.cover?.url || "",
            live: liveStats,
            news,
            price,
            reviewDesc,
            totalReviews,
            releaseDate,
            comingSoon,
            genres,
            categories,
            compatibility,
            upgrades,
            steamInfo: {
                min: steamData?.pc_requirements?.minimum || "Check local stats.",
                rec: steamData?.pc_requirements?.recommended || "Check local stats.",
                bg: steamData?.background_raw || ""
            },
            localSpecs: localMatch || null
        }]);

    } catch (error) {
        console.error("❌ Search Error:", error.message);
        res.status(500).json({ error: "External API Error" });
    }
});

// --- HARDWARE LIST ROUTE (for Build Comparator dropdowns) ---
app.get('/hardware-list', (req, res) => {
    const gpus = hardwareScores.gpus
        .map(g => ({ name: g.name, score: g.score }))
        .sort((a, b) => b.score - a.score);
    const cpus = hardwareScores.cpus
        .map(c => ({ name: c.name, score: c.score }))
        .sort((a, b) => b.score - a.score);
    res.json({ gpus, cpus });
});

// --- BUILD COMPARATOR ROUTE ---
app.post('/compare-builds', async (req, res) => {
    const { buildA, buildB, softwareName } = req.body;

    // Get scores for each build
    const getScore = (name, list) => {
        if (!name) return null;
        const lower = name.toLowerCase();
        const entry = list.find(e => e.keywords.some(k => lower.includes(k)));
        return entry ? entry.score : null;
    };

    const cpuScoreA = getScore(buildA.cpu, hardwareScores.cpus);
    const cpuScoreB = getScore(buildB.cpu, hardwareScores.cpus);
    const gpuScoreA = getScore(buildA.gpu, hardwareScores.gpus);
    const gpuScoreB = getScore(buildB.gpu, hardwareScores.gpus);
    const ramA = buildA.ram || 0;
    const ramB = buildB.ram || 0;
    const storageA = buildA.storage || 0;
    const storageB = buildB.storage || 0;

    // Overall score (weighted: GPU 40%, CPU 35%, RAM 15%, Storage 10%)
    const overallA = ((gpuScoreA || 0) * 0.4) + ((cpuScoreA || 0) * 0.35) + (ramA * 100 * 0.15) + (storageA * 10 * 0.1);
    const overallB = ((gpuScoreB || 0) * 0.4) + ((cpuScoreB || 0) * 0.35) + (ramB * 100 * 0.15) + (storageB * 10 * 0.1);

    // Component verdicts
    const verdicts = [];

    if (cpuScoreA !== null || cpuScoreB !== null) {
        const diff = Math.abs((cpuScoreA || 0) - (cpuScoreB || 0));
        const pct = Math.max(cpuScoreA || 1, cpuScoreB || 1);
        verdicts.push({
            component: 'PROCESSOR',
            winner: !cpuScoreA && !cpuScoreB ? 'TIE' : (cpuScoreA || 0) > (cpuScoreB || 0) ? 'A' : (cpuScoreA || 0) < (cpuScoreB || 0) ? 'B' : 'TIE',
            margin: diff > 0 ? `${Math.round((diff / pct) * 100)}% faster` : 'Equal performance'
        });
    }

    if (gpuScoreA !== null || gpuScoreB !== null) {
        const diff = Math.abs((gpuScoreA || 0) - (gpuScoreB || 0));
        const pct = Math.max(gpuScoreA || 1, gpuScoreB || 1);
        verdicts.push({
            component: 'GRAPHICS',
            winner: !gpuScoreA && !gpuScoreB ? 'TIE' : (gpuScoreA || 0) > (gpuScoreB || 0) ? 'A' : (gpuScoreA || 0) < (gpuScoreB || 0) ? 'B' : 'TIE',
            margin: diff > 0 ? `${Math.round((diff / pct) * 100)}% faster` : 'Equal performance'
        });
    }

    verdicts.push({
        component: 'MEMORY',
        winner: ramA > ramB ? 'A' : ramA < ramB ? 'B' : 'TIE',
        margin: ramA !== ramB ? `${Math.abs(ramA - ramB)}GB more RAM` : 'Equal RAM'
    });

    verdicts.push({
        component: 'STORAGE',
        winner: storageA > storageB ? 'A' : storageA < storageB ? 'B' : 'TIE',
        margin: storageA !== storageB ? `${Math.abs(storageA - storageB)}GB more space` : 'Equal storage'
    });

    // Overall winner
    let winner = null;
    let winnerReason = '';
    if (overallA > overallB * 1.05) {
        winner = 'A';
        winnerReason = `Build A is ${Math.round(((overallA - overallB) / overallB) * 100)}% more powerful overall`;
    } else if (overallB > overallA * 1.05) {
        winner = 'B';
        winnerReason = `Build B is ${Math.round(((overallB - overallA) / overallA) * 100)}% more powerful overall`;
    } else {
        winnerReason = 'Both builds are very closely matched';
    }

    // Game compatibility (if software name provided)
    let gameResults = null;
    if (softwareName) {
        try {
            const steamSearch = await axios.get(`https://store.steampowered.com/api/storesearch/?term=${encodeURIComponent(softwareName)}&l=english&cc=US`);
            if (steamSearch.data.items?.length > 0) {
                const exactMatch = steamSearch.data.items.find(item =>
                    item.name.toLowerCase() === softwareName.toLowerCase()
                ) || steamSearch.data.items[0];
                const details = await axios.get(`https://store.steampowered.com/api/appdetails?appids=${exactMatch.id}&cc=us`);
                const steamData = details.data[exactMatch.id]?.data;
                const minHTML = steamData?.pc_requirements?.minimum || '';

                if (minHTML) {
                    const compatA = compareHardware(buildA.gpu, buildA.cpu, buildA.ram, minHTML);
                    const compatB = compareHardware(buildB.gpu, buildB.cpu, buildB.ram, minHTML);

                    const calcScore = (compat, storage) => {
                        let s = 0;
                        if (compat.cpu.status === 'PASS') s += 25;
                        else if (compat.cpu.status === 'LIKELY_PASS') s += 22;
                        else if (compat.cpu.status === 'UNKNOWN') s += 12;
                        if (compat.gpu.status === 'PASS') s += 25;
                        else if (compat.gpu.status === 'LIKELY_PASS') s += 22;
                        else if (compat.gpu.status === 'UNKNOWN') s += 12;
                        if (compat.ram.status === 'PASS') s += 25;
                        else if (compat.ram.status === 'UNKNOWN') s += 12;
                        if (compat.minStorage && storage) s += storage >= compat.minStorage ? 25 : 0;
                        else s += 12;
                        return Math.min(100, s);
                    };

                    const scoreA = calcScore(compatA, buildA.storage);
                    const scoreB = calcScore(compatB, buildB.storage);

                    gameResults = {
                        name: steamData?.name || softwareName,
                        buildA: {
                            score: scoreA,
                            overall: scoreA >= 70 ? 'PASS' : scoreA >= 40 ? 'BORDERLINE' : 'FAIL',
                            cpu: compatA.cpu.status,
                            gpu: compatA.gpu.status,
                            ram: compatA.ram.status
                        },
                        buildB: {
                            score: scoreB,
                            overall: scoreB >= 70 ? 'PASS' : scoreB >= 40 ? 'BORDERLINE' : 'FAIL',
                            cpu: compatB.cpu.status,
                            gpu: compatB.gpu.status,
                            ram: compatB.ram.status
                        }
                    };
                }
            }
        } catch (e) {
            console.error('Game compare error:', e.message);
        }
    }

    res.json({
        cpuScoreA, cpuScoreB,
        gpuScoreA, gpuScoreB,
        ramA, ramB,
        storageA, storageB,
        winner,
        winnerReason,
        verdicts,
        gameResults
    });
});

const PORT = 5000;
app.listen(PORT, () => console.log(`🚀 CORECHECK API LIVE ON PORT ${PORT}`));