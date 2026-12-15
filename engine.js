/* ==========================================================================
   대출플랜 LoanPlan — 전세대출 자격·금리·한도 판정 엔진 (engine.js)
   대상: 주택도시기금(국토교통부) 버팀목 전세자금대출 4종
         ① 신생아 특례 버팀목  ② 신혼부부전용 버팀목
         ③ 청년전용 버팀목     ④ 일반 버팀목
   근거 (2026-12-15 확인 · 금리는 2026-10-19 고시분, 유효 2026.10.19~2027.09.30):
     · 국토교통부 주택도시기금 상품안내(버팀목·신혼부부전용·청년전용·신생아 특례)
       — 수탁은행 상품안내(KB국민은행 2026.10.19 고시 표기, 하나은행)로 원문 값 대조
     · 금융위원회 「긴급 가계부채 점검회의」 보도자료(2025-06-27) —
       버팀목 한도 축소(2025.6.28 시행): 청년 2억→1.5억, 신혼 수도권 3억→2.5억·지방 2억→1.6억,
       신생아 3억→2.4억, 일반(수도권 1.2억·지방 8천만) 현행 유지
     · 국토교통부 「주거안정플랜」 후속조치(2026-09-21) 및 기금 공지(2026-10-16) —
       신혼부부 소득요건 합리화: 합산 7,500만원 초과라도 신청인 1인 5,000만원 이하이면 신청 가능
       (2026.10.19 신규 신청분부터, 보증금 구간 최고금리 +0.3%p)
     · 순자산 기준 3억 4,500만원 — 2026년도 기준(2026.1.1 신규 접수분부터, 이전 3억 3,700만원)
     · 전자계약 우대 0.1%p는 2026.12.31 신규 접수분까지 한시 적용
   의존성 없음. 브라우저(window.LoanPlan)와 Node(module.exports) 모두 동작.
   ========================================================================== */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.LoanPlan = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /* ── 기준값 (단위: 만원 / %p / ㎡) ─────────────────────────────────── */
  var RULES = {
    version: '2026.12',
    asOf: '2026-12-15',
    rateNotice: '2026-10-19 고시 (유효 2026.10.19~2027.09.30)',
    netAsset: 34500,          // 2026년도 부부합산 순자산 기준 3.45억
    areaDefault: 85,          // 임차 전용면적 85㎡ 이하
    areaRural: 100,           // 수도권 외 도시지역이 아닌 읍·면 100㎡ 이하
    youthAreaSingle: 60,      // 만 25세 미만 단독세대주
    regionAdj: -0.2,          // 지방(서울·인천·경기 외) 소재 0.2%p 인하
    discountCap: 0.5,         // 우대금리 합계 상한
    discountCapMulti: 0.7,    // 다자녀(미성년 3자녀 이상) 가구 상한
    minRate: { newborn: 1.0, newlywed: 1.0, youth: 1.0, general: 1.3 },
    newbornIncome: 13000,     // 부부합산 1.3억
    newbornIncomeDual: 20000, // 맞벌이 합산 2억 (각자 1.3억 이하)
    newlywedIncome: 7500,     // 부부합산 7,500만
    generalIncome: 5000,      // 부부합산 5,000만
    twoKidIncome: 6000,       // 2자녀 이상 가구 6,000만
    singleIncome: 5000,       // 신혼 1인 기준 5,000만
    marriageYear: 7,          // 혼인 7년 이내
    youthAgeMin: 19,
    youthAgeMax: 34,          // 중소기업 취업(창업)청년은 최대 만 39세
    youthAgeMaxSme: 39,
    settingLoanRatio: 0.3,    // 심사 산정액의 30% 이하 신청 우대
    eContractUntil: '2026-12-31'
  };

  /* ── 상품 정의 ────────────────────────────────────────────────────── */
  var PRODUCTS = [
    {
      id: 'newborn',
      name: '신생아 특례 버팀목',
      short: '신생아 특례',
      tag: '출산·입양 2년 내',
      accent: 'newborn',
      cap: { metro: 24000, nonmetro: 24000, rural: 24000 },
      ratio: 0.8,
      deposit: { metro: 50000, nonmetro: 40000, rural: 40000 },
      // 임차보증금 5천/1억/1.5억 이하/초과 4구간, 소득 9구간
      table: [
        { max: 2000, rates: [1.3, 1.4, 1.5, 1.6] },
        { max: 4000, rates: [1.6, 1.7, 1.8, 1.9] },
        { max: 6000, rates: [1.9, 2.0, 2.1, 2.2] },
        { max: 7500, rates: [2.2, 2.3, 2.4, 2.5] },
        { max: 10000, rates: [2.55, 2.65, 2.75, 2.85] },
        { max: 13000, rates: [2.9, 3.0, 3.1, 3.2] },
        { max: 15000, rates: [3.25, 3.35, 3.45, 3.55] },
        { max: 17000, rates: [3.6, 3.7, 3.8, 3.9] },
        { max: 20000, rates: [4.0, 4.1, 4.2, 4.3] }
      ],
      bands: [5000, 10000, 15000],
      term: '2년 · 최장 12년(추가 출산 1명당 특례 4년 연장)'
    },
    {
      id: 'newlywed',
      name: '신혼부부전용 버팀목',
      short: '신혼부부전용',
      tag: '혼인 7년 이내',
      accent: 'newlywed',
      cap: { metro: 25000, nonmetro: 16000, rural: 16000 },
      ratio: 0.8,
      deposit: { metro: 40000, nonmetro: 30000, rural: 30000 },
      table: [
        { max: 2000, rates: [1.9, 2.0, 2.1, 2.2] },
        { max: 4000, rates: [2.2, 2.3, 2.4, 2.5] },
        { max: 6000, rates: [2.6, 2.7, 2.8, 2.9] },
        { max: 7500, rates: [3.0, 3.1, 3.2, 3.3] }
      ],
      bands: [5000, 10000, 15000],
      term: '2년 · 최장 10년(자녀 1명당 2년 연장)'
    },
    {
      id: 'youth',
      name: '청년전용 버팀목',
      short: '청년전용',
      tag: '만 19~34세 세대주',
      accent: 'youth',
      cap: { metro: 15000, nonmetro: 15000, rural: 15000 },
      capSingle25: 12000,     // 만 25세 미만 단독세대주
      ratio: 0.8,
      deposit: { metro: 30000, nonmetro: 30000, rural: 30000 },
      table: [
        { max: 2000, rates: [2.2] },
        { max: 4000, rates: [2.5] },
        { max: 6000, rates: [2.9] },
        { max: 7500, rates: [3.3] }
      ],
      bands: [],
      term: '2년 · 최장 10년'
    },
    {
      id: 'general',
      name: '일반 버팀목',
      short: '일반',
      tag: '위 셋에 해당하지 않을 때',
      accent: 'general',
      cap: { metro: 12000, nonmetro: 8000, rural: 8000 },
      capFam: { metro: 25000, nonmetro: 16000, rural: 16000 }, // 신혼·2자녀 이상
      ratio: 0.7,
      ratioFam: 0.8,
      deposit: { metro: 30000, nonmetro: 20000, rural: 20000 },
      depositFam: { metro: 40000, nonmetro: 30000, rural: 30000 },
      table: [
        { max: 2000, rates: [2.5, 2.6, 2.7] },
        { max: 4000, rates: [2.7, 2.8, 2.9] },
        { max: 6000, rates: [3.0, 3.1, 3.2] },
        { max: 7500, rates: [3.3, 3.4, 3.5] }
      ],
      bands: [5000, 10000],
      term: '2년 · 최장 10년(자녀 1명당 2년 연장)'
    }
  ];

  /* ── 계산 유틸 ────────────────────────────────────────────────────── */
  function round2(x) { return Math.round(x * 100) / 100; }
  function n(v) { var x = Number(v); return isFinite(x) ? x : 0; }
  function won(mankwon) { return Math.round(n(mankwon) * 10000); }

  function comma(num) {
    var s = String(Math.round(n(num)));
    return s.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }

  // 원 단위 금액 → "1억 2,400만원" / "8,000만원" / "440,000원"
  function fmtMoney(mankwon) {
    var v = Math.round(n(mankwon));
    if (v === 0) return '0원';
    var neg = v < 0 ? '-' : '';
    v = Math.abs(v);
    if (v >= 10000) {
      var eok = Math.floor(v / 10000);
      var rest = v % 10000;
      return neg + eok + '억' + (rest ? ' ' + comma(rest) + '만' : '') + '원';
    }
    return neg + comma(v) + '만원';
  }

  function fmtWon(wonValue) {
    var v = Math.round(n(wonValue));
    return comma(v) + '원';
  }

  // 소득 구간 조회: 표의 max(포함) 중 첫 번째로 값 이상인 행
  function pickRow(table, income) {
    for (var i = 0; i < table.length; i++) {
      if (income <= table[i].max) return table[i];
    }
    return table[table.length - 1];
  }

  // 임차보증금 구간 index (bands = [5000, 10000, 15000])
  function pickBand(bands, deposit) {
    if (!bands || !bands.length) return 0;
    for (var i = 0; i < bands.length; i++) {
      if (deposit <= bands[i]) return i;
    }
    return bands.length;
  }

  function lookupRate(product, income, deposit) {
    var row = pickRow(product.table, income);
    if (row.rates.length === 1) return row.rates[0];
    return row.rates[pickBand(product.bands, deposit)];
  }

  // 같은 보증금 구간의 최고금리 (신혼부부 1인 소득 기준 가산금리의 기준선)
  function columnMaxRate(product, deposit) {
    var idx = product.bands.length ? pickBand(product.bands, deposit) : 0;
    var max = 0;
    for (var i = 0; i < product.table.length; i++) {
      var r = product.table[i].rates;
      var v = r.length === 1 ? r[0] : r[idx];
      if (v > max) max = v;
    }
    return max;
  }

  function isDualIncome(input) {
    var total = n(input.income);
    var self = n(input.selfIncome);
    var spouse = total - self;
    return self > 0 && spouse > 0;
  }

  /* ── 우대금리 ─────────────────────────────────────────────────────── */
  // 미성년 자녀 우대 (신혼·청년·일반): 1명 0.3 / 2명 0.5 / 3명 이상 0.7 (택 1)
  function kidDiscount(kids) {
    if (kids >= 3) return { pct: 0.7, label: '다자녀(미성년 3자녀 이상)', multi: true };
    if (kids === 2) return { pct: 0.5, label: '2자녀 가구' };
    if (kids === 1) return { pct: 0.3, label: '1자녀 가구' };
    return null;
  }

  // 신생아 특례 기존 자녀: 1명당 0.1%p (3자녀부터 1명당 0.2%p)
  function newbornKidDiscount(existingKids) {
    var k = Math.max(0, Math.floor(n(existingKids)));
    if (k === 0) return null;
    var pct = k <= 2 ? 0.1 * k : 0.2 + 0.2 * (k - 2);
    return { pct: round2(pct), label: '기존 자녀 ' + k + '명' };
  }

  function buildDiscounts(productId, input, ctx) {
    var list = [];
    var kids = Math.max(0, Math.floor(n(input.kids)));
    var eContract = !!input.eContract;
    var smallLoan = !!input.smallLoan;

    if (productId === 'newborn') {
      var recentAdd = ctx.recentBirths > 1 ? ctx.recentBirths - 1 : 0; // 신생아 1명이면 제외
      if (recentAdd > 0) list.push({ pct: round2(0.2 * recentAdd), label: '2년 내 추가 출산 ' + recentAdd + '명' });
      if (ctx.plannedBirths > 0) list.push({ pct: round2(0.2 * ctx.plannedBirths), label: '추가 출산 계획 ' + ctx.plannedBirths + '명(출산 후 적용)' });
      var kd = newbornKidDiscount(ctx.existingKids);
      if (kd) list.push(kd);
    } else {
      var k = kidDiscount(kids);
      if (k) list.push({ pct: k.pct, label: k.label, multi: k.multi });
      if (productId === 'youth' && input.smeYouth) list.push({ pct: 0.3, label: '중소기업 취업(창업)청년' });
      if (productId === 'youth' && ctx.youthHouse) list.push({ pct: 0.3, label: '청년가구(만 25세 미만 단독)' });
    }
    if (eContract) list.push({ pct: 0.1, label: '부동산 전자계약' });
    if (smallLoan) list.push({ pct: 0.2, label: '산정액 30% 이하 신청' });
    return list;
  }

  /* ── 상품별 판정 ──────────────────────────────────────────────────── */
  function fail(code, label, detail) {
    return { ok: false, code: code, label: label, detail: detail || '' };
  }
  function pass(label, detail) {
    return { ok: true, label: label, detail: detail || '' };
  }

  function evaluateProduct(product, input) {
    var id = product.id;
    var region = input.region === 'nonmetro' || input.region === 'rural' ? input.region : 'metro';
    var income = n(input.income);
    var assets = n(input.assets);
    var deposit = n(input.deposit);
    var area = n(input.area);
    var age = n(input.age);
    var kids = Math.max(0, Math.floor(n(input.kids)));
    var checks = [];

    /* 공통 요건 */
    if (!input.noHome) {
      checks.push(fail('noHome', '무주택 요건', '세대주를 포함한 세대원 전원이 무주택이어야 합니다.'));
    }
    if (!input.householder) {
      checks.push(fail('householder', '세대주 요건', '대출 신청일 현재 세대주(또는 1개월 내 세대주 예정자)여야 합니다.'));
    }
    if (assets > RULES.netAsset) {
      checks.push(fail('asset', '순자산 기준 초과',
        '부부합산 순자산 ' + fmtMoney(assets) + ' — 기준 ' + fmtMoney(RULES.netAsset) +
        '보다 ' + fmtMoney(assets - RULES.netAsset) + ' 초과'));
    } else if (assets > 0) {
      checks.push(pass('순자산 ' + fmtMoney(assets) + ' ≤ ' + fmtMoney(RULES.netAsset)));
    }

    /* 상품별 요건 */
    var incomeCap = 0;
    var family = false;   // 일반 버팀목의 신혼·2자녀 가구 우대 트랙
    var single25 = input.single && age > 0 && age < 25;

    if (id === 'newborn') {
      if (!input.newborn) {
        checks.push(fail('newborn', '출산·입양 요건',
          '대출접수일 기준 2년 내 출산·입양한 무주택 가구여야 합니다(2023.1.1 이후 출생아).'));
      }
      var dual = isDualIncome(input);
      incomeCap = dual ? RULES.newbornIncomeDual : RULES.newbornIncome;
      if (dual) {
        var spouse = income - n(input.selfIncome);
        if (income > RULES.newbornIncomeDual) {
          checks.push(fail('income', '부부합산 소득 초과',
            '맞벌이 합산 ' + fmtMoney(income) + ' — 기준 ' + fmtMoney(RULES.newbornIncomeDual) +
            '보다 ' + fmtMoney(income - RULES.newbornIncomeDual) + ' 초과'));
        } else if (n(input.selfIncome) > RULES.newbornIncome || spouse > RULES.newbornIncome) {
          checks.push(fail('income', '각자 소득 초과',
            '맞벌이는 합산 ' + fmtMoney(RULES.newbornIncomeDual) + ' 이하이면서 각자 ' +
            fmtMoney(RULES.newbornIncome) + ' 이하이어야 합니다(본인 ' + fmtMoney(n(input.selfIncome)) +
            ' · 배우자 ' + fmtMoney(spouse) + ').'));
        } else {
          checks.push(pass('맞벌이 합산 ' + fmtMoney(income) + ' ≤ ' + fmtMoney(RULES.newbornIncomeDual) +
            ' (각자 1.3억 이하)'));
        }
      } else if (income > RULES.newbornIncome) {
        checks.push(fail('income', '부부합산 소득 초과',
          '외벌이 ' + fmtMoney(income) + ' — 기준 ' + fmtMoney(RULES.newbornIncome) +
          '보다 ' + fmtMoney(income - RULES.newbornIncome) + ' 초과'));
      } else {
        checks.push(pass('소득 ' + fmtMoney(income) + ' ≤ ' + fmtMoney(RULES.newbornIncome)));
      }
    } else if (id === 'newlywed') {
      if (!input.newlywed) {
        checks.push(fail('newlywed', '신혼 요건',
          '혼인신고 7년 이내이거나 3개월 이내 결혼 예정인 무주택 세대주여야 합니다.'));
      }
      if (income <= RULES.newlywedIncome) {
        checks.push(pass('부부합산 소득 ' + fmtMoney(income) + ' ≤ ' + fmtMoney(RULES.newlywedIncome)));
      } else if (isDualIncome(input) &&
        Math.min(n(input.selfIncome), income - n(input.selfIncome)) <= RULES.singleIncome) {
        checks.push(pass('신청인 1인 소득 기준 적용',
          '합산 ' + fmtMoney(income) + '은 7,500만원 초과이나 신청인 1인 소득이 5,000만원 이하 → ' +
          '보증금 구간 최고금리 +0.3%p'));
      } else {
        checks.push(fail('income', '부부합산 소득 초과',
          '합산 ' + fmtMoney(income) + ' — 신혼 기준 ' + fmtMoney(RULES.newlywedIncome) +
          ' 초과, 1인 소득 5,000만원 이하 요건도 충족하지 못합니다'));
      }
      incomeCap = RULES.newlywedIncome;
    } else if (id === 'youth') {
      var ageOk = (age >= RULES.youthAgeMin && age <= RULES.youthAgeMax) ||
        (input.smeYouth && age >= RULES.youthAgeMin && age <= RULES.youthAgeMaxSme);
      if (!ageOk) {
        checks.push(fail('age', '나이 요건',
          '만 19~34세(중소기업 취업·창업청년은 최대 만 39세) 세대주여야 합니다. 입력 ' +
          (age > 0 ? '만 ' + age + '세' : '나이 미입력')));
      }
      var ycap = input.newlywed ? RULES.newlywedIncome : (kids >= 2 ? RULES.twoKidIncome : RULES.generalIncome);
      incomeCap = ycap;
      if (income > ycap) {
        checks.push(fail('income', '소득 초과',
          '합산 ' + fmtMoney(income) + ' — 기준 ' + fmtMoney(ycap) +
          '보다 ' + fmtMoney(income - ycap) + ' 초과' +
          (input.newlywed || kids >= 2 ? '' : '(신혼 7,500만·2자녀 6,000만까지 완화)')));
      } else {
        checks.push(pass('소득 ' + fmtMoney(income) + ' ≤ ' + fmtMoney(ycap)));
      }
    } else {
      // 일반 버팀목
      if (input.single && age > 0 && age < 25) {
        checks.push(fail('age', '나이 요건',
          '만 25세 미만 단독세대주는 일반 버팀목을 쓸 수 없습니다(청년전용 검토).'));
      }
      if (!input.single && age > 0 && age < RULES.youthAgeMin) {
        checks.push(fail('age', '나이 요건', '만 19세 이상이어야 합니다.'));
      }
      family = !!input.newlywed || kids >= 2;
      var gcap = input.newlywed ? RULES.newlywedIncome : (kids >= 2 ? RULES.twoKidIncome : RULES.generalIncome);
      incomeCap = gcap;
      if (income > gcap) {
        checks.push(fail('income', '부부합산 소득 초과',
          '합산 ' + fmtMoney(income) + ' — 기준 ' + fmtMoney(gcap) +
          '보다 ' + fmtMoney(income - gcap) + ' 초과'));
      } else {
        checks.push(pass('소득 ' + fmtMoney(income) + ' ≤ ' + fmtMoney(gcap) +
          (family ? ' (신혼·2자녀 이상 완화 적용)' : '')));
      }
    }

    /* 임차보증금 상한 */
    var depCap = product.deposit[region];
    if (id === 'general' && family) depCap = product.depositFam[region];
    if (deposit > depCap) {
      checks.push(fail('deposit', '임차보증금 상한 초과',
        '보증금 ' + fmtMoney(deposit) + ' — 이 상품·지역 상한 ' + fmtMoney(depCap) +
        '보다 ' + fmtMoney(deposit - depCap) + ' 초과'));
    } else {
      checks.push(pass('보증금 ' + fmtMoney(deposit) + ' ≤ ' + fmtMoney(depCap)));
    }

    /* 전용면적 */
    var areaCap = (id === 'youth' && single25) ? RULES.youthAreaSingle
      : (region === 'rural' ? RULES.areaRural : RULES.areaDefault);
    if (area > areaCap) {
      checks.push(fail('area', '전용면적 초과',
        '전용면적 ' + area + '㎡ — 기준 ' + areaCap + '㎡ 초과'));
    }

    /* 대출 한도 */
    var ratio = product.ratio;
    var cap = product.cap[region];
    if (id === 'general' && family) { ratio = product.ratioFam; cap = product.capFam[region]; }
    if (id === 'youth' && single25) cap = product.capSingle25;
    var byRatio = Math.floor(deposit * ratio);
    var limit = Math.min(cap, byRatio);
    var limitBasis = (cap <= byRatio)
      ? '호당 한도 ' + fmtMoney(cap) + (id === 'youth' && single25 ? ' (만 25세 미만 단독)' : '')
      : '보증금의 ' + Math.round(ratio * 100) + '%';

    /* 기본금리 */
    var baseRate = lookupRate(product, income, deposit);
    var addRate = 0, addLabel = '';
    if (id === 'newlywed' && income > RULES.newlywedIncome) {
      baseRate = round2(columnMaxRate(product, deposit) + 0.3);
      addRate = 0.3;
      addLabel = '1인 소득 기준 가산 +0.3%p';
    }
    if (region !== 'metro') baseRate = round2(baseRate + RULES.regionAdj);

    /* 우대금리 */
    var ctx = {
      recentBirths: Math.max(1, Math.floor(n(input.recentBirths) || 1)),
      plannedBirths: Math.max(0, Math.floor(n(input.plannedBirths))),
      existingKids: Math.max(0, kids - Math.max(1, Math.floor(n(input.recentBirths) || 1))),
      youthHouse: id === 'youth' && single25 && deposit <= 30000 && area <= RULES.youthAreaSingle
    };
    var discounts = buildDiscounts(id, input, ctx);
    var rawDiscount = discounts.reduce(function (s, d) { return s + d.pct; }, 0);
    var capDiscount = (id !== 'newborn' && kids >= 3) ? RULES.discountCapMulti : RULES.discountCap;
    var discount = round2(Math.min(rawDiscount, capDiscount));
    var floor = RULES.minRate[id];
    var applied = round2(Math.max(floor, baseRate - discount));

    /* 이자 */
    var monthlyInterest = Math.round(won(limit) * applied / 100 / 12);
    var annualInterest = Math.round(won(limit) * applied / 100);

    var eligible = checks.every(function (c) { return c.ok; });

    return {
      id: id,
      name: product.name,
      short: product.short,
      tag: product.tag,
      accent: product.accent,
      term: product.term,
      eligible: eligible,
      checks: checks,
      fails: checks.filter(function (c) { return !c.ok; }),
      passes: checks.filter(function (c) { return c.ok; }),
      incomeCap: incomeCap,
      depositCap: depCap,
      areaCap: areaCap,
      ratio: ratio,
      cap: cap,
      limit: limit,
      limitBasis: limitBasis,
      baseRate: baseRate,
      addRate: addRate,
      addLabel: addLabel,
      discounts: discounts,
      rawDiscount: round2(rawDiscount),
      discountCap: capDiscount,
      discount: discount,
      discountTrimmed: round2(rawDiscount - discount) > 0,
      floor: floor,
      rate: applied,
      monthlyInterest: monthlyInterest,
      annualInterest: annualInterest
    };
  }

  /* ── 전체 판정 ────────────────────────────────────────────────────── */
  function evaluate(input) {
    input = input || {};
    var errors = [];
    if (n(input.income) < 0) errors.push('부부합산 소득은 0 이상이어야 합니다.');
    if (n(input.deposit) <= 0) errors.push('임차보증금을 입력해 주세요.');
    if (n(input.area) <= 0) input.area = RULES.areaDefault;

    var results = PRODUCTS.map(function (p) { return evaluateProduct(p, input); });

    var eligibleList = results.filter(function (r) { return r.eligible; });
    eligibleList.sort(function (a, b) {
      if (b.limit !== a.limit) return b.limit - a.limit;
      if (a.rate !== b.rate) return a.rate - b.rate;
      return a.monthlyInterest - b.monthlyInterest;
    });
    var cheapest = eligibleList.slice().sort(function (a, b) {
      if (a.rate !== b.rate) return a.rate - b.rate;
      return b.limit - a.limit;
    })[0] || null;

    var best = eligibleList[0] || null;
    var ok = errors.length === 0;

    return {
      ok: ok,
      errors: errors,
      input: input,
      results: results,
      eligible: eligibleList,
      best: best,
      cheapest: cheapest,
      anyEligible: eligibleList.length > 0
    };
  }

  /* ── 표시용 요약 문자열 ───────────────────────────────────────────── */
  function pct(v) {
    var s = round2(n(v)).toFixed(2);
    return s.replace(/0+$/, '').replace(/\.$/, '');
  }

  function summaryText(res) {
    if (!res || !res.ok) return '';
    var lines = [];
    if (res.best) {
      lines.push('[전세대출 판정] 가장 유리한 상품: ' + res.best.name);
      lines.push('· 최대 대출 ' + fmtMoney(res.best.limit) + ' (' + res.best.limitBasis + ')');
      lines.push('· 적용금리 연 ' + pct(res.best.rate) + '% (기본 ' + pct(res.best.baseRate) +
        '% − 우대 ' + pct(res.best.discount) + '%p)');
      lines.push('· 월 예상 이자 약 ' + fmtWon(res.best.monthlyInterest) + ' (단순 이자)');
    } else {
      lines.push('[전세대출 판정] 조건을 모두 충족하는 기금 상품이 없습니다.');
    }
    var others = res.results.filter(function (r) { return r !== res.best; });
    if (others.length) {
      lines.push('· 다른 상품: ' + others.map(function (r) {
        return r.name + (r.eligible ? ' 가능(최대 ' + fmtMoney(r.limit) + '·연 ' + pct(r.rate) + '%)' : ' 불가');
      }).join(' / '));
    }
    lines.push('전세대출플랜 https://jkjh4214-art.github.io/jeonse-loan/');
    return lines.join('\n');
  }

  function conditionQuery(input) {
    var q = [];
    function add(k, v) { if (v !== '' && v !== null && v !== undefined) q.push(k + '=' + encodeURIComponent(v)); }
    add('inc', n(input.income));
    add('self', n(input.selfIncome));
    add('ast', n(input.assets));
    add('dep', n(input.deposit));
    add('area', n(input.area));
    add('age', n(input.age));
    add('kids', n(input.kids));
    add('reg', input.region || 'metro');
    if (input.newborn) add('nb', 1);
    if (input.newlywed) add('nw', 1);
    if (input.single) add('sg', 1);
    if (input.smeYouth) add('sme', 1);
    if (input.eContract) add('ec', 1);
    if (input.smallLoan) add('sl', 1);
    if (n(input.recentBirths) > 1) add('rb', n(input.recentBirths));
    if (n(input.plannedBirths) > 0) add('pb', n(input.plannedBirths));
    return q.join('&');
  }

  return {
    RULES: RULES,
    PRODUCTS: PRODUCTS,
    evaluate: evaluate,
    evaluateProduct: evaluateProduct,
    lookupRate: lookupRate,
    columnMaxRate: columnMaxRate,
    pickRow: pickRow,
    pickBand: pickBand,
    kidDiscount: kidDiscount,
    newbornKidDiscount: newbornKidDiscount,
    isDualIncome: isDualIncome,
    fmtMoney: fmtMoney,
    fmtWon: fmtWon,
    comma: comma,
    pct: pct,
    summaryText: summaryText,
    conditionQuery: conditionQuery
  };
});
