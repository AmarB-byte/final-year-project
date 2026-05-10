// PDFReport.js - Generates PDF reports using jsPDF

const loadJsPDF = () => new Promise((resolve) => {
    if (window.jspdf) return resolve(window.jspdf.jsPDF);
    const script = document.createElement('script');
    script.src = 'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js';
    script.onload = () => resolve(window.jspdf.jsPDF);
    document.head.appendChild(script);
});

const hexToRgb = (hex) => {
    if (!hex || hex.length < 7) return [136, 136, 136];
    return [parseInt(hex.slice(1,3),16), parseInt(hex.slice(3,5),16), parseInt(hex.slice(5,7),16)];
};

const STATUS_COLORS = {
    PASS: '#00ff88', LIKELY_PASS: '#00f2ff', FAIL: '#ff4b4b', UNKNOWN: '#888888'
};

// =============================================
// SOFTWARE COMPATIBILITY REPORT
// =============================================
export const generateCompatReport = async (game, specs, finalScore, scoreInfo, compat, storageStatus) => {
    const jsPDF = await loadJsPDF();
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    const W = 210, H = 297, margin = 18;
    let y = 0;

    // HEADER
    doc.setFillColor(11, 14, 20);
    doc.rect(0, 0, W, 45, 'F');
    doc.setFillColor(0, 242, 255);
    doc.rect(0, 43, W, 2, 'F');
    doc.setTextColor(0, 242, 255);
    doc.setFontSize(22); doc.setFont('helvetica', 'bold');
    doc.text('CORE', margin, 22);
    doc.setTextColor(255,255,255);
    doc.text('CHECK', margin + doc.getTextWidth('CORE'), 22);
    doc.setTextColor(136,136,136); doc.setFontSize(8); doc.setFont('helvetica','normal');
    doc.text('HARDWARE COMPATIBILITY REPORT', margin, 30);
    doc.text(`Generated: ${new Date().toLocaleString()}`, margin, 36);
    doc.setTextColor(255,255,255); doc.setFontSize(13); doc.setFont('helvetica','bold');
    doc.text((game.name || 'Unknown').substring(0,40), W - margin, 22, { align: 'right' });

    y = 55;

    // SCORE BOX
    const sc = hexToRgb(scoreInfo?.color || '#00f2ff');
    doc.setFillColor(20,25,35);
    doc.roundedRect(margin, y, W-margin*2, 38, 4, 4, 'F');
    doc.setDrawColor(...sc); doc.setLineWidth(0.8);
    doc.roundedRect(margin, y, W-margin*2, 38, 4, 4, 'S');
    doc.setDrawColor(...sc); doc.setLineWidth(1.5);
    doc.circle(margin+22, y+19, 13, 'S');
    doc.setTextColor(...sc); doc.setFontSize(16); doc.setFont('helvetica','bold');
    doc.text(String(finalScore||0), margin+22, y+23, { align:'center' });
    doc.setFontSize(6); doc.setTextColor(136,136,136);
    doc.text('/ 100', margin+22, y+29, { align:'center' });
    doc.setTextColor(...sc); doc.setFontSize(15); doc.setFont('helvetica','bold');
    doc.text(scoreInfo?.label || '', margin+42, y+17);
    doc.setTextColor(170,170,170); doc.setFontSize(8.5); doc.setFont('helvetica','normal');
    const desc = finalScore>=90?'System exceeds all requirements — smooth performance expected.':
                 finalScore>=70?'System meets requirements comfortably.':
                 finalScore>=50?'System barely meets some requirements.':
                 finalScore>=25?'Upgrades recommended for better compatibility.':
                 'System does not meet minimum requirements.';
    doc.text(desc, margin+42, y+26);
    const tier = finalScore>=90?'ULTRA':finalScore>=70?'HIGH':finalScore>=50?'MEDIUM':finalScore>=25?'LOW':'POTATO';
    doc.setTextColor(...sc); doc.setFontSize(10); doc.setFont('helvetica','bold');
    doc.text(tier, W-margin-4, y+20, { align:'right' });
    y += 46;

    // HARDWARE SECTION
    doc.setTextColor(0,242,255); doc.setFontSize(10); doc.setFont('helvetica','bold');
    doc.text('YOUR HARDWARE vs MINIMUM REQUIREMENTS', margin, y);
    doc.setDrawColor(0,242,255); doc.setLineWidth(0.3);
    doc.line(margin, y+2, W-margin, y+2);
    y += 8;

    const hw = [
        ['PROCESSOR', specs?.cpu||'Unknown', compat?.cpu?.minName||'—', compat?.cpu?.status||'UNKNOWN',
         compat?.cpu?.userScore, compat?.cpu?.minScore],
        ['GRAPHICS', specs?.gpu||'Unknown', compat?.gpu?.minName||'—', compat?.gpu?.status||'UNKNOWN',
         compat?.gpu?.userScore, compat?.gpu?.minScore],
        ['MEMORY', `${specs?.ram||0} GB`, compat?.ram?.minRAM?`${compat.ram.minRAM} GB`:'—', compat?.ram?.status||'UNKNOWN', null, null],
        ['STORAGE', `${specs?.freeStorage||0} GB free`,
         compat?.minStorage?`${compat.minStorage} GB required`:'—',
         storageStatus?.label?.includes('PASS')?'PASS':storageStatus?.label?.includes('FAIL')?'FAIL':'UNKNOWN', null, null],
    ];

    hw.forEach(([lbl, userVal, minVal, status, userScore, minScore]) => {
        const sc2 = hexToRgb(STATUS_COLORS[status]||'#888888');
        doc.setFillColor(20,25,35);
        doc.roundedRect(margin, y, W-margin*2, 16, 2, 2, 'F');
        doc.setTextColor(85,85,85); doc.setFontSize(6.5); doc.setFont('helvetica','bold');
        doc.text(lbl, margin+4, y+5);
        doc.setTextColor(230,230,230); doc.setFontSize(8.5); doc.setFont('helvetica','normal');
        doc.text(userVal.substring(0,42), margin+4, y+11);
        doc.setTextColor(100,100,100); doc.setFontSize(7);
        doc.text(`Min: ${minVal.substring(0,35)}`, W/2-10, y+11);
        if (userScore && minScore) {
            doc.setTextColor(80,80,80); doc.setFontSize(6.5);
            doc.text(`${userScore.toLocaleString()} vs ${minScore.toLocaleString()} pts`, W/2-10, y+15);
        }
        doc.setFillColor(...sc2);
        doc.roundedRect(W-margin-22, y+5, 20, 7, 1, 1, 'F');
        doc.setTextColor(0,0,0); doc.setFontSize(6); doc.setFont('helvetica','bold');
        const stxt = status==='LIKELY_PASS'?'LIKELY ✓':status==='PASS'?'PASS ✓':status==='FAIL'?'FAIL ✗':'UNKNOWN';
        doc.text(stxt, W-margin-12, y+9.5, { align:'center' });
        y += 19;
    });

    y += 4;

    // UPGRADES
    if (game?.upgrades?.length > 0 && y < H-70) {
        doc.setTextColor(0,242,255); doc.setFontSize(10); doc.setFont('helvetica','bold');
        doc.text('UPGRADE RECOMMENDATIONS', margin, y);
        doc.setDrawColor(0,242,255); doc.setLineWidth(0.3);
        doc.line(margin, y+2, W-margin, y+2);
        y += 8;
        game.upgrades.forEach(u => {
            if (y > H-30) return;
            doc.setFillColor(20,25,35);
            doc.roundedRect(margin, y, W-margin*2, 17, 2, 2, 'F');
            doc.setTextColor(136,136,136); doc.setFontSize(7); doc.setFont('helvetica','bold');
            doc.text(`${u.type} UPGRADE`, margin+4, y+5);
            doc.setTextColor(220,220,220); doc.setFontSize(9); doc.setFont('helvetica','normal');
            doc.text(`→ ${u.recommended}`, margin+4, y+12);
            doc.setTextColor(0,255,136); doc.setFontSize(9); doc.setFont('helvetica','bold');
            doc.text(u.price||'', W-margin-4, y+12, { align:'right' });
            doc.setTextColor(100,100,100); doc.setFontSize(6.5);
            doc.text(u.improvement||'', margin+4, y+16);
            y += 20;
        });
        y += 3;
    }

    // OFFICIAL SPECS
    if (y < H-50) {
        doc.setTextColor(0,242,255); doc.setFontSize(10); doc.setFont('helvetica','bold');
        doc.text('OFFICIAL MINIMUM REQUIREMENTS', margin, y);
        doc.setDrawColor(0,242,255); doc.setLineWidth(0.3);
        doc.line(margin, y+2, W-margin, y+2);
        y += 7;
        const raw = (game?.steamInfo?.min||'')
            .replace(/<br\s*\/?>/gi,'\n').replace(/<\/li>/gi,'\n')
            .replace(/<[^>]+>/g,'').replace(/\n\s*\n/g,'\n').trim();
        doc.setTextColor(190,190,190); doc.setFontSize(8); doc.setFont('helvetica','normal');
        const lines = doc.splitTextToSize(raw, W-margin*2);
        const avail = Math.floor((H-20-y)/4.5);
        doc.text(lines.slice(0, Math.min(lines.length, avail)), margin, y);
    }

    // FOOTER
    doc.setFillColor(11,14,20);
    doc.rect(0, H-15, W, 15, 'F');
    doc.setTextColor(70,70,70); doc.setFontSize(7); doc.setFont('helvetica','normal');
    doc.text('Generated by CORECHECK — Hardware Compatibility Analysis Platform', W/2, H-7, { align:'center' });

    doc.save(`CORECHECK_${(game?.name||'Report').replace(/[^a-z0-9]/gi,'_')}_Report.pdf`);
};

