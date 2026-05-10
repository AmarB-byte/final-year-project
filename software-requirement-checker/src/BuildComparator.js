import React, { useState, useEffect } from 'react';
import { generateBuildReport } from './PDFReport';

const RAM_OPTIONS = [2, 4, 8, 16, 32, 64, 128];
const STORAGE_OPTIONS = [64, 128, 256, 512, 1024, 2048];

const BuildComparator = ({ onBack, detectedSpecs }) => {
  const [gpuList, setGpuList] = useState([]);
  const [cpuList, setCpuList] = useState([]);
  const [softwareName, setSoftwareName] = useState('');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null);

  const emptyBuild = { cpu: '', gpu: '', ram: 8, storage: 256 };
  const [buildA, setBuildA] = useState({ ...emptyBuild });
  const [buildB, setBuildB] = useState({ ...emptyBuild });

  useEffect(() => {
    fetch('https://hardware-api-gv85.onrender.com/hardware-list')
      .then(r => r.json())
      .then(data => {
        setGpuList(data.gpus || []);
        setCpuList(data.cpus || []);
      })
      .catch(() => {});
  }, []);

  const applyMySpecs = (setter) => {
    if (!detectedSpecs) return;
    setter({
      cpu: detectedSpecs.cpu || '',
      gpu: detectedSpecs.gpu || '',
      ram: detectedSpecs.ram || 8,
      storage: detectedSpecs.freeStorage || 256,
    });
  };

  const handleCompare = async () => {
    setLoading(true);
    setResult(null);
    try {
      const res = await fetch('https://hardware-api-gv85.onrender.com/compare-builds', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ buildA, buildB, softwareName: softwareName.trim() })
      });
      const data = await res.json();
      setResult(data);
    } catch (e) {
      alert('Backend error. Make sure server.js is running.');
    }
    setLoading(false);
  };

  const getStatusColor = (s) => {
    if (s === 'PASS') return '#00ff88';
    if (s === 'LIKELY_PASS') return '#00f2ff';
    if (s === 'FAIL') return '#ff4b4b';
    return '#888';
  };

  const ScoreBar = ({ scoreA, scoreB, maxScore }) => {
    const max = maxScore || Math.max(scoreA || 1, scoreB || 1, 1);
    const pctA = Math.round(((scoreA || 0) / max) * 100);
    const pctB = Math.round(((scoreB || 0) / max) * 100);
    return (
      <div className="cmp-bar-group">
        <div className="cmp-bar-row">
          <span className="cmp-bar-label" style={{ color: '#00f2ff' }}>A</span>
          <div className="cmp-bar-track">
            <div className="cmp-bar-fill" style={{ width: `${pctA}%`, background: 'linear-gradient(90deg, #00f2ff, #7000ff)' }}></div>
          </div>
          <span className="cmp-bar-score">{scoreA?.toLocaleString() || '—'}</span>
        </div>
        <div className="cmp-bar-row">
          <span className="cmp-bar-label" style={{ color: '#ff8c00' }}>B</span>
          <div className="cmp-bar-track">
            <div className="cmp-bar-fill" style={{ width: `${pctB}%`, background: 'linear-gradient(90deg, #ff8c00, #ff4b4b)' }}></div>
          </div>
          <span className="cmp-bar-score">{scoreB?.toLocaleString() || '—'}</span>
        </div>
      </div>
    );
  };

  const BuildForm = ({ build, setBuild, label, accent }) => (
    <div className="cmp-build-card" style={{ '--accent': accent }}>
      <div className="cmp-build-header">
        <span className="cmp-build-label" style={{ color: accent }}>{label}</span>
        <button className="cmp-use-my-btn" onClick={() => applyMySpecs(setBuild)}>
          ⚡ USE MY SPECS
        </button>
      </div>

      <label className="cmp-field-label">PROCESSOR</label>
      <select className="cmp-select" value={build.cpu} onChange={e => setBuild(p => ({ ...p, cpu: e.target.value }))}>
        <option value="">— Select CPU —</option>
        <optgroup label="Your Detected Hardware">
          {detectedSpecs?.cpu && <option value={detectedSpecs.cpu}>{detectedSpecs.cpu} (Detected)</option>}
        </optgroup>
        <optgroup label="All CPUs">
          {cpuList.map(c => (
            <option key={c.name} value={c.name}>{c.name} — {c.score.toLocaleString()} pts</option>
          ))}
        </optgroup>
      </select>

      <label className="cmp-field-label">GRAPHICS CARD</label>
      <select className="cmp-select" value={build.gpu} onChange={e => setBuild(p => ({ ...p, gpu: e.target.value }))}>
        <option value="">— Select GPU —</option>
        <optgroup label="Your Detected Hardware">
          {detectedSpecs?.gpu && <option value={detectedSpecs.gpu}>{detectedSpecs.gpu} (Detected)</option>}
        </optgroup>
        <optgroup label="All GPUs">
          {gpuList.map(g => (
            <option key={g.name} value={g.name}>{g.name} — {g.score.toLocaleString()} pts</option>
          ))}
        </optgroup>
      </select>

      <div className="cmp-two-col">
        <div>
          <label className="cmp-field-label">RAM (GB)</label>
          <select className="cmp-select" value={build.ram} onChange={e => setBuild(p => ({ ...p, ram: parseInt(e.target.value) }))}>
            {RAM_OPTIONS.map(r => <option key={r} value={r}>{r} GB</option>)}
          </select>
        </div>
        <div>
          <label className="cmp-field-label">STORAGE (GB)</label>
          <select className="cmp-select" value={build.storage} onChange={e => setBuild(p => ({ ...p, storage: parseInt(e.target.value) }))}>
            {STORAGE_OPTIONS.map(s => <option key={s} value={s}>{s} GB</option>)}
          </select>
        </div>
      </div>

      {/* Summary of selected */}
      {(build.cpu || build.gpu) && (
        <div className="cmp-build-summary">
          {build.cpu && <div className="cmp-summary-item">⚙️ {build.cpu}</div>}
          {build.gpu && <div className="cmp-summary-item">🖥️ {build.gpu}</div>}
          <div className="cmp-summary-item">💾 {build.ram}GB RAM · {build.storage}GB Storage</div>
        </div>
      )}
    </div>
  );

  const getVerdictColor = (winner) => {
    if (winner === 'A') return '#00f2ff';
    if (winner === 'B') return '#ff8c00';
    return '#888';
  };

  return (
    <div className="cmp-page">
      <nav className="navbar">
        <div className="logo">
          CORE<span>CHECK</span>
          <span style={{ color: '#555', fontSize: '0.8rem', fontWeight: 400, marginLeft: 8 }}>/ BUILD COMPARATOR</span>
        </div>
        <button className="back-btn" onClick={onBack}>← BACK</button>
      </nav>

      <div className="container" style={{ marginTop: 40 }}>

        <div className="cmp-page-intro">
          <h2 className="cmp-page-title">BUILD COMPARATOR</h2>
          <p className="cmp-page-desc">Select components for two PC builds and compare their performance side by side. Optionally test both against a specific software title.</p>
        </div>

        {/* BUILD FORMS */}
        <div className="cmp-builds-row">
          <BuildForm build={buildA} setBuild={setBuildA} label="BUILD A" accent="#00f2ff" />
          <div className="cmp-vs-divider">VS</div>
          <BuildForm build={buildB} setBuild={setBuildB} label="BUILD B" accent="#ff8c00" />
        </div>

        {/* SOFTWARE TEST INPUT */}
        <div className="cmp-software-section">
          <label className="cmp-field-label">TEST AGAINST SOFTWARE (OPTIONAL)</label>
          <div className="cmp-software-row">
            <input
              className="cmp-software-input"
              type="text"
              placeholder="Enter software name e.g. Blender, Counter-Strike 2, Adobe Premiere..."
              value={softwareName}
              onChange={e => setSoftwareName(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && handleCompare()}
            />
            <button className="cmp-compare-btn" onClick={handleCompare} disabled={loading}>
              {loading ? 'ANALYZING...' : '⚡ COMPARE BUILDS'}
            </button>
          </div>
        </div>

        {/* RESULTS */}
        {result && (
          <div className="cmp-results">

            {/* DOWNLOAD BUTTON */}
            <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 16 }}>
              <button
                className="pdf-btn"
                onClick={() => generateBuildReport(buildA, buildB, result, softwareName)}
              >
                📄 DOWNLOAD REPORT
              </button>
            </div>

            {/* WINNER BANNER */}
            <div className="cmp-winner-banner" style={{ borderColor: getVerdictColor(result.winner) }}>
              <span className="cmp-winner-icon">{result.winner ? '🏆' : '🤝'}</span>
              <div>
                <div className="cmp-winner-title" style={{ color: getVerdictColor(result.winner) }}>
                  {result.winner === 'A' ? 'BUILD A WINS' : result.winner === 'B' ? 'BUILD B WINS' : 'TOO CLOSE TO CALL'}
                </div>
                <div className="cmp-winner-reason">{result.winnerReason}</div>
              </div>
            </div>

            {/* COMPONENT BREAKDOWN */}
            <div className="cmp-scores-grid">
              {[
                { label: 'PROCESSOR', scoreA: result.cpuScoreA, scoreB: result.cpuScoreB, key: 'PROCESSOR' },
                { label: 'GRAPHICS', scoreA: result.gpuScoreA, scoreB: result.gpuScoreB, key: 'GRAPHICS' },
                { label: 'MEMORY', scoreA: result.ramA, scoreB: result.ramB, key: 'MEMORY', unit: 'GB' },
                { label: 'STORAGE', scoreA: result.storageA, scoreB: result.storageB, key: 'STORAGE', unit: 'GB' },
              ].map(({ label, scoreA, scoreB, key, unit }) => {
                const verdict = result.verdicts?.find(v => v.component === key);
                return (
                  <div key={key} className="cmp-score-card">
                    <div className="cmp-score-title">{label}</div>
                    <ScoreBar
                      scoreA={scoreA}
                      scoreB={scoreB}
                      maxScore={Math.max(scoreA || 1, scoreB || 1) * 1.15}
                    />
                    <div className="cmp-score-labels">
                      <span style={{ color: '#00f2ff' }}>{scoreA?.toLocaleString() || '—'}{unit ? ' ' + unit : ' pts'}</span>
                      <span style={{ color: '#ff8c00' }}>{scoreB?.toLocaleString() || '—'}{unit ? ' ' + unit : ' pts'}</span>
                    </div>
                    {verdict && (
                      <div className="cmp-verdict" style={{ color: getVerdictColor(verdict.winner) }}>
                        {verdict.winner === 'TIE' ? '🤝 ' : verdict.winner === 'A' ? '🏆 Build A — ' : '🏆 Build B — '}
                        {verdict.margin}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* GAME/SOFTWARE RESULTS */}
            {result.gameResults && (
              <div className="cmp-game-results">
                <h3 className="cmp-section-title">
                  SOFTWARE COMPATIBILITY — {result.gameResults.name.toUpperCase()}
                </h3>
                <div className="cmp-game-row">
                  {['buildA', 'buildB'].map((key, i) => {
                    const bd = result.gameResults[key];
                    const accent = i === 0 ? '#00f2ff' : '#ff8c00';
                    const scoreColor = bd.overall === 'PASS' ? '#00ff88' : bd.overall === 'FAIL' ? '#ff4b4b' : '#f5c518';
                    return (
                      <div key={key} className={`cmp-game-card ${bd.overall === 'PASS' ? 'cmp-game-pass' : bd.overall === 'FAIL' ? 'cmp-game-fail' : 'cmp-game-border'}`}>
                        <div className="cmp-game-build-label" style={{ color: accent }}>
                          {i === 0 ? 'BUILD A' : 'BUILD B'}
                        </div>
                        <div className="cmp-game-score-num" style={{ color: scoreColor }}>{bd.score}</div>
                        <div className="cmp-game-score-label" style={{ color: scoreColor }}>{bd.overall}</div>
                        <div className="cmp-game-breakdown">
                          <span style={{ color: getStatusColor(bd.cpu) }}>CPU: {bd.cpu.replace('_', ' ')}</span>
                          <span style={{ color: getStatusColor(bd.gpu) }}>GPU: {bd.gpu.replace('_', ' ')}</span>
                          <span style={{ color: getStatusColor(bd.ram) }}>RAM: {bd.ram}</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

          </div>
        )}

      </div>
    </div>
  );
};

export default BuildComparator;
