/* ==========================================================================
   전세대출플랜 — 화면 동작 (app.js)
   판정 계산은 engine.js(LoanPlan)가 전담. 여기서는 입력·표시·저장만 다룬다.
   ========================================================================== */
(function () {
  'use strict';

  var E = window.LoanPlan;
  if (!E) return;

  var $ = function (id) { return document.getElementById(id); };
  var lastResult = null;

  function val(id) { var el = $(id); return el ? el.value : ''; }
  function checked(id) { var el = $(id); return !!(el && el.checked); }
  function setVal(id, v) { var el = $(id); if (el) el.value = v == null ? '' : v; }
  function setText(id, v) { var el = $(id); if (el) el.textContent = v == null ? '' : v; }
  function setHTML(id, v) { var el = $(id); if (el) el.innerHTML = v; }
  function show(id, on) { var el = $(id); if (el) el.classList[on ? 'remove' : 'add']('hidden'); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }
  function digits(s) { return String(s == null ? '' : s).replace(/[^\d]/g, ''); }
  function num(id) { var d = digits(val(id)); return d ? Number(d) : 0; }
  function pct(v) { return E.pct(v); }

  /* ── 입력 ─────────────────────────────────────────────── */
  function readInputs() {
    var income = num('income');
    var self = num('selfIncome');
    if (self > income) self = income;
    return {
      newborn: checked('newborn'),
      newlywed: checked('newlywed'),
      single: checked('single'),
      noHome: checked('noHome'),
      householder: checked('householder'),
      recentBirths: Number(val('recentBirths') || 0),
      plannedBirths: Number(val('plannedBirths') || 0),
      income: income,
      selfIncome: self,
      assets: num('assets'),
      kids: Number(val('kids') || 0),
      region: val('region') || 'metro',
      deposit: num('deposit'),
      area: num('area') || E.RULES.areaDefault,
      age: num('age'),
      eContract: checked('eContract'),
      smallLoan: checked('smallLoan'),
      smeYouth: checked('smeYouth')
    };
  }

  function fillExample() {
    $('newborn').checked = true;
    $('newlywed').checked = true;
    $('single').checked = false;
    $('noHome').checked = true;
    $('householder').checked = true;
    setVal('recentBirths', '1');
    setVal('plannedBirths', '0');
    setVal('income', '6000');
    setVal('selfIncome', '6000');
    setVal('assets', '20000');
    setVal('kids', '1');
    setVal('region', 'metro');
    setVal('deposit', '30000');
    setVal('area', '60');
    setVal('age', '34');
    $('eContract').checked = true;
    $('smallLoan').checked = false;
    $('smeYouth').checked = false;
  }

  function clearAll() {
    ['newborn', 'newlywed', 'single', 'eContract', 'smallLoan', 'smeYouth'].forEach(function (id) {
      var el = $(id); if (el) el.checked = false;
    });
    $('noHome').checked = true;
    $('householder').checked = true;
    ['recentBirths', 'plannedBirths', 'kids', 'region'].forEach(function (id) { setVal(id, id === 'region' ? 'metro' : '0'); });
    ['income', 'selfIncome', 'assets', 'deposit', 'area', 'age'].forEach(function (id) { setVal(id, ''); });
  }

  /* ── URL 파라미터 ─────────────────────────────────────── */
  var PARAMS = {
    inc: 'income', self: 'selfIncome', ast: 'assets', dep: 'deposit',
    area: 'area', age: 'age', kids: 'kids'
  };
  function readParams() {
    var q = new URLSearchParams(location.search);
    var got = false;
    Object.keys(PARAMS).forEach(function (k) {
      if (q.get(k) !== null && q.get(k) !== '') { setVal(PARAMS[k], q.get(k)); got = true; }
    });
    if (q.get('reg')) { setVal('region', q.get('reg')); got = true; }
    if (q.get('nb')) $('newborn').checked = true;
    if (q.get('nw')) $('newlywed').checked = true;
    if (q.get('sg')) $('single').checked = true;
    if (q.get('sme')) $('smeYouth').checked = true;
    if (q.get('ec')) $('eContract').checked = true;
    if (q.get('sl')) $('smallLoan').checked = true;
    if (q.get('rb')) setVal('recentBirths', q.get('rb'));
    if (q.get('pb')) setVal('plannedBirths', q.get('pb'));
    if (q.get('nh') === '0') $('noHome').checked = false;
    if (q.get('hh') === '0') $('householder').checked = false;
    return got;
  }

  /* ── 렌더 ─────────────────────────────────────────────── */
  function render() {
    var input = readInputs();
    var res = E.evaluate(input);
    lastResult = res;

    var err = $('input-error');
    if (num('selfIncome') > num('income')) setVal('selfIncome', String(num('income')));
    setText('dual-badge', E.isDualIncome(input) ? '맞벌이 기준' : '외벌이 기준');

    if (!res.ok) {
      show('input-error', true);
      if (err) err.innerHTML = '<b>입력을 확인해 주세요.</b><br>' + res.errors.map(esc).join('<br>');
      setText('result-asof', '-');
      setText('kpi-limit', '-'); setText('kpi-rate', '-');
      setText('kpi-monthly', '-'); setText('kpi-count', '-');
      setText('best-tag', '입력 대기');
      setText('best-title', '조건을 넣으면 추천 상품이 나옵니다');
      setText('best-text', '부부합산 소득과 임차보증금을 입력하세요.');
      setText('best-foot', '');
      setHTML('prod-grid', '');
      setHTML('compare-body', '');
      setHTML('reason-list', '');
      setHTML('warn-list', '');
      return;
    }
    show('input-error', false);

    setText('result-asof', '기준 2026.10.19 고시');
    renderBest(res);
    renderKpis(res);
    renderWarnings(res);
    renderCards(res);
    renderTable(res);
    renderReasons(res);
  }

  function renderBest(res) {
    var box = $('best-box');
    if (box) box.className = 'rec';
    if (!res.best) {
      if (box) box.className = 'rec alert';
      setText('best-tag', '자격 충족 상품 없음');
      setText('best-title', '이 조건으로는 기금 버팀목 4종 모두 자격 밖입니다');
      setText('best-text', '아래 4번의 탈락 사유에서 어느 기준이 얼마나 넘었는지 확인하세요. 소득이 기준을 넘으면 시중은행 전세대출이나 보증기관 상품을 검토해야 합니다.');
      setText('best-foot', '');
      return;
    }
    var b = res.best;
    setText('best-tag', '가장 유리한 상품');
    setHTML('best-title', esc(b.name) + ' — 최대 <b>' + esc(E.fmtMoney(b.limit)) + '</b>');
    setText('best-text', '연 ' + pct(b.rate) + '% · 월 이자 약 ' + E.fmtWon(b.monthlyInterest) +
      ' (기본 ' + pct(b.baseRate) + '% − 우대 ' + pct(b.discount) + '%p)');
    var foot = [b.limitBasis + ' 적용'];
    if (res.cheapest && res.cheapest.id !== b.id) {
      foot.push('최저금리는 ' + res.cheapest.name + ' 연 ' + pct(res.cheapest.rate) + '%(한도 ' + E.fmtMoney(res.cheapest.limit) + ')');
    }
    foot.push(b.term);
    setText('best-foot', foot.join(' · '));
  }

  function renderKpis(res) {
    var b = res.best;
    if (b) {
      setText('kpi-limit', E.fmtMoney(b.limit));
      setText('kpi-limit-foot', b.limitBasis);
      setText('kpi-rate', '연 ' + pct(b.rate) + '%');
      setText('kpi-rate-foot', '기본 ' + pct(b.baseRate) + '% − 우대 ' + pct(b.discount) + '%p');
      setText('kpi-monthly', E.fmtWon(b.monthlyInterest));
      setText('kpi-monthly-foot', '연 ' + E.fmtWon(b.annualInterest));
    } else {
      setText('kpi-limit', '—'); setText('kpi-limit-foot', '자격 충족 상품 없음');
      setText('kpi-rate', '—'); setText('kpi-rate-foot', '');
      setText('kpi-monthly', '—');
    }
    setText('kpi-count', res.eligible.length + '개');
    setText('kpi-count-foot', '4종 중');
  }

  function renderWarnings(res) {
    var host = $('warn-list');
    if (!host) return;
    var input = res.input;
    var out = [];

    if (!res.best) {
      out.push({
        level: 'high', title: '자격 충족 상품이 없습니다',
        text: '소득·순자산·보증금·면적 중 어느 기준에서 걸렸는지 4번 항목에서 확인하세요. 기준을 조금 넘었다면 12월 말 접수 전에 자산 정리·소득 산정 방식을 창구에서 확인해 볼 수 있습니다.'
      });
    }
    if (num('assets') >= 33000 && num('assets') <= E.RULES.netAsset) {
      out.push({
        level: 'low', title: '순자산이 기준선에 가깝습니다',
        text: '2026년도 기준 3억 4,500만원에 근접합니다. 2027년도 기준은 아직 공지되지 않았으니, 접수 시점을 정하기 전에 기금e든든 공지를 확인하세요.'
      });
    }
    if (input.eContract) {
      out.push({
        level: 'low', title: '전자계약 우대는 2026.12.31 접수분까지',
        text: '0.1%p 우대는 2026년 12월 31일까지 신규 접수분에만 적용되고 연장 공지는 아직 없습니다. 계약을 전자계약으로 하려면 접수 날짜를 먼저 확인하세요.'
      });
    }
    if (res.best) {
      var gap = input.deposit - res.best.limit;
      if (gap > 0) {
        out.push({
          level: 'low', title: '자기자금 ' + E.fmtMoney(gap) + ' 필요',
          text: '보증금 ' + E.fmtMoney(input.deposit) + ' 중 최대 ' + E.fmtMoney(res.best.limit) +
            '까지 대출되므로 나머지 ' + E.fmtMoney(gap) + '은 자기자금입니다. 보증금 80%만 보고 자기자금을 적게 잡기 쉽습니다.'
        });
      }
      if (input.age >= 33 && input.age <= 35 && res.results[2].eligible) {
        out.push({
          level: 'low', title: '청년전용은 만 34세까지',
          text: '청년전용 버팀목은 대출접수일 기준 만 34세 이하입니다. 접수일이 생일을 넘기면 자격이 바뀌니 일정을 앞당기는 편이 안전합니다.'
        });
      }
      if (input.newlywed && input.income > E.RULES.newlywedIncome) {
        out.push({
          level: 'low', title: '신혼 1인 소득 기준이 적용되었습니다',
          text: '합산 소득이 7,500만원을 넘어 신청인 1인 5,000만원 이하 기준으로 판정했고, 금리에 0.3%p가 더해졌습니다. 임차인과 대출 신청인을 소득이 낮은 배우자로 해야 합니다.'
        });
      }
      if (input.kids >= 1 && res.best.id === 'newborn' && res.best.discountTrimmed) {
        out.push({
          level: 'low', title: '우대금리 합계 상한 적용',
          text: '우대 항목 합계가 상한(0.5%p)을 넘어 ' + pct(res.best.discount) + '%p만 반영했습니다. 항목별 우대 기간(자녀 1명당 4년 등)은 대출 실행 후 달라질 수 있습니다.'
        });
      }
    }
    out.push({
      level: 'low', title: '실제 한도는 보증 심사에서 줄 수 있습니다',
      text: '재직 1년 미만이면 한도가 2,000만원 이하로 제한될 수 있고, HF·HUG 보증 한도, 기존 전세대출 잔액, 임대인이 법인인지 여부에 따라 실제 승인액이 달라집니다.'
    });

    host.innerHTML = out.map(function (w) {
      return '<div class="warn ' + esc(w.level) + '"><b>' + esc(w.title) + '</b><p>' + esc(w.text) + '</p></div>';
    }).join('');
  }

  function renderCards(res) {
    var host = $('prod-grid');
    if (!host) return;
    host.innerHTML = res.results.map(function (r, i) {
      var badge = r.eligible
        ? '<span class="pbadge ok">자격 가능</span>'
        : '<span class="pbadge no">자격 탈락</span>';
      var disc = r.discounts.length
        ? r.discounts.map(function (d) { return esc(d.label) + ' ' + pct(d.pct) + '%p'; }).join(' · ') +
          (r.discountTrimmed ? ' (상한 ' + pct(r.discount) + '%p)' : '')
        : '해당 없음';
      var fails = r.eligible ? '' :
        '<ul class="pfail">' + r.fails.map(function (f) {
          return '<li><b>' + esc(f.label) + '</b>' + (f.detail ? ' — ' + esc(f.detail) : '') + '</li>';
        }).join('') + '</ul>';
      return '<div class="prod-card ' + (r.eligible ? 'on' : 'off') + (res.best && r.id === res.best.id ? ' best' : '') + '">' +
        '<div class="pc-head"><span class="pc-no">' + (i + 1) + '</span><b>' + esc(r.name) + '</b>' + badge + '</div>' +
        '<p class="pc-tag">' + esc(r.tag) + '</p>' +
        '<dl class="pc-rows">' +
          '<div><dt>최대 한도</dt><dd>' + E.fmtMoney(r.limit) + '<small>' + esc(r.limitBasis) + '</small></dd></div>' +
          '<div><dt>적용금리</dt><dd>연 ' + pct(r.rate) + '%<small>기본 ' + pct(r.baseRate) + '%' +
            (r.addRate ? ' (가산 +' + pct(r.addRate) + '%p)' : '') + '</small></dd></div>' +
          '<div><dt>월 예상 이자</dt><dd>' + E.fmtWon(r.monthlyInterest) + '<small>보증금의 ' + Math.round(r.ratio * 100) + '% 기준</small></dd></div>' +
          '<div><dt>우대금리</dt><dd class="pc-disc">' + disc + '</dd></div>' +
        '</dl>' + fails +
        '<p class="pc-foot">' + esc(r.term) + '</p>' +
      '</div>';
    }).join('');
  }

  function renderTable(res) {
    var host = $('compare-body');
    if (!host) return;
    host.innerHTML = res.results.map(function (r) {
      return '<tr class="' + (r.eligible ? 'row-ok' : 'row-no') + '">' +
        '<td>' + esc(r.name) + (res.best && r.id === res.best.id ? ' <span class="badge soon">추천</span>' : '') + '</td>' +
        '<td>' + (r.eligible ? '가능' : '탈락') + '</td>' +
        '<td class="num">' + E.fmtMoney(r.limit) + '</td>' +
        '<td class="num">' + pct(r.baseRate) + '%</td>' +
        '<td class="num">' + (r.discount > 0 ? '−' + pct(r.discount) + '%p' : '—') + '</td>' +
        '<td class="num"><b>' + pct(r.rate) + '%</b></td>' +
        '<td class="num">' + E.fmtWon(r.monthlyInterest) + '</td>' +
      '</tr>';
    }).join('');
  }

  function renderReasons(res) {
    var host = $('reason-list');
    if (!host) return;
    host.innerHTML = res.results.map(function (r) {
      var items = r.checks.map(function (c) {
        return '<li class="' + (c.ok ? 'ok' : 'no') + '"><span class="rk">' + (c.ok ? '통과' : '탈락') + '</span>' +
          '<b>' + esc(c.label) + '</b>' + (c.detail ? ' <span class="rd">' + esc(c.detail) + '</span>' : '') + '</li>';
      }).join('');
      return '<details class="reason-card" ' + (r.eligible ? '' : 'open') + '>' +
        '<summary><b>' + esc(r.name) + '</b> <span class="pbadge ' + (r.eligible ? 'ok' : 'no') + '">' +
        (r.eligible ? '자격 가능' : '자격 탈락') + '</span></summary>' +
        '<ul class="reason-items">' + items + '</ul></details>';
    }).join('');
  }

  /* ── 결과 카드 (Canvas 1080×1350) ─────────────────────── */
  function drawCard(res) {
    var W = 1080, H = 1350;
    var cv = document.createElement('canvas');
    cv.width = W; cv.height = H;
    var g = cv.getContext('2d');
    var KR = '"Malgun Gothic","Apple SD Gothic Neo","Noto Sans KR",sans-serif';

    g.fillStyle = '#f4f6f9';
    g.fillRect(0, 0, W, H);

    // 상단
    g.fillStyle = '#2c4a6e';
    g.fillRect(0, 0, W, 210);
    g.fillStyle = '#ffffff';
    g.font = '600 34px ' + KR;
    g.fillText('전세대출플랜  LoanPlan', 72, 96);
    g.font = '500 26px ' + KR;
    g.fillStyle = '#c9d9ee';
    g.fillText('버팀목 전세자금대출 4종 자격·금리·한도 판정', 72, 146);

    var b = res.best;
    var y = 260;

    g.fillStyle = '#64717f';
    g.font = '500 28px ' + KR;
    g.fillText(b ? '가장 유리한 상품' : '판정 결과', 72, y);
    y += 60;

    g.fillStyle = '#141b24';
    g.font = '700 62px ' + KR;
    g.fillText(b ? b.name : '자격 충족 상품 없음', 72, y);
    y += 46;

    // 조건 요약
    var inp = res.input;
    var cond = [
      '소득 ' + (inp.income ? E.fmtMoney(inp.income) : '미입력') + (E.isDualIncome(inp) ? '(맞벌이)' : ''),
      '순자산 ' + (inp.assets ? E.fmtMoney(inp.assets) : '미입력'),
      '보증금 ' + E.fmtMoney(inp.deposit),
      (inp.region === 'metro' ? '수도권' : inp.region === 'rural' ? '읍·면' : '비수도권')
    ].join('  ·  ');
    g.fillStyle = '#35414f';
    g.font = '500 26px ' + KR;
    g.fillText(cond, 72, y);
    y += 50;

    // 카드 박스
    function box(yy, h) {
      g.fillStyle = '#ffffff';
      g.strokeStyle = '#dde4ec';
      g.lineWidth = 2;
      g.beginPath();
      if (g.roundRect) g.roundRect(72, yy, W - 144, h, 24);
      else g.rect(72, yy, W - 144, h);
      g.fill(); g.stroke();
    }

    if (b) {
      box(y, 286);
      g.fillStyle = '#b45309';
      g.font = '600 26px ' + KR;
      g.fillText('최대 대출한도', 112, y + 58);
      g.fillStyle = '#141b24';
      g.font = '700 74px ' + KR;
      g.fillText(E.fmtMoney(b.limit), 112, y + 142);
      g.fillStyle = '#64717f';
      g.font = '500 24px ' + KR;
      g.fillText(b.limitBasis + ' 적용', 112, y + 184);

      g.fillStyle = '#2c4a6e';
      g.font = '700 44px ' + KR;
      g.fillText('연 ' + pct(b.rate) + '%', 112, y + 248);
      g.fillStyle = '#35414f';
      g.font = '500 24px ' + KR;
      g.fillText('기본 ' + pct(b.baseRate) + '% − 우대 ' + pct(b.discount) + '%p · 월 이자 약 ' +
        E.fmtWon(b.monthlyInterest), 320, y + 244);
      y += 316;

      // 4종 비교
      g.fillStyle = '#141b24';
      g.font = '600 28px ' + KR;
      g.fillText('4종 비교', 72, y + 4);
      y += 30;
      res.results.forEach(function (r) {
        box(y, 100);
        g.fillStyle = r.eligible ? '#141b24' : '#93a2b3';
        g.font = '600 30px ' + KR;
        g.fillText(r.name, 112, y + 42);
        g.fillStyle = r.eligible ? '#1d3350' : '#b3261e';
        g.font = '600 24px ' + KR;
        g.fillText(r.eligible ? '가능' : '탈락', 112, y + 78);
        g.fillStyle = '#35414f';
        g.font = '500 26px ' + KR;
        g.textAlign = 'right';
        g.fillText(E.fmtMoney(r.limit) + ' · 연 ' + pct(r.rate) + '%', W - 112, y + 60);
        g.textAlign = 'left';
        y += 110;
      });
    } else {
      box(y, 220);
      g.fillStyle = '#141b24';
      g.font = '600 34px ' + KR;
      g.fillText('이 조건으로는 기금 전세대출 4종 모두 자격 밖입니다', 112, y + 96);
      g.fillStyle = '#64717f';
      g.font = '500 26px ' + KR;
      g.fillText('소득·순자산·보증금·면적 기준을 다시 확인해 보세요.', 112, y + 146);
      y += 260;
      res.results.forEach(function (r) {
        box(y, 96);
        g.fillStyle = '#141b24';
        g.font = '600 28px ' + KR;
        g.fillText(r.name, 112, y + 58);
        g.fillStyle = '#b3261e';
        g.font = '500 24px ' + KR;
        g.textAlign = 'right';
        g.fillText(r.fails.length ? r.fails[0].label : '탈락', W - 112, y + 58);
        g.textAlign = 'left';
        y += 108;
      });
    }

    // 하단
    g.fillStyle = '#64717f';
    g.font = '500 22px ' + KR;
    g.fillText('기준: 2026.10.19 국토교통부 고시 금리 · 순자산 3억 4,500만원(2026년도) · 2026-12-15 확인', 72, H - 96);
    g.fillStyle = '#2c4a6e';
    g.font = '600 26px ' + KR;
    g.fillText('jkjh4214-art.github.io/jeonse-loan', 72, H - 52);

    return cv;
  }

  function cardFileName() {
    var d = new Date();
    function p(x) { return x < 10 ? '0' + x : '' + x; }
    return 'jeonse-loan-' + d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + '-' + p(d.getHours()) + p(d.getMinutes()) + '.png';
  }

  function saveCard() {
    if (!lastResult || !lastResult.ok) { setText('share-msg', '조건을 먼저 입력해 주세요.'); return; }
    try {
      var cv = drawCard(lastResult);
      var url = cv.toDataURL('image/png');
      var a = document.createElement('a');
      a.href = url; a.download = cardFileName();
      document.body.appendChild(a); a.click();
      setTimeout(function () { document.body.removeChild(a); }, 1200);
      setText('share-msg', '결과 카드(1080×1350)를 내려받았습니다. 카카오톡·메시지에 그대로 붙여 넣으세요.');
    } catch (e) {
      setText('share-msg', '이 브라우저에서는 이미지 저장이 막혔습니다. 화면을 캡처해 주세요.');
    }
  }

  /* ── 복사 ─────────────────────────────────────────────── */
  function copyText(text, okMsg) {
    var done = function () { setText('share-msg', okMsg); };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, function () { fallbackCopy(text, done); });
    } else {
      fallbackCopy(text, done);
    }
  }
  function fallbackCopy(text, done) {
    var ta = document.createElement('textarea');
    ta.value = text; ta.setAttribute('readonly', '');
    ta.style.position = 'fixed'; ta.style.top = '-1000px';
    document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); done(); }
    catch (e) { setText('share-msg', '복사가 막혔습니다. 화면 내용을 직접 선택해 복사해 주세요.'); }
    document.body.removeChild(ta);
  }
  function copySummary() {
    if (!lastResult || !lastResult.ok) { setText('share-msg', '조건을 먼저 입력해 주세요.'); return; }
    copyText(E.summaryText(lastResult), '요약을 복사했습니다. 메모·메시지에 붙여 넣으세요.');
  }
  function copyLink() {
    if (!lastResult || !lastResult.ok) { setText('share-msg', '조건을 먼저 입력해 주세요.'); return; }
    var q = E.conditionQuery(lastResult.input);
    copyText(location.origin + location.pathname + (q ? '?' + q : ''),
      '조건 링크를 복사했습니다. 금액과 숫자만 담깁니다.');
  }

  /* ── 이벤트 ───────────────────────────────────────────── */
  var INPUTS = ['newborn', 'newlywed', 'single', 'noHome', 'householder',
    'recentBirths', 'plannedBirths', 'income', 'selfIncome', 'assets', 'kids',
    'region', 'deposit', 'area', 'age', 'eContract', 'smallLoan', 'smeYouth'];

  function bind() {
    INPUTS.forEach(function (id) {
      var el = $(id);
      if (!el) return;
      el.addEventListener('input', render);
      el.addEventListener('change', render);
    });
    if ($('btn-example')) $('btn-example').addEventListener('click', function () { fillExample(); render(); });
    if ($('btn-clear')) $('btn-clear').addEventListener('click', function () { clearAll(); render(); });
    if ($('btn-card')) $('btn-card').addEventListener('click', saveCard);
    if ($('btn-copy')) $('btn-copy').addEventListener('click', copySummary);
    if ($('btn-link')) $('btn-link').addEventListener('click', copyLink);
  }

  function start() {
    var fromUrl = readParams();
    if (!fromUrl && !val('deposit') && !val('income')) fillExample();
    bind();
    render();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start);
  } else {
    start();
  }
})();
