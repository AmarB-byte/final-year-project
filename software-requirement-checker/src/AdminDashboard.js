import React, { useState, useEffect, useRef } from 'react';

const ADMIN_PASSWORD = 'corecheck2024';

const AdminDashboard = ({ onBack }) => {
  const [authed, setAuthed] = useState(false);
  const [passwordInput, setPasswordInput] = useState('');
  const [error, setError] = useState('');
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(false);

  const barChartRef = useRef(null);
  const pieChartRef = useRef(null);
  const dailyChartRef = useRef(null);
  const gpuChartRef = useRef(null);
  const chartInstances = useRef({});

  const handleLogin = async (e) => {
    e.preventDefault();
    const res = await fetch('https://hardware-api-gv85.onrender.com/admin/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: passwordInput })
    });
    const data = await res.json();
    if (data.success) { setAuthed(true); setError(''); }
    else setError('Invalid password');
  };

  const fetchStats = async () => {
    setLoading(true);
    try {
      const res = await fetch(`https://hardware-api-gv85.onrender.com/admin/stats?password=${ADMIN_PASSWORD}`);
      const data = await res.json();
      setStats(data);
    } catch (e) {
      console.error('Failed to fetch stats');
    }
    setLoading(false);
  };

  useEffect(() => {
    if (authed) fetchStats();
  }, [authed]);

  useEffect(() => {
    if (!stats) return;

    // Destroy previous chart instances
    Object.values(chartInstances.current).forEach(c => c?.destroy());
    chartInstances.current = {};

    // Load Chart.js dynamically
    const script = document.createElement('script');
    script.src = 'https://cdnjs.cloudflare.com/ajax/libs/Chart.js/4.4.0/chart.umd.min.js';
    script.onload = () => buildCharts();
    if (!window.Chart) document.head.appendChild(script);
    else buildCharts();

    function buildCharts() {
      const Chart = window.Chart;

      // Top Software Bar Chart
      if (barChartRef.current && stats.topSoftware.length > 0) {
        chartInstances.current.bar = new Chart(barChartRef.current, {
          type: 'bar',
          data: {
            labels: stats.topSoftware.map(s => s.name),
            datasets: [{
              label: 'Searches',
              data: stats.topSoftware.map(s => s.count),
              backgroundColor: 'rgba(0, 242, 255, 0.3)',
              borderColor: '#00f2ff',
              borderWidth: 2,
              borderRadius: 6,
            }]
          },
          options: {
            responsive: true,
            plugins: { legend: { display: false } },
            scales: {
              x: { ticks: { color: '#888', maxRotation: 30 }, grid: { color: 'rgba(255,255,255,0.05)' } },
              y: { ticks: { color: '#888' }, grid: { color: 'rgba(255,255,255,0.05)' } }
            }
          }
        });
      }

      // Pass/Fail Pie Chart
      if (pieChartRef.current) {
        chartInstances.current.pie = new Chart(pieChartRef.current, {
          type: 'doughnut',
          data: {
            labels: ['Compatible (70+)', 'Borderline (40-69)', 'Not Compatible (<40)'],
            datasets: [{
              data: [stats.passCount, stats.unknownCount, stats.failCount],
              backgroundColor: ['rgba(0,255,136,0.7)', 'rgba(245,197,24,0.7)', 'rgba(255,75,75,0.7)'],
              borderColor: ['#00ff88', '#f5c518', '#ff4b4b'],
              borderWidth: 2
            }]
          },
          options: {
            responsive: true,
            plugins: {
              legend: { position: 'bottom', labels: { color: '#888', padding: 15 } }
            },
            cutout: '65%'
          }
        });
      }

      // Daily Searches Line Chart
      if (dailyChartRef.current && stats.dailyData.length > 0) {
        chartInstances.current.daily = new Chart(dailyChartRef.current, {
          type: 'line',
          data: {
            labels: stats.dailyData.map(d => d.date),
            datasets: [{
              label: 'Searches',
              data: stats.dailyData.map(d => d.count),
              borderColor: '#7000ff',
              backgroundColor: 'rgba(112,0,255,0.15)',
              borderWidth: 2,
              fill: true,
              tension: 0.4,
              pointBackgroundColor: '#7000ff',
              pointRadius: 4
            }]
          },
          options: {
            responsive: true,
            plugins: { legend: { display: false } },
            scales: {
              x: { ticks: { color: '#888' }, grid: { color: 'rgba(255,255,255,0.05)' } },
              y: { ticks: { color: '#888', stepSize: 1 }, grid: { color: 'rgba(255,255,255,0.05)' } }
            }
          }
        });
      }

      // Top GPUs Bar Chart
      if (gpuChartRef.current && stats.topGPUs.length > 0) {
        chartInstances.current.gpu = new Chart(gpuChartRef.current, {
          type: 'bar',
          data: {
            labels: stats.topGPUs.map(g => g.name.length > 20 ? g.name.substring(0, 20) + '...' : g.name),
            datasets: [{
              label: 'Users',
              data: stats.topGPUs.map(g => g.count),
              backgroundColor: 'rgba(0,255,136,0.3)',
              borderColor: '#00ff88',
              borderWidth: 2,
              borderRadius: 6,
            }]
          },
          options: {
            indexAxis: 'y',
            responsive: true,
            plugins: { legend: { display: false } },
            scales: {
              x: { ticks: { color: '#888' }, grid: { color: 'rgba(255,255,255,0.05)' } },
              y: { ticks: { color: '#888', font: { size: 11 } }, grid: { display: false } }
            }
          }
        });
      }
    }

    return () => {
      Object.values(chartInstances.current).forEach(c => c?.destroy());
    };
  }, [stats]);

  // LOGIN SCREEN
  if (!authed) {
    return (
      <div className="admin-login">
        <div className="admin-login-box">
          <div className="logo" style={{ fontSize: '2rem', fontWeight: 900, marginBottom: 8 }}>
            CORE<span style={{ color: '#00f2ff' }}>CHECK</span>
          </div>
          <p style={{ color: '#666', marginBottom: 30, letterSpacing: 2, fontSize: '0.8rem' }}>ADMIN DASHBOARD</p>
          <form onSubmit={handleLogin}>
            <input
              type="password"
              placeholder="Enter admin password..."
              value={passwordInput}
              onChange={e => setPasswordInput(e.target.value)}
              className="admin-input"
              autoFocus
            />
            {error && <div className="admin-error">{error}</div>}
            <button type="submit" className="admin-login-btn">ACCESS DASHBOARD</button>
          </form>
          <button onClick={onBack} className="admin-back-link">← Back to App</button>
        </div>
      </div>
    );
  }

  // DASHBOARD
  return (
    <div className="admin-page">
      <nav className="navbar">
        <div className="logo">CORE<span>CHECK</span> <span style={{ color: '#666', fontSize: '0.8rem', fontWeight: 400 }}>/ ADMIN</span></div>
        <div style={{ display: 'flex', gap: 12 }}>
          <button className="back-btn" onClick={fetchStats}>↻ REFRESH</button>
          <button className="back-btn" onClick={onBack}>← EXIT</button>
        </div>
      </nav>

      <div className="container" style={{ marginTop: 40 }}>
        {loading ? (
          <div style={{ textAlign: 'center', color: '#888', padding: 60 }}>Loading stats...</div>
        ) : stats ? (
          <>
            {/* STAT CARDS ROW */}
            <div className="admin-stat-row">
              <div className="admin-stat-card">
                <div className="admin-stat-val" style={{ color: '#00f2ff' }}>{stats.totalSearches}</div>
                <div className="admin-stat-label">TOTAL SEARCHES</div>
              </div>
              <div className="admin-stat-card">
                <div className="admin-stat-val" style={{ color: '#00ff88' }}>{stats.todaySearches}</div>
                <div className="admin-stat-label">TODAY</div>
              </div>
              <div className="admin-stat-card">
                <div className="admin-stat-val" style={{ color: '#f5c518' }}>{stats.avgScore}</div>
                <div className="admin-stat-label">AVG COMPAT SCORE</div>
              </div>
              <div className="admin-stat-card">
                <div className="admin-stat-val" style={{ color: '#00ff88' }}>{stats.passCount}</div>
                <div className="admin-stat-label">COMPATIBLE</div>
              </div>
              <div className="admin-stat-card">
                <div className="admin-stat-val" style={{ color: '#ff4b4b' }}>{stats.failCount}</div>
                <div className="admin-stat-label">NOT COMPATIBLE</div>
              </div>
            </div>

            {/* CHARTS ROW 1 */}
            <div className="admin-charts-row">
              <div className="admin-chart-card" style={{ flex: 2 }}>
                <h3 className="admin-chart-title">MOST SEARCHED SOFTWARE</h3>
                <canvas ref={barChartRef}></canvas>
                {stats.topSoftware.length === 0 && <p className="no-data">No data yet — make some searches first!</p>}
              </div>
              <div className="admin-chart-card" style={{ flex: 1 }}>
                <h3 className="admin-chart-title">COMPATIBILITY DISTRIBUTION</h3>
                <canvas ref={pieChartRef}></canvas>
              </div>
            </div>

            {/* CHARTS ROW 2 */}
            <div className="admin-charts-row">
              <div className="admin-chart-card" style={{ flex: 1 }}>
                <h3 className="admin-chart-title">SEARCHES (LAST 7 DAYS)</h3>
                <canvas ref={dailyChartRef}></canvas>
              </div>
              <div className="admin-chart-card" style={{ flex: 1 }}>
                <h3 className="admin-chart-title">TOP USER GPUs</h3>
                <canvas ref={gpuChartRef}></canvas>
                {stats.topGPUs.length === 0 && <p className="no-data">No GPU data yet.</p>}
              </div>
            </div>

            {/* RECENT SEARCHES TABLE */}
            <div className="admin-chart-card">
              <h3 className="admin-chart-title">RECENT SEARCHES</h3>
              {stats.recentSearches.length === 0 ? (
                <p className="no-data">No searches yet — make some searches first!</p>
              ) : (
                <div className="admin-table-wrap">
                  <table className="admin-table">
                    <thead>
                      <tr>
                        <th>SOFTWARE</th>
                        <th>GPU</th>
                        <th>CPU</th>
                        <th>SCORE</th>
                        <th>TIME</th>
                      </tr>
                    </thead>
                    <tbody>
                      {stats.recentSearches.map((s, i) => (
                        <tr key={i}>
                          <td>{s.softwareName}</td>
                          <td style={{ color: '#888', fontSize: '0.8rem' }}>{s.userGPU}</td>
                          <td style={{ color: '#888', fontSize: '0.8rem' }}>{s.userCPU}</td>
                          <td>
                            <span style={{
                              color: s.compatScore >= 70 ? '#00ff88' : s.compatScore >= 40 ? '#f5c518' : '#ff4b4b',
                              fontWeight: 900
                            }}>
                              {s.compatScore ?? 'N/A'}
                            </span>
                          </td>
                          <td style={{ color: '#555', fontSize: '0.75rem' }}>{s.timestamp}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </>
        ) : null}
      </div>
    </div>
  );
};

export default AdminDashboard;