// =============================================
// BUILD COMPARISON REPORT
// =============================================
export const generateBuildReport = async (buildA, buildB, result, softwareName) => {
    const jsPDF = await loadJsPDF();
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    const W = 210, H = 297, margin = 18;
    let y = 0;

    // HEADER
    doc.setFillColor(11,14,20);
    doc.rect(0,0,W,45,'F');
    doc.setFillColor(0,242,255);
    doc.rect(0,43,W,2,'F');
    doc.setTextColor(0,242,255); doc.setFontSize(22); doc.setFont('helvetica','bold');
    doc.text('CORE', margin, 22);
    doc.setTextColor(255,255,255);
    doc.text('CHECK', margin+doc.getTextWidth('CORE'), 22);
    doc.setTextColor(136,136,136); doc.setFontSize(8); doc.setFont('helvetica','normal');
    doc.text('BUILD COMPARISON REPORT', margin, 30);
    doc.text(`Generated: ${new Date().toLocaleString()}`, margin, 36);
    y = 55;

    // WINNER BANNER
    const wc = result?.winner==='A'?[0,242,255]:result?.winner==='B'?[255,140,0]:[136,136,136];
    doc.setFillColor(20,25,35);
    doc.roundedRect(margin, y, W-margin*2, 22, 4, 4, 'F');
    doc.setDrawColor(...wc); doc.setLineWidth(0.8);
    doc.roundedRect(margin, y, W-margin*2, 22, 4, 4, 'S');
    doc.setTextColor(...wc); doc.setFontSize(14); doc.setFont('helvetica','bold');
    const wt = result?.winner==='A'?'BUILD A WINS':result?.winner==='B'?'BUILD B WINS':'TOO CLOSE TO CALL';
    doc.text(wt, W/2, y+10, { align:'center' });
    doc.setTextColor(170,170,170); doc.setFontSize(8); doc.setFont('helvetica','normal');
    doc.text(result?.winnerReason||'', W/2, y+17, { align:'center' });
    y += 30;

    // BUILD SPECS
    doc.setTextColor(0,242,255); doc.setFontSize(10); doc.setFont('helvetica','bold');
    doc.text('BUILD SPECIFICATIONS', margin, y);
    doc.setDrawColor(0,242,255); doc.setLineWidth(0.3);
    doc.line(margin, y+2, W-margin, y+2);
    y += 8;

    const cA = margin, cB = W/2+2, cW = W/2-margin-4;

    // Headers
    doc.setFillColor(0,40,60);
    doc.roundedRect(cA, y, cW, 8, 2,2,'F');
    doc.setTextColor(0,242,255); doc.setFontSize(9); doc.setFont('helvetica','bold');
    doc.text('BUILD A', cA+cW/2, y+5.5, { align:'center' });
    doc.setFillColor(60,30,0);
    doc.roundedRect(cB, y, cW, 8, 2,2,'F');
    doc.setTextColor(255,140,0);
    doc.text('BUILD B', cB+cW/2, y+5.5, { align:'center' });
    y += 11;

    [['CPU', buildA?.cpu||'Not selected', buildB?.cpu||'Not selected'],
     ['GPU', buildA?.gpu||'Not selected', buildB?.gpu||'Not selected'],
     ['RAM', `${buildA?.ram||0} GB`, `${buildB?.ram||0} GB`],
     ['Storage', `${buildA?.storage||0} GB`, `${buildB?.storage||0} GB`]].forEach(([lbl,vA,vB]) => {
        doc.setFillColor(20,25,35);
        doc.roundedRect(cA, y, cW, 13, 1,1,'F');
        doc.roundedRect(cB, y, cW, 13, 1,1,'F');
        doc.setTextColor(85,85,85); doc.setFontSize(6.5); doc.setFont('helvetica','bold');
        doc.text(lbl.toUpperCase(), cA+3, y+4.5);
        doc.text(lbl.toUpperCase(), cB+3, y+4.5);
        doc.setTextColor(220,220,220); doc.setFontSize(8); doc.setFont('helvetica','normal');
        doc.text(vA.substring(0,33), cA+3, y+10);
        doc.text(vB.substring(0,33), cB+3, y+10);
        y += 15;
    });

    y += 3;

    // COMPONENT VERDICTS
    doc.setTextColor(0,242,255); doc.setFontSize(10); doc.setFont('helvetica','bold');
    doc.text('COMPONENT COMPARISON', margin, y);
    doc.setDrawColor(0,242,255); doc.setLineWidth(0.3);
    doc.line(margin, y+2, W-margin, y+2);
    y += 8;

    const barMax = W - margin*2 - 55;
    [['PROCESSOR', result?.cpuScoreA, result?.cpuScoreB, 'pts'],
     ['GRAPHICS', result?.gpuScoreA, result?.gpuScoreB, 'pts'],
     ['MEMORY', result?.ramA, result?.ramB, 'GB'],
     ['STORAGE', result?.storageA, result?.storageB, 'GB']].forEach(([lbl, sA, sB, unit]) => {
        const verdict = result?.verdicts?.find(v => v.component === lbl);
        const mx = Math.max(sA||0, sB||0, 1);
        const bA = Math.round(((sA||0)/mx)*barMax);
        const bB = Math.round(((sB||0)/mx)*barMax);
        const vc = verdict?.winner==='A'?[0,242,255]:verdict?.winner==='B'?[255,140,0]:[136,136,136];

        doc.setFillColor(20,25,35);
        doc.roundedRect(margin, y, W-margin*2, 18, 2,2,'F');
        doc.setTextColor(100,100,100); doc.setFontSize(7); doc.setFont('helvetica','bold');
        doc.text(lbl, margin+3, y+5);

        doc.setTextColor(0,242,255); doc.setFontSize(6.5);
        doc.text('A', margin+3, y+10);
        doc.setFillColor(0,50,70);
        doc.roundedRect(margin+9, y+7, barMax, 3, 1,1,'F');
        if(bA>0){doc.setFillColor(0,180,220); doc.roundedRect(margin+9, y+7, bA, 3, 1,1,'F');}
        doc.setTextColor(150,150,150); doc.setFontSize(6);
        doc.text(`${(sA||0).toLocaleString()} ${unit}`, margin+9+barMax+2, y+10);

        doc.setTextColor(255,140,0); doc.setFontSize(6.5);
        doc.text('B', margin+3, y+15.5);
        doc.setFillColor(55,30,0);
        doc.roundedRect(margin+9, y+12.5, barMax, 3, 1,1,'F');
        if(bB>0){doc.setFillColor(210,110,0); doc.roundedRect(margin+9, y+12.5, bB, 3, 1,1,'F');}
        doc.setTextColor(150,150,150); doc.setFontSize(6);
        doc.text(`${(sB||0).toLocaleString()} ${unit}`, margin+9+barMax+2, y+15.5);

        if(verdict){
            doc.setTextColor(...vc); doc.setFontSize(6.5); doc.setFont('helvetica','bold');
            const vt = verdict.winner==='TIE'?`= ${verdict.margin}`:`Build ${verdict.winner} +${verdict.margin}`;
            doc.text(vt, W-margin-3, y+10, { align:'right' });
        }
        y += 21;
    });

    // GAME RESULTS
    if (result?.gameResults && y < H-65) {
        y += 3;
        doc.setTextColor(0,242,255); doc.setFontSize(10); doc.setFont('helvetica','bold');
        doc.text(`SOFTWARE: ${result.gameResults.name.toUpperCase()}`, margin, y);
        doc.setDrawColor(0,242,255); doc.setLineWidth(0.3);
        doc.line(margin, y+2, W-margin, y+2);
        y += 8;

        ['buildA','buildB'].forEach((key, i) => {
            const bd = result.gameResults[key];
            const col = i===0?cA:cB;
            const acc = i===0?[0,242,255]:[255,140,0];
            const sc3 = bd.overall==='PASS'?[0,255,136]:bd.overall==='FAIL'?[255,75,75]:[245,197,24];
            doc.setFillColor(20,25,35);
            doc.roundedRect(col, y, cW, 28, 2,2,'F');
            doc.setTextColor(...acc); doc.setFontSize(8); doc.setFont('helvetica','bold');
            doc.text(i===0?'BUILD A':'BUILD B', col+cW/2, y+6, { align:'center' });
            doc.setTextColor(...sc3); doc.setFontSize(18);
            doc.text(String(bd.score), col+cW/2, y+17, { align:'center' });
            doc.setFontSize(8);
            doc.text(bd.overall, col+cW/2, y+24, { align:'center' });
        });
        y += 32;

        doc.setTextColor(100,100,100); doc.setFontSize(7); doc.setFont('helvetica','normal');
        ['cpu','gpu','ram'].forEach(comp => {
            const sA = result.gameResults.buildA[comp];
            const sB = result.gameResults.buildB[comp];
            doc.text(`${comp.toUpperCase()}:`, margin, y);
            doc.setTextColor(...hexToRgb(STATUS_COLORS[sA]||'#888'));
            doc.text(`A: ${sA}`, margin+15, y);
            doc.setTextColor(...hexToRgb(STATUS_COLORS[sB]||'#888'));
            doc.text(`B: ${sB}`, margin+50, y);
            doc.setTextColor(100,100,100);
            y += 5;
        });
    }

    // FOOTER
    doc.setFillColor(11,14,20);
    doc.rect(0, H-15, W, 15, 'F');
    doc.setTextColor(70,70,70); doc.setFontSize(7); doc.setFont('helvetica','normal');
    doc.text('Generated by CORECHECK — Hardware Compatibility Analysis Platform', W/2, H-7, { align:'center' });

    const fn = softwareName
        ? `CORECHECK_Build_vs_${softwareName.replace(/[^a-z0-9]/gi,'_')}.pdf`
        : 'CORECHECK_Build_Comparison.pdf';
    doc.save(fn);
};
