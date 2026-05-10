import React, { useState, useEffect } from 'react';
import AdminDashboard from './AdminDashboard';
import BuildComparator from './BuildComparator';
import { generateCompatReport } from './PDFReport';
import './App.css';

const THEMES = ['dark', 'light', 'synthwave'];
const THEME_LABELS = { dark: '🌑 DARK', light: '☀️ LIGHT', synthwave: '🔥 SYNTHWAVE' };

// --- COMPATIBILITY GAUGE COMPONENT ---
const CompatGauge = ({ score, label, color }) => {
  const [animatedScore, setAnimatedScore] = useState(0);
  const radius = 70;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (animatedScore / 100) * circumference;

  useEffect(() => {
    let start = 0;
    const step = score / 60;
    const timer = setInterval(() => {
      start += step;
      if (start >= score) { setAnimatedScore(score); clearInterval(timer); }
      else setAnimatedScore(Math.round(start));
    }, 16);
    return () => clearInterval(timer);
  }, [score]);

  return (
    <div className="gauge-wrap">
      <svg width="180" height="180" viewBox="0 0 180 180" style={{ color: 'var(--text-main)' }}>
        <circle cx="90" cy="90" r={radius} fill="none" stroke="rgba(128,128,128,0.15)" strokeWidth="12" />
        <circle
          cx="90" cy="90" r={radius} fill="none"
          stroke={color} strokeWidth="12"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          strokeLinecap="round"
          transform="rotate(-90 90 90)"
          style={{ transition: 'stroke-dashoffset 0.05s linear', filter: `drop-shadow(0 0 8px ${color})` }}
        />
        <text x="90" y="85" textAnchor="middle" fill="currentColor" fontSize="28" fontWeight="900">{animatedScore}</text>
        <text x="90" y="105" textAnchor="middle" fill="var(--text-muted)" fontSize="11">OUT OF 100</text>
      </svg>
      <div className="gauge-label" style={{ color }}>{label}</div>
    </div>
  );
};

// --- TIER BADGE COMPONENT ---
const TierBadge = ({ score }) => {
  const getTier = (s) => {
    if (s >= 90) return { label: 'ULTRA',  emoji: '💎', color: '#00f2ff', glow: 'rgba(0,242,255,0.35)', desc: 'Maximum Performance' };
    if (s >= 70) return { label: 'HIGH',   emoji: '🔥', color: '#00ff88', glow: 'rgba(0,255,136,0.35)', desc: 'High Performance' };
    if (s >= 50) return { label: 'MEDIUM', emoji: '⚡', color: '#f5c518', glow: 'rgba(245,197,24,0.35)', desc: 'Medium Performance' };
    if (s >= 25) return { label: 'LOW',    emoji: '🔻', color: '#ff8c00', glow: 'rgba(255,140,0,0.35)',  desc: 'Low Performance' };
    return             { label: 'POTATO', emoji: '🥔', color: '#ff4b4b', glow: 'rgba(255,75,75,0.35)',  desc: 'Below Minimum' };
  };
  const tier = getTier(score);
  return (
    <div className="tier-badge" style={{ borderColor: tier.color, boxShadow: `0 0 30px ${tier.glow}` }}>
      <div className="tier-emoji">{tier.emoji}</div>
      <div className="tier-label" style={{ color: tier.color }}>{tier.label}</div>
      <div className="tier-desc">{tier.desc}</div>
    </div>
  );
};

function App() {
  const [view, setView] = useState('home'); // 'home' | 'results' | 'admin'
  const [theme, setTheme] = useState(() => localStorage.getItem('corecheck-theme') || 'dark');

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('corecheck-theme', theme);
  }, [theme]);

  const cycleTheme = () => {
    const next = THEMES[(THEMES.indexOf(theme) + 1) % THEMES.length];
    setTheme(next);
  };
  const [searchTerm, setSearchTerm] = useState('');
  const [game, setGame] = useState(null);
  const [loading, setLoading] = useState(false);
  const [specs, setSpecs] = useState({ cpu: "", gpu: "", ram: 0, os: "", freeStorage: null });

  useEffect(() => {
    fetch('https://hardware-api-gv85.onrender.com/get-my-specs')
      .then(res => res.json())
      .then(data => setSpecs(data))
      .catch(err => console.error("Hardware detection offline."));
  }, []);

  const handleSearch = async (e) => {
    e.preventDefault();
    if (!searchTerm) return;
    setLoading(true);
    try {
      const res = await fetch('https://hardware-api-gv85.onrender.com/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ gameName: searchTerm, userSpecs: specs }),
      });
      const data = await res.json();
      if (data && data.length > 0) {
        setGame(data[0]);
        setView('results');
      } else {
        alert("Software not found. Try the full official title.");
      }
    } catch (err) {
      alert("Backend is offline. Please run 'node server.js' in your terminal.");
    }
    setLoading(false);
  };

  const getStatusStyle = (status) => {
    if (status === 'PASS') return { label: 'PASS ✓', color: '#00ff88' };
    if (status === 'LIKELY_PASS') return { label: 'LIKELY PASS ✓', color: '#00f2ff' };
    if (status === 'FAIL') return { label: 'FAIL ✗', color: '#ff4b4b' };
    return { label: 'UNKNOWN', color: '#888' };
  };

  // Calculate compatibility score from results
  const calcCompatScore = (compat, freeStorage) => {
    if (!compat) return null;
    let score = 0;

    // CPU — 25pts
    if (compat.cpu.status === 'PASS') {
      score += 25;
      if (compat.cpu.userScore && compat.cpu.minScore) {
        const ratio = compat.cpu.userScore / compat.cpu.minScore;
        score += Math.min(10, Math.floor((ratio - 1) * 10));
      }
    } else if (compat.cpu.status === 'LIKELY_PASS') score += 22;
    else if (compat.cpu.status === 'UNKNOWN') score += 12;

    // GPU — 25pts
    if (compat.gpu.status === 'PASS') {
      score += 25;
      if (compat.gpu.userScore && compat.gpu.minScore) {
        const ratio = compat.gpu.userScore / compat.gpu.minScore;
        score += Math.min(10, Math.floor((ratio - 1) * 10));
      }
    } else if (compat.gpu.status === 'LIKELY_PASS') score += 22;
    else if (compat.gpu.status === 'UNKNOWN') score += 12;

    // RAM — 25pts
    if (compat.ram.status === 'PASS') score += 25;
    else if (compat.ram.status === 'UNKNOWN') score += 12;

    // Storage — 25pts
    if (compat.minStorage && freeStorage !== null) {
      if (freeStorage >= compat.minStorage) score += 25;
    } else {
      score += 12; // unknown storage = neutral
    }

    return Math.min(100, score);
  };

  const getScoreInfo = (score) => {
    if (score === null) return { label: 'ANALYZING...', color: '#888' };
    if (score >= 90) return { label: 'FULLY COMPATIBLE', color: '#00ff88' };
    if (score >= 70) return { label: 'COMPATIBLE', color: '#00f2ff' };
    if (score >= 50) return { label: 'BORDERLINE', color: '#f5c518' };
    if (score >= 25) return { label: 'LOW COMPATIBILITY', color: '#ff8c00' };
    return { label: 'NOT COMPATIBLE', color: '#ff4b4b' };
  };

  // --- ADMIN VIEW ---
  if (view === 'admin') {
    return <AdminDashboard onBack={() => setView('home')} />;
  }

  // --- BUILD COMPARATOR VIEW ---
  if (view === 'comparator') {
    return <BuildComparator onBack={() => setView('home')} detectedSpecs={specs} />;
  }

  // --- RESULTS VIEW ---
  if (view === 'results' && game) {
    const coverUrl = typeof game.coverUrl === 'string' && game.coverUrl
      ? `https:${game.coverUrl.replace('t_thumb', 't_cover_big')}`
      : "https://via.placeholder.com/220x300?text=No+Cover";

    const compat = game.compatibility;
    const gpuStatus = getStatusStyle(compat?.gpu?.status);
    const cpuStatus = getStatusStyle(compat?.cpu?.status);
    const ramStatus = getStatusStyle(compat?.ram?.status);

    const minStorage = compat?.minStorage;
    const storageStatus = getStatusStyle(
      minStorage && specs.freeStorage !== null
        ? (specs.freeStorage >= minStorage ? 'PASS' : 'FAIL')
        : 'UNKNOWN'
    );

    const finalScore = calcCompatScore(compat, specs.freeStorage);
    const scoreInfo = getScoreInfo(finalScore);

    return (
      <div className="results-page" style={{
        backgroundImage: `linear-gradient(rgba(11, 14, 20, 0.95), rgba(11, 14, 20, 0.95)), url(${game.steamInfo?.bg})`,
        backgroundSize: 'cover', backgroundPosition: 'center', backgroundAttachment: 'fixed'
      }}>
        <nav className="navbar">
          <div className="logo" onClick={() => setView('home')}>CORE<span>CHECK</span></div>
          <div style={{ display: 'flex', gap: 10 }}>
            <button className="theme-btn" onClick={cycleTheme}>{THEME_LABELS[theme]}</button>
            <button className="pdf-btn" onClick={() => generateCompatReport(game, specs, finalScore, scoreInfo, compat, storageStatus)}>
              📄 DOWNLOAD REPORT
            </button>
            <button className="back-btn" onClick={() => setView('comparator')}>⚡ COMPARE BUILDS</button>
            <button className="back-btn" onClick={() => setView('home')}>NEW SCAN</button>
          </div>
        </nav>

        <div className="container">

          {/* HEADER */}
          <header className="game-header">
            <img src={coverUrl} alt="Game Art" className="game-cover-img" />
            <div className="game-info-text">
              <div className="live-status-bar">
                <div className="status-item">
                  <span className="dot pulse red"></span>
                  <strong>LIVE PLAYERS:</strong>&nbsp;{game.live?.playerCount > 0 ? game.live.playerCount.toLocaleString() : "DATA UNAVAILABLE"}
                </div>
              </div>
              <h1>{game.name}</h1>
              <div className="status-banner">ANALYSIS COMPLETE: COMPATIBILITY OPTIMIZED</div>

              <div className="meta-row">
                <div className="meta-pill">
                  <span className="meta-label">PRICE</span>
                  <span className="meta-val">
                    {game.price?.discount > 0 ? (
                      <>
                        <span className="price-original">{game.price.original}</span>
                        <span className="price-current">{game.price.current}</span>
                        <span className="price-badge">-{game.price.discount}%</span>
                      </>
                    ) : (
                      <span className="price-current">{game.price?.current || "N/A"}</span>
                    )}
                  </span>
                </div>
                {game.releaseDate && (
                  <div className="meta-pill">
                    <span className="meta-label">RELEASED</span>
                    <span className="meta-val">{game.comingSoon ? `Coming ${game.releaseDate}` : game.releaseDate}</span>
                  </div>
                )}
                {game.reviewDesc && (
                  <div className="meta-pill">
                    <span className="meta-label">REVIEWS</span>
                    <span className={`meta-val review-${game.reviewDesc?.toLowerCase().replace(/ /g, '-')}`}>
                      {game.reviewDesc}{game.totalReviews ? ` (${game.totalReviews.toLocaleString()})` : ""}
                    </span>
                  </div>
                )}
              </div>

              {game.genres?.length > 0 && (
                <div className="tag-row">
                  {game.genres.map(g => <span key={g} className="tag">{g}</span>)}
                  {game.categories.map(c => <span key={c} className="tag tag-dim">{c}</span>)}
                </div>
              )}
            </div>
          </header>

          {/* --- FEATURE 1: COMPATIBILITY SCORE --- */}
          {finalScore !== null && (
            <div className="compat-score-section">
              <CompatGauge score={finalScore} label={scoreInfo.label} color={scoreInfo.color} />
              <div className="compat-score-info">
                <h2 className="compat-title" style={{ color: scoreInfo.color }}>{scoreInfo.label}</h2>
                <p className="compat-desc">
                  {finalScore >= 90 && "Your system exceeds all minimum requirements. Expect smooth performance."}
                  {finalScore >= 70 && finalScore < 90 && "Your system meets the requirements comfortably."}
                  {finalScore >= 50 && finalScore < 70 && "Your system barely meets some requirements. Performance may vary."}
                  {finalScore >= 25 && finalScore < 50 && "Your system struggles to meet minimum requirements. Upgrades recommended."}
                  {finalScore < 25 && "Your system does not meet the minimum requirements for this software."}
                </p>
                <div className="compat-breakdown">
                  <span style={{ color: cpuStatus.color }}>CPU: {cpuStatus.label}</span>
                  <span style={{ color: gpuStatus.color }}>GPU: {gpuStatus.label}</span>
                  <span style={{ color: ramStatus.color }}>RAM: {ramStatus.label}</span>
                  <span style={{ color: storageStatus.color }}>STORAGE: {storageStatus.label}</span>
                </div>
              </div>
            <TierBadge score={finalScore} />
            </div>
          )}

          {/* HARDWARE COMPATIBILITY GRID */}
          <div className="spec-grid">
            <div className={`spec-card ${compat?.cpu?.status === 'FAIL' ? 'card-fail' : compat?.cpu?.status === 'PASS' ? 'card-pass' : ''}`}>
              <span className="label">PROCESSOR</span>
              <div className="spec-val">{specs.cpu}</div>
              {compat?.cpu?.minName && <div className="target-val">Min: {compat.cpu.minName}</div>}
              {compat?.cpu?.userScore && compat?.cpu?.minScore && (
                <div className="score-bar-wrap">
                  <div className="score-bar" style={{ width: `${Math.min(100, (compat.cpu.userScore / compat.cpu.minScore) * 50)}%`, background: cpuStatus.color }}></div>
                </div>
              )}
              <div className="pass-status" style={{ color: cpuStatus.color }}>
                {cpuStatus.label}
                {compat?.cpu?.userScore && compat?.cpu?.minScore && (
                  <span className="score-detail"> ({compat.cpu.userScore.toLocaleString()} vs {compat.cpu.minScore.toLocaleString()})</span>
                )}
              </div>
            </div>

            <div className={`spec-card highlight-card ${compat?.gpu?.status === 'FAIL' ? 'card-fail' : compat?.gpu?.status === 'PASS' ? 'card-pass' : ''}`}>
              <span className="label">GRAPHICS</span>
              <div className="spec-val">{specs.gpu}</div>
              {compat?.gpu?.minName && <div className="target-val">Min: {compat.gpu.minName}</div>}
              {compat?.gpu?.userScore && compat?.gpu?.minScore && (
                <div className="score-bar-wrap">
                  <div className="score-bar" style={{ width: `${Math.min(100, (compat.gpu.userScore / compat.gpu.minScore) * 50)}%`, background: gpuStatus.color }}></div>
                </div>
              )}
              <div className="pass-status" style={{ color: gpuStatus.color }}>
                {gpuStatus.label}
                {compat?.gpu?.userScore && compat?.gpu?.minScore && (
                  <span className="score-detail"> ({compat.gpu.userScore.toLocaleString()} vs {compat.gpu.minScore.toLocaleString()})</span>
                )}
              </div>
            </div>

            <div className={`spec-card ${compat?.ram?.status === 'FAIL' ? 'card-fail' : compat?.ram?.status === 'PASS' ? 'card-pass' : ''}`}>
              <span className="label">MEMORY</span>
              <div className="spec-val">{specs.ram} GB</div>
              {compat?.ram?.minRAM && <div className="target-val">Min: {compat.ram.minRAM} GB</div>}
              <div className="pass-status" style={{ color: ramStatus.color }}>{ramStatus.label}</div>
            </div>

            <div className={`spec-card ${storageStatus.label === 'FAIL ✗' ? 'card-fail' : storageStatus.label === 'PASS ✓' ? 'card-pass' : ''}`}>
              <span className="label">STORAGE</span>
              <div className="spec-val">{specs.freeStorage !== null ? `${specs.freeStorage} GB free` : 'Unknown'}</div>
              {minStorage && <div className="target-val">Required: {minStorage} GB</div>}
              <div className="pass-status" style={{ color: storageStatus.color }}>{storageStatus.label}</div>
            </div>
          </div>

          {/* UPGRADE RECOMMENDER */}
          {game.upgrades?.length > 0 && (
            <div className="upgrade-section">
              <div className="ach-header">
                <h3>UPGRADE RECOMMENDATIONS</h3>
                <p>Suggested hardware upgrades to meet or exceed requirements</p>
              </div>
              <div className="upgrade-grid">
                {game.upgrades.map((u, i) => (
                  <div key={i} className={"upgrade-card upgrade-type-" + u.type.toLowerCase()}>
                    <div className="upgrade-header">
                      <span className="upgrade-icon">{u.icon}</span>
                      <span className="upgrade-type-badge">{u.type} UPGRADE</span>
                      <span className="upgrade-tier-badge">{u.recommendedType}</span>
                    </div>
                    <div className="upgrade-reason">{u.reason}</div>
                    <div className="upgrade-current">Current: <span>{u.currentHardware}</span></div>
                    <div className="upgrade-arrow-row">↓ RECOMMENDED</div>
                    <div className="upgrade-name">{u.recommended}</div>
                    {u.score && <div className="upgrade-score">Benchmark Score: {u.score.toLocaleString()} pts</div>}
                    <div className="upgrade-meta">
                      <span className="upgrade-price">{u.price}</span>
                      <span className="upgrade-boost">{u.improvement}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* OFFICIAL SPECS */}
          <div className="details-section">
            <div className="req-col">
              <h3>OFFICIAL MINIMUM SPECS</h3>
              <div className="steam-text-content" dangerouslySetInnerHTML={{ __html: game.steamInfo?.min }} />
            </div>
            <div className="req-col">
              <h3>OFFICIAL RECOMMENDED SPECS</h3>
              <div className="steam-text-content" dangerouslySetInnerHTML={{ __html: game.steamInfo?.rec }} />
            </div>
          </div>

          {/* LATEST NEWS */}
          {game.news?.length > 0 && (
            <div className="news-section">
              <div className="ach-header">
                <h3>LATEST NEWS & UPDATES</h3>
                <p>Recent patches and announcements from Steam</p>
              </div>
              <div className="news-list">
                {game.news.map((item, i) => (
                  <a key={i} href={item.url} target="_blank" rel="noreferrer" className="news-pill">
                    <span className="news-title">{item.title}</span>
                    <span className="news-date">{item.date}</span>
                  </a>
                ))}
              </div>
            </div>
          )}

          {/* RAREST ACHIEVEMENTS */}
          <div className="community-section">
            <div className="ach-header">
              <h3>RAREST ACHIEVEMENTS</h3>
              <p>Global Rarity Data from Steam Community</p>
            </div>
            <div className="achievement-grid">
              {Array.isArray(game.live?.achievements) && game.live.achievements.length > 0 ? (
                game.live.achievements.map((ach, i) => (
                  <div key={ach.name || i} className="ach-pill">
                    <span className="ach-name">#{i + 1} RAREST ACHIEVEMENT</span>
                    <span className="ach-percent">{parseFloat(ach.percent || 0).toFixed(1)}% Players</span>
                  </div>
                ))
              ) : (
                <p className="no-data">No achievement stats available for this title.</p>
              )}
            </div>
          </div>

        </div>
      </div>
    );
  }

  // --- HOME VIEW ---
  return (
    <div className="home-page">
      <div className="home-content">
        <h1 className="main-title">CORE<span>CHECK</span></h1>
        <p className="tagline">HARDWARE DIAGNOSTIC ENGINE</p>
        <form onSubmit={handleSearch} className="search-box-container">
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search Software Requirements..."
            autoFocus
          />
          <button type="submit" disabled={loading}>
            {loading ? "SCANNING..." : "ANALYZE"}
          </button>
        </form>
        <div className="detected-footer">
          Detected: <span className="neon">{specs.gpu}</span> | <span className="neon">{specs.ram}GB RAM</span>
        </div>
        <div style={{ display: 'flex', gap: 8, marginTop: 20, justifyContent: 'center' }}>
          <button className="theme-btn" onClick={cycleTheme}>{THEME_LABELS[theme]}</button>
          <button className="admin-btn" onClick={() => setView('admin')}>⚙ ADMIN</button>
          <button className="admin-btn" onClick={() => setView('comparator')}>⚡ COMPARE BUILDS</button>
        </div>
      </div>
    </div>
  );
}

export default App;
