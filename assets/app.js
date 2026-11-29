/* 玄机八字 · 界面逻辑 */
(function () {
  'use strict';

  var BZ = window.BZ;
  var E = window.BZEngine;
  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

  var LS = { history: 'xuanji.history.v1', last: 'xuanji.last.v1', theme: 'xuanji.theme.v1' };
  var MONTH_CN = ['正月', '二月', '三月', '四月', '五月', '六月', '七月', '八月', '九月', '十月', '冬月', '腊月'];
  var state = { chart: null, tab: 'start', dayunIdx: 0, selectedLn: null, history: [], wxAutoPlayed: false, lifeTab: 'wealth', relTab: 'anim', luckTab: 'dayun' };
  var installPrompt = null;

  /* ---------------- 基础工具 ---------------- */
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function pctText(v) { return (Math.round(v * 10) / 10).toFixed(1) + '%'; }
  function wxClass(e) { return 'wx-' + e; }
  function elColor(e) { return BZ.WUXING_COLOR[e] || 'var(--gold)'; }

  function storeGet(key, fallback) {
    try { var v = localStorage.getItem(key); return v ? JSON.parse(v) : fallback; } catch (e) { return fallback; }
  }
  function storeSet(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* 忽略隐私模式限制 */ }
  }

  var toastTimer = null;
  function toast(msg) {
    var t = $('#toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove('show'); }, 2200);
  }

  /* ---------------- 初始化 ---------------- */
  function init() {
    setupManifest();
    buildYears();
    buildHours();
    buildMinutes();
    buildCities();
    bindSegments();
    bindForm();
    bindTabs();
    bindPanelClicks();
    bindActions();
    restoreTheme();
    restoreLast();
    setupInstall();
    if (!storeGet('xuanji.guided', false) && location.search.indexOf('demo=1') < 0) {
      setTimeout(function () {
        if (!storeGet('xuanji.guided', false) && $('#view-result').classList.contains('hidden')) openGuide();
      }, 900);
    }

    var q = new URLSearchParams(location.search);
    if (q.get('guide') === '0') storeSet('xuanji.guided', true);
    if (q.get('theme') === 'light') {
      document.body.classList.add('light');
      $('#btn-theme').textContent = '夜间';
    }
    if (q.get('demo') === '1') {
      fillForm(sampleInput());
      compute();
    }
    if (q.get('tab')) switchTab(q.get('tab'), false);
    if (q.get('luck') && ['dayun', 'key', 'stage'].indexOf(q.get('luck')) >= 0) {
      state.luckTab = q.get('luck');
      if (state.chart) renderLuckBody();
      switchTab('luck', false);
    }
  }

  function sampleInput() {
    return { name: '示例', gender: 'male', calendar: 'solar', leap: false, year: 1990, month: 5, day: 20, hour: 14, minute: 30, trueSolar: false, longitude: 116.41, city: '北京', sect: 1 };
  }

  function buildYears() {
    var sel = $('#f-year');
    for (var y = 1900; y <= 2100; y++) sel.appendChild(new Option(y + ' 年', y));
    sel.value = 1995;
  }
  function buildHours() {
    var sel = $('#f-hour');
    for (var h = 0; h < 24; h++) {
      sel.appendChild(new Option(pad(h) + ' 时 · ' + hourZhi(h) + '时', h));
    }
    sel.value = 12;
  }
  function buildMinutes() {
    var sel = $('#f-minute');
    for (var m = 0; m < 60; m++) sel.appendChild(new Option(pad(m) + ' 分', m));
    sel.value = 0;
  }
  function buildCities() {
    var sel = $('#f-city');
    BZ.CITIES.forEach(function (c) {
      sel.appendChild(new Option(c[0] + '（东经 ' + c[1].toFixed(2) + '°）', c[0]));
    });
    sel.appendChild(new Option('自定义经度', 'custom'));
    sel.value = '北京';
    $('#f-lng').value = '116.41';
  }

  function hourZhi(h) { return BZ.ZHI[Math.floor((h + 1) / 2) % 12]; }
  function zhiRange(z) {
    var i = BZ.ZHI.indexOf(z);
    var start = (i * 2 + 23) % 24;
    return pad(start) + ':00–' + pad((start + 2) % 24) + ':00';
  }

  /* ---------------- 表单 ---------------- */
  function getCalendar() { return $('#f-calendar').value; }
  function getMonthValue() {
    var v = $('#f-month').value;
    return { leap: v.charAt(0) === 'L', month: parseInt(v.replace('L', ''), 10) };
  }

  function rebuildMonths(preferred) {
    var cal = getCalendar();
    var sel = $('#f-month');
    var prev = preferred != null ? String(preferred) : sel.value;
    var y = +$('#f-year').value;
    var leapMonth = 0;
    if (cal === 'lunar') {
      try { leapMonth = LunarYear.fromYear(y).getLeapMonth(); } catch (e) { leapMonth = 0; }
    }
    sel.innerHTML = '';
    for (var m = 1; m <= 12; m++) {
      if (cal === 'lunar') {
        sel.appendChild(new Option(MONTH_CN[m - 1], m));
        if (m === leapMonth) sel.appendChild(new Option('闰' + MONTH_CN[m - 1], 'L' + m));
      } else {
        sel.appendChild(new Option(m + ' 月', m));
      }
    }
    var values = $$('option', sel).map(function (o) { return o.value; });
    sel.value = values.indexOf(prev) >= 0 ? prev : (cal === 'lunar' ? '1' : '1');
    rebuildDays();
  }

  function rebuildDays(preferred) {
    var cal = getCalendar();
    var sel = $('#f-day');
    var y = +$('#f-year').value;
    var mv = getMonthValue();
    var prev = preferred != null ? String(preferred) : sel.value;
    var count = 30;
    if (cal === 'solar') {
      count = new Date(y, mv.month, 0).getDate();
    } else {
      try { count = LunarMonth.fromYm(y, mv.leap ? -mv.month : mv.month).getDayCount(); } catch (e) { count = 30; }
    }
    sel.innerHTML = '';
    for (var d = 1; d <= count; d++) sel.appendChild(new Option(d + ' 日', d));
    var values = $$('option', sel).map(function (o) { return o.value; });
    sel.value = values.indexOf(prev) >= 0 ? prev : '1';
  }

  function updateHints() {
    var cal = getCalendar();
    $('#yearHint').textContent = cal === 'lunar' ? '（农历）' : '（公历）';
    var h = +$('#f-hour').value;
    var z = hourZhi(h);
    $('#shichenHint').textContent = '（' + z + '时 ' + zhiRange(z) + '）';
  }

  function bindSegments() {
    $$('.seg').forEach(function (seg) {
      seg.addEventListener('click', function (e) {
        var btn = e.target.closest('button[data-value]');
        if (!btn) return;
        $$('button', seg).forEach(function (b) { b.classList.toggle('active', b === btn); });
        var input = $('input[type=hidden]', seg);
        if (input) input.value = btn.dataset.value;
        if (seg.dataset.seg === 'calendar') {
          rebuildMonths();
          updateHints();
        }
      });
    });
  }

  function bindForm() {
    $('#f-year').addEventListener('change', function () { rebuildMonths(); updateHints(); });
    $('#f-month').addEventListener('change', function () { rebuildDays(); });
    $('#f-hour').addEventListener('change', updateHints);
    $('#f-hour-unknown').addEventListener('change', toggleHourUnknown);
    $('#f-city').addEventListener('change', function () {
      var name = $('#f-city').value;
      if (name === 'custom') { $('#f-lng').focus(); return; }
      var city = BZ.CITIES.filter(function (c) { return c[0] === name; })[0];
      if (city) $('#f-lng').value = city[1];
    });
    $('#birthForm').addEventListener('submit', function (e) {
      e.preventDefault();
      compute();
    });
    $('#btn-demo').addEventListener('click', function () {
      fillForm(sampleInput());
      compute();
    });
    rebuildMonths();
    rebuildDays();
    updateHints();
  }

  function fillForm(input) {
    $('#f-name').value = input.name || '';
    setSeg('gender', input.gender || 'male');
    setSeg('calendar', input.calendar || 'solar');
    $('#f-year').value = input.year;
    rebuildMonths(input.leap ? 'L' + input.month : input.month);
    $('#f-month').value = input.leap ? 'L' + input.month : String(input.month);
    rebuildDays(input.day);
    $('#f-day').value = input.day;
    $('#f-hour').value = input.hour;
    $('#f-minute').value = input.minute;
    $('#f-sect').value = String(input.sect || 1);
    $('#f-truesolar').checked = !!input.trueSolar;
    $('#f-hour-unknown').checked = !!input.hourUnknown;
    toggleHourUnknown();
    if (input.city) $('#f-city').value = input.city;
    if (input.longitude != null) $('#f-lng').value = input.longitude;
    updateHints();
  }

  function toggleHourUnknown() {
    var on = $('#f-hour-unknown').checked;
    $('#f-hour').disabled = on;
    $('#f-minute').disabled = on;
    if (on) { $('#f-hour').value = 12; $('#f-minute').value = 0; }
    updateHints();
  }

  function setSeg(name, value) {
    var seg = $('.seg[data-seg="' + name + '"]');
    if (!seg) return;
    $$('button', seg).forEach(function (b) { b.classList.toggle('active', b.dataset.value === value); });
    var input = $('input[type=hidden]', seg);
    if (input) input.value = value;
  }

  function readForm() {
    var mv = getMonthValue();
    return {
      name: $('#f-name').value.trim(),
      gender: $('#f-gender').value,
      calendar: getCalendar(),
      leap: mv.leap,
      year: +$('#f-year').value,
      month: mv.month,
      day: +$('#f-day').value,
      hour: +$('#f-hour').value,
      minute: +$('#f-minute').value,
      hourUnknown: $('#f-hour-unknown').checked,
      trueSolar: $('#f-truesolar').checked,
      longitude: $('#f-lng').value,
      city: $('#f-city').value,
      sect: +$('#f-sect').value
    };
  }

  function showError(msg) {
    var box = $('#formError');
    box.textContent = msg || '';
    if (msg) {
      box.scrollIntoView({ behavior: 'smooth', block: 'center' });
      toast(msg);
    }
  }

  function compute() {
    showError('');
    var input = readForm();
    try {
      var chart = E.compute(input);
      state.chart = chart;
      state.selectedLn = null;
      state.dayunIdx = 0;
      state.tab = 'start';
      state.lifeTab = 'wealth';
      state.relTab = 'anim';
      state.luckTab = 'dayun';
      if (chart.currentDayun) {
        var found = chart.dayun.list.findIndex(function (d) { return d.ganzhi === chart.currentDayun.ganzhi && d.startYear === chart.currentDayun.startYear; });
        if (found >= 0) state.dayunIdx = found;
      }
      storeSet(LS.last, input);
      renderResult();
      $('#view-input').classList.add('hidden');
      $('#view-result').classList.remove('hidden');
      switchTab(state.tab, false);
      window.scrollTo({ top: 0, behavior: 'smooth' });
      $('#formError').textContent = '';
    } catch (err) {
      if (window.console && console.error) console.error(err && err.stack ? err.stack : err);
      showError(err && err.message ? err.message : '排盘失败，请检查输入');
    }
  }

  /* ---------------- 结果渲染 ---------------- */
  function renderResult() {
    stopWx(true);
    renderSummary();
    $('[data-panel="start"]').innerHTML = panelStart(state.chart);
    $('[data-panel="chart"]').innerHTML = panelChart(state.chart);
    $('[data-panel="relations"]').innerHTML = relShell();
    renderRelBody();
    $('[data-panel="life"]').innerHTML = lifeShell();
    renderLifeBody();
    renderLuckPanel();
    $('[data-panel="plan"]').innerHTML = panelPlan(state.chart);
    enhanceTerms($('#panels'));
  }

  var LIFE_TABS = [
    ['wealth', '财运'], ['career', '事业'], ['family', '家庭'], ['love', '爱情'], ['health', '健康']
  ];

  var LIFE_PANELS = { wealth: panelWealth, career: panelCareer, family: panelFamily, love: panelLove, health: panelHealth };
  var REL_PANELS = { anim: relAnim, ganzhi: relGanZhi, detail: relDetailView, ency: relEncy };
  var LUCK_PANELS = { dayun: luckDayun, key: luckKey, stage: luckStages };

  function lifeShell() {
    return '<div class="subtabs" id="lifeTabs">' + LIFE_TABS.map(function (t) {
      return '<button type="button" data-lifetab="' + t[0] + '"' + (state.lifeTab === t[0] ? ' class="active"' : '') + '>' + t[1] + '</button>';
    }).join('') + '</div><div id="lifeBody"></div>';
  }

  function renderLifeBody() {
    var body = $('#lifeBody');
    if (!body || !state.chart) return;
    body.innerHTML = (LIFE_PANELS[state.lifeTab] || panelWealth)(state.chart);
    enhanceTerms(body);
    $$('#lifeTabs button').forEach(function (b) { b.classList.toggle('active', b.getAttribute('data-lifetab') === state.lifeTab); });
  }

  function preparePrint() {
    if (!state.chart) return;
    $$('details').forEach(function (d) {
      if (!d.dataset.printOpen) d.dataset.printOpen = d.open ? '1' : '0';
      d.open = true;
    });
    var life = $('#lifeBody');
    if (life) {
      life.innerHTML = LIFE_TABS.map(function (t) {
        return '<section class="print-part"><h2 class="print-part-title">' + t[1] + '</h2>' + (LIFE_PANELS[t[0]] || panelWealth)(state.chart) + '</section>';
      }).join('');
    }
    var rel = $('#relBody');
    if (rel) {
      rel.innerHTML = ['anim', 'ganzhi', 'detail', 'ency'].map(function (k) {
        return '<section class="print-part"><h2 class="print-part-title">' + ({ anim: '五行生克', ganzhi: '天干地支', detail: '本命关系', ency: '关系百科' })[k] + '</h2>' + REL_PANELS[k](state.chart) + '</section>';
      }).join('');
      stopWx(true);
    }
    var luck = $('#luckBody');
    if (luck) {
      luck.innerHTML = ['dayun', 'key', 'stage'].map(function (k) {
        return '<section class="print-part"><h2 class="print-part-title">' + ({ dayun: '大运', key: '关键年', stage: '一生阶段' })[k] + '</h2>' + LUCK_PANELS[k](state.chart) + '</section>';
      }).join('');
    }
  }

  function restorePrint() {
    $$('details').forEach(function (d) {
      if (d.dataset.printOpen) { d.open = d.dataset.printOpen === '1'; delete d.dataset.printOpen; }
    });
    if (!state.chart) return;
    renderLifeBody();
    renderRelBody();
    renderLuckBody();
  }

  function birthText(c) {
    var i = c.input;
    var cal = i.calendar === 'lunar' ? '农历' : '公历';
    var leap = i.leap ? '闰' : '';
    return cal + ' ' + i.year + '年' + leap + i.month + '月' + i.day + '日 ' + pad(i.hour) + ':' + pad(i.minute);
  }

  function renderSummary() {
    var c = state.chart;
    var name = c.input.name ? esc(c.input.name) : '未命名';
    var sex = c.input.gender === 'female' ? '女' : '男';
    var meta = birthText(c) + ' · ' + sex;
    if (c.meta.trueSolar) meta += ' · 真太阳时 ' + c.meta.solar.slice(11, 16);
    var pillars = c.order.map(function (k) {
      var p = c.pillars[k];
      return '<div class="pillar-chip ' + (k === 'day' ? 'day-chip' : '') + '"><span class="pc-label">' + p.name + '</span><span class="pc-gz"><span class="' + wxClass(BZ.GAN_ELEMENT[p.gan]) + '">' + p.gan + '</span><span class="' + wxClass(BZ.ZHI_ELEMENT[p.zhi]) + '">' + p.zhi + '</span></span></div>';
    }).join('');
    var cur = c.currentDayun ? c.currentDayun.ganzhi : '—';
    var tags = [
      '<span class="tag gold">日主 ' + c.dayGan + ' · ' + c.dayElement + '</span>',
      '<span class="tag">' + c.geju + '</span>',
      '<span class="tag ' + (c.strength.pct >= 53 ? 'red' : c.strength.pct <= 46 ? 'green' : '') + '">' + c.strength.label + '</span>',
      '<span class="tag">大运 ' + cur + '</span>',
      (c.meta.hourUnknown ? '<span class="tag red">时辰不详</span>' : '')
    ].join('');
    $('#summaryBar').innerHTML =
      '<div class="summary-main">' +
      '<div class="summary-name">' + name + '<small>' + sex + ' · ' + (c.input.calendar === 'lunar' ? '农历' : '公历') + '</small></div>' +
      '<div class="summary-meta">' + meta + '<br>' + c.meta.lunar + ' · ' + c.meta.shengxiao + '年 · ' + (c.meta.jieqi || '') + '</div>' +
      '<div class="summary-tags">' + tags + '</div>' +
      '</div>' +
      '<div class="summary-pillars">' + pillars + '</div>';
  }

  function baziTable(c) {
    var cols = c.order;
    var head = '<div class="bt-label">柱</div>' + cols.map(function (k) {
      return '<div class="bt-head ' + (k === 'day' ? 'day-col' : '') + '">' + c.pillars[k].name + '</div>';
    }).join('');

    function row(label, fn) {
      return '<div class="bt-label">' + label + '</div>' + cols.map(function (k) {
        return '<div class="' + (k === 'day' ? 'day-col' : '') + '">' + fn(c.pillars[k], k) + '</div>';
      }).join('');
    }

    var rows = [
      row('十神', function (p) { return '<span class="' + (p.key === 'day' ? 'tag gold' : '') + '" style="font-size:12px">' + p.shishenGan + '</span>'; }),
      row('天干', function (p) { return '<div class="gz-char ' + wxClass(BZ.GAN_ELEMENT[p.gan]) + '">' + p.gan + '</div>'; }),
      row('地支', function (p) { return '<div class="gz-char ' + wxClass(BZ.ZHI_ELEMENT[p.zhi]) + '">' + p.zhi + '</div><div class="gz-sub">' + BZ.ZHI_ANIMAL[p.zhi] + '</div>'; }),
      row('藏干', function (p) {
        return '<div class="hide-cell">' + p.hide.map(function (h, i) {
          return '<div><span class="' + wxClass(BZ.GAN_ELEMENT[h]) + '">' + h + '</span><b>' + (p.hideSS[i] || '') + '</b></div>';
        }).join('') + '</div>';
      }),
      row('纳音', function (p) { return '<span style="font-size:11.5px;color:var(--muted)">' + p.nayin + '</span>'; }),
      row('地势', function (p) { return '<span style="font-size:11.5px">' + p.dishi + '</span>'; }),
      row('空亡', function (p) { return '<span style="font-size:11.5px;color:var(--muted)">' + p.xunkong + '</span>'; })
    ].join('');

    return '<div class="bazi-table">' + head + rows + '</div>';
  }

  function panelChart(c) {
    var el = c.elements.byElement;
    var maxPct = Math.max.apply(null, BZ.WUXING.map(function (e) { return el[e].pct; }));
    var bars = BZ.WUXING.map(function (e) {
      var v = el[e].pct;
      return '<div class="wx-bar-row">' +
        '<span class="wx-bar-name ' + wxClass(e) + '">' + e + '</span>' +
        '<div class="wx-bar-track"><div class="wx-bar-fill" style="width:' + (maxPct ? (v / maxPct * 100) : 0) + '%;background:' + elColor(e) + '"></div></div>' +
        '<span class="wx-bar-val">' + pctText(v) + '</span>' +
        '</div>';
    }).join('');

    var s = c.strength;
    var chips = [
      '<span class="chip ' + (s.deLing ? 'good' : 'bad') + '">' + (s.deLing ? '得令' : '失令') + '</span>',
      '<span class="chip ' + (s.deDi ? 'good' : 'bad') + '">' + (s.deDi ? '得地' : '失地') + '</span>',
      '<span class="chip ' + (s.deShi ? 'good' : 'bad') + '">' + (s.deShi ? '得势' : '失势') + '</span>',
      '<span class="chip gold">同类 ' + pctText(s.pct) + '</span>'
    ].join('');

    var favor = c.favor.length ? c.favor.map(function (e) { return '<span class="chip good">' + e + '</span>'; }).join('') : '<span class="chip">以调候为主</span>';
    var avoid = c.avoid.length ? c.avoid.map(function (e) { return '<span class="chip bad">' + e + '</span>'; }).join('') : '<span class="chip">不明显</span>';

    var info = [
      ['命宫', c.minggong], ['胎元', c.taiyuan], ['身宫', c.shengong],
      ['生肖', c.meta.shengxiao], ['起运', c.dayun.startSolar], ['节气', c.meta.jieqi ? c.meta.jieqi.split(' ')[0] : '—']
    ].map(function (x) {
      return '<div class="info-cell"><div class="k">' + x[0] + '</div><div class="v">' + x[1] + '</div></div>';
    }).join('');

    var shensha = c.shensha.length ? '<div class="shensha-grid">' + c.shensha.map(function (s2) {
      return '<div class="shensha-item ' + (s2.tone === 'warn' ? 'warn' : '') + '">' +
        '<div class="ss-top"><span class="ss-name">' + s2.name + '</span><span class="ss-pillar">' + s2.pillarLabel + '</span></div>' +
        '<p>' + s2.desc + '</p></div>';
    }).join('') + '</div>' : '<p class="rel-empty">四柱未见常用神煞，以五行与十神结构为主。</p>';

    var meta = '<div class="meta-strip">' + [
      ['命宫', c.minggong], ['胎元', c.taiyuan], ['身宫', c.shengong],
      ['生肖', c.meta.shengxiao], ['起运', c.dayun.startSolar], ['节气', c.meta.jieqi ? c.meta.jieqi.split(' ')[0] : '—']
    ].map(function (x) {
      return '<div><span>' + x[0] + '</span><b>' + x[1] + '</b></div>';
    }).join('') + '</div>';

    return '' +
      (c.meta.hourUnknown ? '<div class="notice">你选择了“时辰不详”，时柱按午时 12:00 估算。时柱、子女、晚年相关结论只作参考，其他六字仍然有效。</div>' : '') +
      '<div class="card section">' +
      '<h3 class="section-title">四柱八字 <small>' + c.meta.solar + '</small></h3>' +
      baziTable(c) +
      meta +
      '<p class="rel-note">年柱以立春为界，月柱以节令为界；' + (c.input.sect === 1 ? '子时按 23:00 换日。' : '子时按 00:00 换日。') + '</p>' +
      classicBlock(BZ.CLASSICS.ziping) +
      '</div>' +
      '<div class="two-panel">' +
      '<div class="card section">' +
      '<h3 class="section-title">五行力量</h3>' +
      '<div class="wx-bars">' + bars + '</div>' +
      '<p class="rel-note">' + (c.missing.length ? '缺' + c.missing.join('、') + '；' : '五行俱全；') + '最旺 ' + c.strongest + '，最弱 ' + c.weakest + '。</p>' +
      '</div>' +
      '<div class="card section">' +
      '<h3 class="section-title">日主强弱</h3>' +
      '<div class="strength-wrap">' +
      '<div class="strength-meter"><span class="marker" style="left:' + clamp(s.pct, 1, 99) + '%"></span></div>' +
      '<div class="strength-labels"><span>身弱</span><span>中和</span><span>身旺</span></div>' +
      '<div class="chips">' + chips + '</div>' +
      '<p class="rel-note">' + c.dayGan + '（' + BZ.GAN_YINYANG[c.dayGan] + c.dayElement + '）生于' + c.pillars.month.zhi + '月，同类约占 ' + pctText(s.pct) + '。</p>' +
      '</div>' +
      '</div>' +
      '</div>' +
      '<div class="card section">' +
      '<h3 class="section-title">喜用参考</h3>' +
      '<div class="favor-row">' +
      '<div><span class="favor-label">喜用</span><div class="chips">' + favor + '</div></div>' +
      '<div><span class="favor-label">忌神</span><div class="chips">' + avoid + '</div></div>' +
      '</div>' +
      '<p class="rel-note">' + c.favorReasons.map(function (r) { return '· ' + r; }).join('<br>') + '</p>' +
      classicBlock(BZ.CLASSICS.shenfeng) +
      '</div>' +
      '<details class="card section">' +
      '<summary class="details-summary">神煞与补充说明 <small>' + c.shensha.length + ' 项</small></summary>' +
      '<div style="margin-top:14px">' + shensha +
      '<p class="rel-note">神煞为辅助参考，不可脱离五行与十神单独论断。</p></div>' +
      '</details>';
  }

  /* ---------------- 生克与动画 ---------------- */
  var wxTimer = null;

  function wxSetCaption(html) {
    var el = $('#wxCaption');
    if (el) el.innerHTML = html;
  }

  function stopWx(silent) {
    if (wxTimer) { clearTimeout(wxTimer); wxTimer = null; }
    $$('.wx-edge').forEach(function (e) { e.classList.remove('active'); });
    $$('.wx-node').forEach(function (n) { n.classList.remove('active'); });
    var label = $('#wxEdgeLabel');
    if (label) { label.textContent = ''; label.setAttribute('opacity', '0'); }
    if (!silent) wxSetCaption('点击「播放相生 / 播放相克」，或点图中的五行，查看它的生克去向。');
  }

  function wxEdgePos(a, b) {
    var pos = { 木: [160, 40], 火: [278, 120], 土: [236, 262], 金: [84, 262], 水: [42, 120] };
    var p1 = pos[a], p2 = pos[b];
    var dx = p2[0] - p1[0], dy = p2[1] - p1[1];
    var len = Math.sqrt(dx * dx + dy * dy);
    var ux = dx / len, uy = dy / len;
    return {
      x1: p1[0] + ux * 30, y1: p1[1] + uy * 30,
      x2: p2[0] - ux * 34, y2: p2[1] - uy * 34,
      mx: (p1[0] + p2[0]) / 2, my: (p1[1] + p2[1]) / 2
    };
  }

  function wxAnimSVG() {
    var edges = '';
    BZ.WUXING_REL.sheng.forEach(function (r) {
      var p = wxEdgePos(r.from, r.to);
      edges += '<line class="wx-edge sheng" data-edge="sheng-' + r.from + '-' + r.to + '" x1="' + p.x1 + '" y1="' + p.y1 + '" x2="' + p.x2 + '" y2="' + p.y2 + '" marker-end="url(#wxArrowS)"/>';
    });
    BZ.WUXING_REL.ke.forEach(function (r) {
      var p = wxEdgePos(r.from, r.to);
      edges += '<line class="wx-edge ke" data-edge="ke-' + r.from + '-' + r.to + '" x1="' + p.x1 + '" y1="' + p.y1 + '" x2="' + p.x2 + '" y2="' + p.y2 + '" marker-end="url(#wxArrowK)"/>';
    });
    var pos = { 木: [160, 40], 火: [278, 120], 土: [236, 262], 金: [84, 262], 水: [42, 120] };
    var nodes = BZ.WUXING.map(function (e) {
      var p = pos[e];
      return '<g class="wx-node" data-wx-node="' + e + '" tabindex="0" role="button" aria-label="' + e + '">' +
        '<circle cx="' + p[0] + '" cy="' + p[1] + '" r="27" fill="rgba(10,12,16,.78)" stroke="' + elColor(e) + '" stroke-width="1.5"/>' +
        '<text x="' + p[0] + '" y="' + (p[1] + 7) + '" text-anchor="middle" font-size="19" fill="' + elColor(e) + '">' + e + '</text>' +
        '</g>';
    }).join('');
    return '<svg class="wx-map" viewBox="0 0 320 300" role="img" aria-label="五行生克动画图">' +
      '<defs>' +
      '<marker id="wxArrowS" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0,0 L10,5 L0,10 z" fill="#5fb98a"/></marker>' +
      '<marker id="wxArrowK" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0,0 L10,5 L0,10 z" fill="#c9593f"/></marker>' +
      '</defs>' +
      '<circle cx="160" cy="150" r="104" fill="none" stroke="rgba(214,178,104,.12)" stroke-dasharray="2 6"/>' +
      '<g class="wx-edges">' + edges + '</g>' + nodes +
      '<text id="wxEdgeLabel" x="160" y="150" text-anchor="middle" font-size="11" fill="#f2dda6" opacity="0"></text>' +
      '</svg>';
  }

  function highlightWx(from, to, type) {
    $$('.wx-edge').forEach(function (e) { e.classList.remove('active'); });
    $$('.wx-node').forEach(function (n) { n.classList.remove('active'); });
    var edge = $('[data-edge="' + type + '-' + from + '-' + to + '"]');
    if (edge) edge.classList.add('active');
    var nf = $('[data-wx-node="' + from + '"]');
    var nt = $('[data-wx-node="' + to + '"]');
    if (nf) nf.classList.add('active');
    if (nt) nt.classList.add('active');
    var label = $('#wxEdgeLabel');
    if (label) {
      var p = wxEdgePos(from, to);
      label.textContent = from + (type === 'sheng' ? '生' : '克') + to;
      label.setAttribute('x', p.mx);
      label.setAttribute('y', p.my - 6);
      label.setAttribute('opacity', '1');
    }
  }

  function playWx(mode) {
    stopWx(true);
    var list = mode === 'ke' ? BZ.WUXING_REL.ke
      : mode === 'all' ? BZ.WUXING_REL.sheng.concat(BZ.WUXING_REL.ke)
        : BZ.WUXING_REL.sheng;
    var i = 0;
    function step() {
      if (i >= list.length) {
        wxSetCaption('本轮播放完毕。可以点任意五行节点，单独看它的生克去向。');
        return;
      }
      var r = list[i];
      var type = BZ.WUXING_REL.ke.indexOf(r) >= 0 ? 'ke' : 'sheng';
      highlightWx(r.from, r.to, type);
      wxSetCaption('<b>' + r.from + (type === 'sheng' ? '生' : '克') + r.to + ' · ' + r.image + '：</b><br>' + r.plain + ' 利：' + r.li + ' 害：' + r.hai);
      i++;
      wxTimer = setTimeout(step, 1800);
    }
    step();
  }

  function focusWx(el) {
    if (wxTimer) { clearTimeout(wxTimer); wxTimer = null; }
    $$('.wx-edge').forEach(function (e) { e.classList.remove('active'); });
    $$('.wx-node').forEach(function (n) { n.classList.remove('active'); });
    var s = BZ.WUXING_REL.sheng.filter(function (r) { return r.from === el; })[0];
    var k = BZ.WUXING_REL.ke.filter(function (r) { return r.from === el; })[0];
    if (!s || !k) return;
    [s, k].forEach(function (r) {
      var edge = $('[data-edge="' + (r === s ? 'sheng' : 'ke') + '-' + r.from + '-' + r.to + '"]');
      if (edge) edge.classList.add('active');
      var t = $('[data-wx-node="' + r.to + '"]');
      if (t) t.classList.add('active');
    });
    var self = $('[data-wx-node="' + el + '"]');
    if (self) self.classList.add('active');
    var label = $('#wxEdgeLabel');
    if (label) { label.textContent = el; label.setAttribute('x', 160); label.setAttribute('y', 150); label.setAttribute('opacity', '1'); }
    wxSetCaption('<b>' + el + '</b>：生' + s.to + '（' + s.image + '）；克' + k.to + '（' + k.image + '）。<br>' + s.plain + ' ' + k.plain);
  }

  function wxListHTML(list) {
    return '<div class="wx-list">' + list.map(function (r) {
      return '<div class="wx-list-item">' +
        '<div class="wx-list-pair"><span class="' + wxClass(r.from) + '">' + r.from + '</span>' +
        '<span class="wx-op">' + (BZ.WUXING_REL.ke.indexOf(r) >= 0 ? '克' : '生') + '</span>' +
        '<span class="' + wxClass(r.to) + '">' + r.to + '</span></div>' +
        '<div class="wx-list-body"><b>' + r.image + '</b><p>' + r.plain + '</p>' +
        '<div class="wx-li-hai"><span><i>利</i>' + r.li + '</span><span><i>害</i>' + r.hai + '</span></div></div>' +
        '</div>';
    }).join('') + '</div>';
  }

  function classicBlock(q, small) {
    if (!q) return '';
    return '<blockquote class="classic' + (small ? ' small' : '') + '"><p>' + q.text + '</p><cite>' + q.source + '</cite></blockquote>';
  }

  function classicForKind(kind) {
    var C = BZ.CLASSICS;
    return kind === 'ganHe' ? C.hehua
      : kind === 'ganChong' ? C.ganchong
        : kind === 'zhiHe' ? C.liuhe
          : kind === 'zhiChong' ? C.chong
            : kind === 'zhiHai' ? C.hai
              : kind === 'zhiPo' ? C.po
                : (kind === 'zhiXing' || kind === 'zhiZixing') ? C.xing
                  : (kind === 'sanhe' || kind === 'banhe') ? C.sanhe
                    : kind === 'sanhui' ? C.sanhui : null;
  }

  function relDetailOf(x) {
    var D = BZ.REL_DETAIL;
    switch (x.kind) {
      case 'ganHe': return D.ganHe[x.key];
      case 'ganChong': return D.ganChong[x.key];
      case 'ganKe': return D.ganKe.generic;
      case 'zhiHe': return D.zhiHe[x.key];
      case 'zhiChong': return D.zhiChong[x.key];
      case 'zhiHai': return D.zhiHai[x.key];
      case 'zhiPo': return D.zhiPo[x.key];
      case 'zhiXing': return D.zhiXing[x.key] || { name: '相刑', plain: '两支相刑，主内耗、反复与规矩摩擦。', li: '利守规矩、明算账。', hai: '易纠结、官非或伤灾。', advice: '把规则说在前面。' };
      case 'zhiZixing': return D.zhiZixing[x.key];
      case 'sanhe': return D.sanhe[x.key];
      case 'banhe': return D.banhe[x.key];
      case 'sanhui': return D.sanhui[x.key];
      default: return null;
    }
  }

  function relDetailCard(x) {
    var d = relDetailOf(x);
    if (!d) return '';
    var q = classicForKind(x.kind);
    var hua = x.hua ? '<span class="rd-hua">' + (x.huaActive ? '合化' : '化') + x.hua + (x.huaActive ? '' : '待察') + '</span>' : '';
    return '<div class="rel-detail">' +
      '<div class="rd-head"><span class="rd-title">' + x.label + '</span><span class="rd-tag">' + d.name + '</span>' + hua + '</div>' +
      '<p class="rd-plain">' + d.plain + '</p>' +
      '<div class="rd-cols"><div><b>利</b>' + d.li + '</div><div><b>害</b>' + d.hai + '</div></div>' +
      '<p class="rd-advice"><b>建议</b>' + d.advice + '</p>' +
      classicBlock(q, true) +
      '</div>';
  }

  function ganCard(c, k) {
    var p = c.pillars[k];
    var gn = BZ.GAN_NATURE[p.gan];
    return '<div class="gan-card">' +
      '<div class="gc-top"><span class="gc-char ' + wxClass(BZ.GAN_ELEMENT[p.gan]) + '">' + p.gan + '</span>' +
      '<div><div class="gc-pos">' + p.name + ' · ' + p.shishenGan + '</div><div class="gc-image">' + gn.image + '</div></div></div>' +
      '<p class="gc-nature">' + gn.nature + '</p>' +
      '<div class="gc-cols"><div><b>利</b>' + gn.li + '</div><div><b>害</b>' + gn.hai + '</div></div>' +
      classicBlock({ text: gn.quote, source: gn.source }, true) +
      '</div>';
  }

  function zhiCard(c, k) {
    var p = c.pillars[k];
    var zn = BZ.ZHI_NATURE[p.zhi];
    var hide = p.hide.map(function (h, i) {
      return '<span class="' + wxClass(BZ.GAN_ELEMENT[h]) + '">' + h + '</span><i>' + (p.hideSS[i] || '') + '</i>';
    }).join('、');
    return '<div class="gan-card">' +
      '<div class="gc-top"><span class="gc-char ' + wxClass(BZ.ZHI_ELEMENT[p.zhi]) + '">' + p.zhi + '</span>' +
      '<div><div class="gc-pos">' + p.name + ' · ' + BZ.ZHI_ANIMAL[p.zhi] + '</div><div class="gc-image">' + zn.image + '</div></div></div>' +
      '<p class="gc-nature">' + zn.nature + ' 藏干：' + hide + '。</p>' +
      '<div class="gc-cols"><div><b>利</b>' + zn.li + '</div><div><b>害</b>' + zn.hai + '</div></div>' +
      '</div>';
  }

  function encyclopedia() {
    function table(headers, rows) {
      return '<table class="ency-table"><thead><tr>' + headers.map(function (h) { return '<th>' + h + '</th>'; }).join('') + '</tr></thead><tbody>' +
        rows.map(function (r) { return '<tr>' + r.map(function (td) { return '<td>' + td + '</td>'; }).join('') + '</tr>'; }).join('') +
        '</tbody></table>';
    }
    var ganHeRows = BZ.GAN_HE.map(function (p) {
      var d = BZ.REL_DETAIL.ganHe[p[0] + p[1]];
      return [p[0] + p[1], '化' + p[2] + '<br><span class="muted">' + d.name + '</span>', d.plain];
    });
    var zhiHeRows = BZ.ZHI_HE.map(function (p) {
      var d = BZ.REL_DETAIL.zhiHe[p[0] + p[1]];
      return [p[0] + p[1], '化' + p[2] + '<br><span class="muted">' + d.name + '</span>', d.plain];
    });
    var chongRows = BZ.ZHI_CHONG.map(function (p) {
      var d = BZ.REL_DETAIL.zhiChong[p[0] + p[1]];
      return [p[0] + p[1], d.name, d.plain];
    });
    var haiRows = BZ.ZHI_HAI.map(function (p) {
      var d = BZ.REL_DETAIL.zhiHai[p[0] + p[1]];
      return [p[0] + p[1], d.name, d.plain];
    });
    var poRows = BZ.ZHI_PO.map(function (p) {
      var d = BZ.REL_DETAIL.zhiPo[p[0] + p[1]];
      return [p[0] + p[1], d.name, d.plain];
    });
    var sanheRows = Object.keys(BZ.REL_DETAIL.sanhe).map(function (e) {
      var d = BZ.REL_DETAIL.sanhe[e];
      return [d.name, e, d.plain];
    });
    var sanhuiRows = Object.keys(BZ.REL_DETAIL.sanhui).map(function (e) {
      var d = BZ.REL_DETAIL.sanhui[e];
      return [d.name, e, d.plain];
    });
    var xingRows = [
      ['寅巳申', '无恩之刑', '恩义反目、官非、伤灾，重在守规矩、明算账。'],
      ['丑戌未', '恃势之刑', '仗势与官非，重在谦和、守法、别把事做绝。'],
      ['子卯', '无礼之刑', '言行失度、情色纠纷，重在守礼与边界。'],
      ['辰午酉亥', '自刑', '自我消耗、反复推翻，重在自我觉察与行动。']
    ];

    return '<details class="ency" open><summary>天干五合 · 谁和谁亲</summary>' +
      table(['组合', '化气', '白话'], ganHeRows) + '</details>' +
      '<details class="ency"><summary>地支六合 · 暗中靠近</summary>' +
      table(['组合', '化气', '白话'], zhiHeRows) + '</details>' +
      '<details class="ency"><summary>三合局 · 三支成势</summary>' +
      table(['局', '五行', '白话'], sanheRows) + '</details>' +
      '<details class="ency"><summary>三会方 · 一方之气</summary>' +
      table(['方局', '五行', '白话'], sanhuiRows) + '</details>' +
      '<details class="ency"><summary>六冲 · 正面相撞</summary>' +
      table(['组合', '别名', '白话'], chongRows) + '</details>' +
      '<details class="ency"><summary>六害 · 暗中消耗</summary>' +
      table(['组合', '别名', '白话'], haiRows) + '</details>' +
      '<details class="ency"><summary>三刑 · 内耗与规矩</summary>' +
      table(['组合', '刑名', '白话'], xingRows) + '</details>' +
      '<details class="ency"><summary>六破 · 小损与中断</summary>' +
      table(['组合', '别名', '白话'], poRows) + '</details>';
  }

  function termCard() {
    var groups = [
      ['比劫', '自我 · 同辈 · 竞争', '比肩像“另一个我”，劫财像“来分一杯羹的人”。比劫旺，自立、朋友多，也要防合伙分钱。'],
      ['食伤', '才华 · 表达 · 作品', '食神温和输出，伤官锋利表达。食伤旺，适合靠作品与技艺吃饭，也要注意口舌。'],
      ['财星', '钱 · 资源 · 结果', '正财是稳定收入，偏财是机会收入。财星看“能不能拿到结果”，也要看日主担不担得起。'],
      ['官杀', '规则 · 责任 · 压力', '正官是制度与名望，七杀是压力与魄力。官杀旺，有平台也有压力，要学会分权。'],
      ['印星', '学习 · 靠山 · 庇护', '正印是学历与长辈，偏印是偏才与灵感。印星旺，有靠山，也要防依赖。']
    ];
    return '<div class="term-grid">' + groups.map(function (g) {
      return '<div class="term-card"><h4>' + g[0] + '</h4><div class="term-sub">' + g[1] + '</div><p>' + g[2] + '</p></div>';
    }).join('') + '</div>';
  }

  function relShell() {
    return '<div class="subtabs" id="relTabs">' +
      '<button type="button" data-reltab="anim" class="active">动画</button>' +
      '<button type="button" data-reltab="ganzhi">天干地支</button>' +
      '<button type="button" data-reltab="detail">本命关系</button>' +
      '<button type="button" data-reltab="ency">百科</button>' +
      '</div><div id="relBody"></div>';
  }

  function renderRelBody() {
    var body = $('#relBody');
    if (!body || !state.chart) return;
    var map = { anim: relAnim, ganzhi: relGanZhi, detail: relDetailView, ency: relEncy };
    body.innerHTML = (map[state.relTab] || relAnim)(state.chart);
    enhanceTerms(body);
    $$('#relTabs button').forEach(function (b) { b.classList.toggle('active', b.getAttribute('data-reltab') === state.relTab); });
    if (state.relTab !== 'anim') stopWx(true);
    if (state.relTab === 'anim') stopWx(false);
  }

  function relAnim(c) {
    return '' +
      '<div class="card section">' +
      '<div class="wx-stage">' + wxAnimSVG() + '</div>' +
      '<div class="wx-caption" id="wxCaption">点击「播放相生 / 播放相克」，或点图中的五行，查看它的生克去向。</div>' +
      '<div class="wx-controls">' +
      '<button class="btn small" type="button" data-wx-play="sheng">▶ 相生</button>' +
      '<button class="btn small" type="button" data-wx-play="ke">▶ 相克</button>' +
      '<button class="btn small" type="button" data-wx-play="all">全部</button>' +
      '<button class="btn small ghost" type="button" data-wx-stop>停止</button>' +
      '</div>' +
      '<div class="wx-legend"><span><i class="lg-sheng"></i>绿色：相生</span><span><i class="lg-ke"></i>红色：相克</span></div>' +
      '<p class="rel-note">你的命局中，' + c.strongest + '最旺（' + pctText(c.elements.byElement[c.strongest].pct) + '），' + c.weakest + '最弱（' + pctText(c.elements.byElement[c.weakest].pct) + '）。' + (c.missing.length ? '缺' + c.missing.join('、') + '。' : '五行俱全。') + '</p>' +
      '</div>' +
      '<div class="card section">' +
      '<h3 class="section-title">五行速查</h3>' +
      '<div class="wx-two-col">' +
      '<div><h4 class="mini-title">相生 · 滋养</h4>' + wxListHTML(BZ.WUXING_REL.sheng) + '</div>' +
      '<div><h4 class="mini-title">相克 · 制衡</h4>' + wxListHTML(BZ.WUXING_REL.ke) + '</div>' +
      '</div>' +
      classicBlock(BZ.CLASSICS.wuxing) +
      classicBlock(BZ.CLASSICS.shengke) +
      '</div>';
  }

  function relGanZhi(c) {
    var ganHTML = c.order.map(function (k) { return ganCard(c, k); }).join('');
    var zhiHTML = c.order.map(function (k) { return zhiCard(c, k); }).join('');
    return '' +
      '<div class="card section">' +
      '<h3 class="section-title">四柱天干</h3>' +
      '<div class="gan-grid">' + ganHTML + '</div>' +
      '<p class="rel-note">天干主“外显、主动”，看一个人怎么表达、怎么出手。</p>' +
      '</div>' +
      '<div class="card section">' +
      '<h3 class="section-title">四柱地支</h3>' +
      '<div class="gan-grid">' + zhiHTML + '</div>' +
      '<p class="rel-note">地支主“内藏、环境”，看事情的落点与底盘。</p>' +
      '</div>' +
      '<div class="card section">' +
      '<h3 class="section-title">十神小抄</h3>' +
      termCard() +
      '<p class="rel-note">十神不是十个神仙，而是日主与其余五行的十种关系。看懂这五组，十神就懂了一半。</p>' +
      '</div>';
  }

  function relDetailView(c) {
    var R = c.relations;
    var ganRels = R.ganHe.concat(R.ganChong, R.ganKe);
    var zhiRels = R.zhiHe.concat(R.sanhe, R.banhe, R.sanhui, R.chong, R.hai, R.xing, R.zixing, R.po);
    return '' +
      '<div class="card section">' +
      '<h3 class="section-title">天干之间</h3>' +
      (ganRels.length ? '<div class="rel-detail-grid">' + ganRels.map(relDetailCard).join('') + '</div>' : '<p class="rel-empty">四柱天干之间未见明显的合、冲、克。</p>') +
      '</div>' +
      '<div class="card section">' +
      '<h3 class="section-title">地支之间</h3>' +
      (zhiRels.length ? '<div class="rel-detail-grid">' + zhiRels.map(relDetailCard).join('') + '</div>' : '<p class="rel-empty">四柱地支之间未见明显的合冲刑害。</p>') +
      '<p class="rel-note">合主牵绊，冲主变动，害主暗耗，刑主内耗；吉凶不在名目，而在是否用得其所。</p>' +
      '</div>';
  }

  function relEncy() {
    return '<div class="card section"><h3 class="section-title">关系百科</h3>' + encyclopedia() + '</div>';
  }

  /* ---------------- 事业 / 家庭 / 爱情 ---------------- */
  function domainHead(d, label, color) {
    return '<div class="card section">' +
      '<div class="score-row">' +
      ringSVG(d.score, label, color) +
      '<div class="score-text"><div class="grade">' + d.grade + '</div><p>' + d.summary + '</p></div>' +
      '</div>' + classicBlock(d.quote) + '</div>';
  }

  function triCards(highlights, risks, advice, labels) {
    var L = labels || ['亮点', '需要留意', '建议'];
    function list(arr, empty) {
      return arr && arr.length ? arr.map(function (x) { return '<li>' + x + '</li>'; }).join('') : '<li>' + empty + '</li>';
    }
    return '<div class="tri">' +
      '<div class="mini-card"><h4>' + L[0] + '</h4><ul>' + list(highlights, '暂无明显加分项，按部就班即可。') + '</ul></div>' +
      '<div class="mini-card"><h4>' + L[1] + '</h4><ul>' + list(risks, '未见明显风险结构。') + '</ul></div>' +
      '<div class="mini-card"><h4>' + L[2] + '</h4><ul>' + list(advice, '保持节奏，定期复盘。') + '</ul></div>' +
      '</div>';
  }

  function timingList(list, empty) {
    if (!list || !list.length) return '<p class="rel-empty">' + empty + '</p>';
    return '<div class="timeline">' + list.map(function (t) {
      return '<div class="tl-item"><span class="tl-year">' + (t.years || t.year) + '</span>' +
        '<span class="tl-gz">' + t.ganzhi + '</span><span class="tl-note">' + t.note +
        (t.detail ? '<span class="tl-detail">' + t.detail + '</span>' : '') + '</span></div>';
    }).join('') + '</div>';
  }

  function timelineNodes(c, types, max, noteField) {
    var list = (c.timeline && c.timeline.key) || [];
    var now = c.currentLiunian ? c.currentLiunian.year : 0;
    var picked = list.filter(function (y) {
      return y.year >= now && y.flags.some(function (f) { return types.indexOf(f.type) >= 0; });
    }).slice(0, max || 6);
    if (!picked.length) return '<p class="rel-empty">后续大运里没有特别强的对应节点，按既定节奏走即可。</p>';
    return '<div class="node-list">' + picked.map(function (y) {
      var tags = y.flags.filter(function (f) { return types.indexOf(f.type) >= 0; }).map(function (f) {
        var cls = f.tone === 'warn' ? 'tag red' : f.tone === 'change' ? 'tag gold' : 'tag green';
        return '<span class="' + cls + '">' + f.label + '</span>';
      }).join('');
      return '<div class="node-item"><div class="node-year">' + y.year + '<span>' + y.age + ' 岁</span></div>' +
        '<div class="node-body"><div class="chips">' + tags + '</div><p>' + ((noteField && y[noteField]) || y.note) + '</p></div></div>';
    }).join('') + '</div>';
  }

  function panelCareer(c) {
    var d = c.career;
    var paths = d.paths.map(function (x) {
      return '<div class="mini-card"><h4>' + x.title + ' <small>' + x.group + '</small></h4><p>' + x.text + '</p><p class="muted">适合：' + x.jobs + '</p></div>';
    }).join('');
    return domainHead(d, '事业指数', d.score >= 65 ? '#d6b268' : d.score >= 45 ? '#c9a227' : '#c9593f') +
      '<div class="card section"><h3 class="section-title">更适合的方向</h3><div class="path-grid">' + paths + '</div>' +
      '<p class="rel-note">' + BZ.TEXT.domainIntro.career + '</p>' + classicBlock(BZ.CLASSICS.guanrong) + '</div>' +
      '<div class="card section"><h3 class="section-title">事业节点</h3>' + timelineNodes(c, ['career', 'study', 'change'], 6, 'careerText') +
      '<p class="rel-note">节点只标出“事业容易起变化”的年份；详细拆解在「运势 → 关键年」。</p></div>' +
      '<div class="card section"><h3 class="section-title">亮点 · 风险 · 建议</h3>' + triCards(d.highlights, d.risks, d.advice) + '</div>' +
      '<div class="card section"><h3 class="section-title">事业时间节点 <small>官 / 印 / 食伤运</small></h3>' + timingList(d.timing, '未来几步大运未见明显的官印食伤助力，宜在现有平台深耕。') +
      '<p class="disclaimer">事业评分为结构参考，升迁与收入还取决于行业周期、个人能力与选择。</p></div>';
  }

  function panelFamily(c) {
    var d = c.family;
    var palaces = d.palaces.map(function (p) {
      var flags = p.flags.length ? '<div class="chips" style="margin:6px 0">' + p.flags.map(function (f) { return '<span class="chip">' + f + '</span>'; }).join('') + '</div>' : '';
      return '<div class="palace-card">' +
        '<div class="pc-head"><b>' + p.name + '</b><span>' + p.pillar + '</span></div>' +
        '<div class="pc-role">' + p.role + '</div>' +
        '<div class="pc-ss">' + p.shishen + '</div>' + flags +
        '<p>' + p.note + '</p></div>';
    }).join('');
    var stars = d.stars.map(function (s) {
      return '<div class="info-cell"><div class="k">' + s.role + ' · ' + s.star + '</div><div class="v" style="font-size:14px">' + s.level + ' · ' + s.pct.toFixed(1) + '%</div></div>';
    }).join('');
    return domainHead(d, '家庭指数', d.score >= 65 ? '#d6b268' : d.score >= 45 ? '#c9a227' : '#c9593f') +
      '<div class="card section"><h3 class="section-title">家庭关系</h3><div class="two-col">' +
      (d.relations || []).map(function (r) { return '<div class="mini-card"><h4>' + r.role + '</h4><p>' + r.text + '</p></div>'; }).join('') +
      '</div></div>' +
      '<div class="card section"><h3 class="section-title">四宫位 <small>年 / 月 / 日 / 时</small></h3><div class="palace-grid">' + palaces + '</div>' +
      '<p class="rel-note">' + BZ.TEXT.domainIntro.family + '</p>' + classicBlock(BZ.CLASSICS.genmiao) + '</div>' +
      '<div class="card section"><h3 class="section-title">家庭节点</h3>' + timelineNodes(c, ['family', 'love', 'change'], 6, 'spouseText') +
      '<p class="rel-note">节点只提示“家里容易有事要处理”的时间窗，不代表具体吉凶。</p></div>' +
      '<div class="card section"><h3 class="section-title">六亲星</h3><div class="info-grid">' + stars + '</div>' +
      '<p class="rel-note">六亲星只作“缘分厚薄”的参考：星弱不代表没有感情，多表示相处方式更独立、表达更含蓄。</p></div>' +
      '<div class="card section"><h3 class="section-title">亮点 · 风险 · 建议</h3>' + triCards(d.highlights, d.risks, d.advice) + '</div>' +
      (c.meta.hourUnknown ? '<div class="notice">时辰不详：时柱与“子女、晚年”部分按午时估算，请以其他六字与整体结构为主。</div>' : '');
  }

  function panelLove(c) {
    var d = c.love;
    var peach = d.peach || { has: false, count: 0, positions: [], type: '不显', text: '命局未见清晰的桃花信号，不代表没有感情；吸引力更多来自相处、专业与稳定。', advice: '主动出现，比等缘分更有效。' };
    var redStars = d.redStars || [];
    var m = d.marriage;
    var marry = '';
    if (m) {
      var wins = m.windows.length ? m.windows.map(function (w) {
        return '<div class="marry-item"><div class="mw-year">' + w.year + '<span>' + w.age + ' 岁</span></div>' +
          '<div class="mw-body"><div class="mw-head"><b>' + w.ganzhi + '</b><span class="mw-score">' + w.score + ' 分</span><em>' + w.grade + '</em></div>' +
          '<p>' + (w.reasons.length ? w.reasons.join('；') : '整体平稳，适合推进') + '</p></div></div>';
      }).join('') : '<p class="rel-empty">未来 12 年没有特别集中的结婚窗口，不代表不能结婚；先把关系经营稳。</p>';
      var avoid = m.avoid.length ? '<p class="rel-note">需留意：' + m.avoid.map(function (y) {
        return '<span class="tag red">' + y.year + ' ' + y.caution.join('、') + '</span>';
      }).join(' ') + '。这些年份更适合先稳定关系，而不是仓促定婚期。</p>' : '';
      marry = '<div class="card section"><h3 class="section-title">结婚时间推荐</h3>' +
        '<p class="rel-note" style="margin-top:0">' + m.summary + '</p>' +
        '<div class="marry-list">' + wins + '</div>' + avoid +
        '<p class="rel-note">' + m.criteria + ' ' + m.note + '</p>' +
        '<div class="disclaimer">' + m.disclaimer + '</div></div>' +
        '<div class="card section"><h3 class="section-title">婚姻状态分析</h3>' +
        '<div class="info-grid four">' +
        '<div class="info-cell"><div class="k">稳定度</div><div class="v">' + m.score + '<span class="unit">分</span></div></div>' +
        '<div class="info-cell"><div class="k">状态</div><div class="v" style="font-size:15px">' + m.grade + '</div></div>' +
        '<div class="info-cell"><div class="k">类型</div><div class="v" style="font-size:15px">' + m.patternTitle + '</div></div>' +
        '<div class="info-cell"><div class="k">配偶星</div><div class="v" style="font-size:15px">' + d.spouseStar.group + ' · ' + d.spouseStar.pct.toFixed(1) + '%</div></div>' +
        '</div>' +
        '<p class="rel-note">' + m.pattern + '</p>' +
        '<div class="two-col">' +
        '<div class="mini-card"><h4>相处优势</h4><ul>' + (m.strengths.length ? m.strengths.map(function (x) { return '<li>' + x + '</li>'; }).join('') : '<li>关系底子不差，重点在经营方式。</li>') + '</ul></div>' +
        '<div class="mini-card"><h4>需要留意</h4><ul>' + (m.risks.length ? m.risks.map(function (x) { return '<li>' + x + '</li>'; }).join('') : '<li>未见明显风险结构，别把小事拖成大事。</li>') + '</ul></div>' +
        '</div>' +
        '<div class="mp-sub">婚姻能不能稳，主要看</div><ol class="cond-list">' + m.conditions.map(function (x) { return '<li>' + x + '</li>'; }).join('') + '</ol>' +
        '<div class="mp-sub">建议</div><ul class="cond-list">' + m.advice.map(function (x) { return '<li>' + x + '</li>'; }).join('') + '</ul>' +
        '<div class="disclaimer">' + m.disclaimer + '</div></div>';
    }
    var info = [
      ['配偶星', d.spouseStar.group + ' · ' + d.spouseStar.pct.toFixed(1) + '%'],
      [c.input.gender === 'male' ? '正财 / 偏财' : '正官 / 七杀', d.spouseStar.zheng.toFixed(1) + '% / ' + d.spouseStar.pian.toFixed(1) + '%'],
      ['夫妻宫（日支）', c.pillars.day.zhi + ' · ' + d.daySS],
      ['夫妻宫状态', d.dayFlags.length ? d.dayFlags.join('、') : '平稳'],
      ['当前流年', c.currentLiunian ? c.currentLiunian.ganzhi + ' · ' + c.currentLiunian.shishen : '—']
    ].map(function (x) {
      return '<div class="info-cell"><div class="k">' + x[0] + '</div><div class="v" style="font-size:14px">' + x[1] + '</div></div>';
    }).join('');
    return domainHead(d, '感情指数', d.score >= 65 ? '#d6b268' : d.score >= 45 ? '#c9a227' : '#c9593f') +
      '<div class="card section"><h3 class="section-title">桃花与正缘</h3>' +
      '<div class="info-grid four">' +
      '<div class="info-cell"><div class="k">桃花</div><div class="v" style="font-size:14px">' + (peach.has ? '有 · ' + peach.count + ' 处' : '不显') + '</div></div>' +
      '<div class="info-cell"><div class="k">位置</div><div class="v" style="font-size:14px">' + (peach.positions.length ? peach.positions.join('、') : '—') + '</div></div>' +
      '<div class="info-cell"><div class="k">类型</div><div class="v" style="font-size:14px">' + peach.type + '</div></div>' +
      '<div class="info-cell"><div class="k">红鸾 / 天喜</div><div class="v" style="font-size:14px">' + (redStars.length ? redStars.join('、') : '未现') + '</div></div>' +
      '</div>' +
      '<p class="rel-note">' + peach.text + '</p>' +
      '<p class="rel-note">' + peach.advice + '</p>' +
      '</div>' +
      '<div class="card section"><h3 class="section-title">正缘画像与夫妻宫</h3><div class="info-grid">' + info + '</div>' +
      '<p class="rel-note">' + BZ.TEXT.domainIntro.love + ' 日支为「' + d.daySS + '」：' + (BZ.TEXT.spouseByShishen[d.daySS] || '') + '</p></div>' +
      marry +
      '<div class="card section"><h3 class="section-title">未来十年感情节点</h3>' + timingList(d.timing, '未来十年未见强烈的配偶星或夫妻宫引动，宜先把生活过稳，再主动扩大社交圈。') +
      '<p class="rel-note">节点看的是“容易发生感情事件的时间窗”，不代表一定结婚或分手；怎么选仍在你。</p></div>' +
      '<div class="card section"><h3 class="section-title">亮点 · 风险 · 建议</h3>' + triCards(d.highlights, d.risks, d.advice) +
      '<p class="disclaimer">感情建议基于命理结构与人际常识，不构成情感操控或决策替代。</p></div>';
  }

  /* ---------------- 财运 ---------------- */
  function panelWealth(c) {
    var w = c.wealth;
    var p = c.stats.groupPct;
    var info = [
      ['财星占比', pctText(p.财)],
      ['食伤占比', pctText(p.食伤)],
      ['比劫占比', pctText(p.比劫)],
      ['财星位置', c.caiPos.length ? c.caiPos.join('、') : '不显'],
      ['财库', c.caiKu || '未现'],
      ['喜用', c.favor.join('、') || '调候']
    ].map(function (x) {
      return '<div class="info-cell"><div class="k">' + x[0] + '</div><div class="v" style="font-size:14px">' + x[1] + '</div></div>';
    }).join('');

    var relevant = c.dayun.list.filter(function (d) {
      return ['正财', '偏财', '食神', '伤官'].indexOf(d.shishen) >= 0;
    }).slice(0, 5);
    var dyHtml = relevant.length ? relevant.map(function (d) {
      return '<span class="rel-item"><span class="k">' + d.ganzhi + '</span><span class="h">' + d.startYear + '–' + d.endYear + ' · ' + d.shishen + ' · ' + d.score + '分</span></span>';
    }).join('') : '<span class="rel-empty">大运未见明显的财星或食伤运，宜以专业与稳健经营为主。</span>';

    return '' +
      '<div class="card section">' +
      '<h3 class="section-title">财运总览</h3>' +
      '<div class="score-row">' +
      ringSVG(w.score, '财运指数', w.score >= 65 ? '#d6b268' : w.score >= 45 ? '#c9a227' : '#c9593f') +
      '<div class="score-text"><div class="grade">' + w.grade + '</div><p>' + (c.strength.pct >= 53 ? '日主偏旺，能担财官，主动开拓的空间较大。' : c.strength.pct <= 46 ? '日主偏弱，求财宜借力，先稳后进。' : '日主中和，财来能担，关键在节奏与纪律。') + '</p></div>' +
      '</div>' +
      '<div class="info-grid" style="margin-top:16px">' + info + '</div>' +
      '<p class="rel-note">' + w.zhengPianText + '</p>' +
      (w.positions.length ? '<div class="rel-list">' + w.positions.map(function (x) {
        return '<span class="rel-item"><span class="k">' + x.palace + '</span><span class="h">' + x.meaning + '之财</span></span>';
      }).join('') + '</div>' : '') +
      classicBlock(w.quote) +
      '</div>' +
      '<div class="card section">' +
      '<h3 class="section-title">财星结构</h3>' +
      '<div class="tri">' +
      '<div class="mini-card"><h4>财运亮点</h4><ul>' + w.highlights.map(function (x) { return '<li>' + x + '</li>'; }).join('') + '</ul></div>' +
      '<div class="mini-card"><h4>需要留意</h4><ul>' + (w.risks.length ? w.risks.map(function (x) { return '<li>' + x + '</li>'; }).join('') : '<li>未见明显破财结构，保持纪律即可。</li>') + '</ul></div>' +
      '<div class="mini-card"><h4>求财建议</h4><ul>' + w.advice.map(function (x) { return '<li>' + x + '</li>'; }).join('') + '</ul></div>' +
      '</div>' +
      classicBlock(BZ.CLASSICS.caiyuan) +
      '</div>' +
      '<div class="card section"><h3 class="section-title">财运节点</h3>' + timelineNodes(c, ['wealth', 'create', 'change'], 6, 'careerText') +
      '<p class="rel-note">财星年不等于一定进钱，要看身强弱与是否接得住；详细拆解在「运势 → 关键年」。</p></div>' +
      '<div class="card section">' +
      '<h3 class="section-title">财运大运 <small>财星 / 食伤运</small></h3>' +
      '<div class="rel-list">' + dyHtml + '</div>' +
      '<p class="rel-note">当前大运：' + (c.currentDayun ? c.currentDayun.ganzhi + '（' + c.currentDayun.shishen + '，' + c.currentDayun.startYear + '–' + c.currentDayun.endYear + '）' : '未起运') + '；当前流年：' + (c.currentLiunian ? c.currentLiunian.ganzhi + '（' + c.currentLiunian.shishen + '，' + c.currentLiunian.score + '分）' : '—') + '。</p>' +
      '<p class="disclaimer">财运评分为规则化参考，用于观察结构倾向，不代表实际收入；投资请咨询持牌专业人士。</p>' +
      '</div>';
  }

  function ringSVG(score, label, color) {
    var r = 48, c = 2 * Math.PI * r;
    var off = c * (1 - clamp(score, 0, 100) / 100);
    return '<div class="ring">' +
      '<svg viewBox="0 0 120 120" width="118" height="118">' +
      '<circle cx="60" cy="60" r="' + r + '" fill="none" stroke="rgba(255,255,255,.08)" stroke-width="7"/>' +
      '<circle cx="60" cy="60" r="' + r + '" fill="none" stroke="' + color + '" stroke-width="7" stroke-linecap="round" stroke-dasharray="' + c + '" stroke-dashoffset="' + off + '"/>' +
      '</svg>' +
      '<div class="ring-val"><b>' + score + '</b><span>' + label + '</span></div>' +
      '</div>';
  }

  /* ---------------- 健康 ---------------- */
  function panelHealth(c) {
    var h = c.health;
    var organs = h.organs.map(function (o) {
      var cls = o.state === '偏旺' ? 'wang' : o.state === '偏弱' ? 'ruo' : '';
      return '<div class="organ-card" style="--oc-glow:' + elColor(o.element) + '22">' +
        '<div class="oc-top"><span class="oc-el ' + wxClass(o.element) + '">' + o.element + '</span><span class="oc-state ' + cls + '">' + o.state + ' · ' + o.pct + '%</span></div>' +
        '<div class="oc-organ">' + o.organ + '</div>' +
        '<div class="oc-note">' + o.note + '</div>' +
        '</div>';
    }).join('');

    return '' +
      '<div class="card section">' +
      '<h3 class="section-title">健康总览</h3>' +
      '<div class="score-row">' +
      ringSVG(h.score, '健康指数', h.score >= 65 ? '#5fb98a' : h.score >= 45 ? '#d6b268' : '#c9593f') +
      '<div class="score-text"><div class="grade">' + h.grade + '</div><p>依据五行分布与冲刑结构做类比评估，重点在“哪一行偏枯、哪一处受冲”，并非疾病诊断。</p></div>' +
      '</div>' +
      '<p class="rel-note">' + h.summary + '</p>' +
      classicBlock(h.quote) +
      '</div>' +
      '<div class="card section">' +
      '<h3 class="section-title">五行与脏腑</h3>' +
      '<div class="organ-grid">' + organs + '</div>' +
      '<p class="rel-note">五行—脏腑对应源自传统藏象学说：木主肝胆、火主心与小肠、土主脾胃、金主肺与大肠、水主肾与膀胱。</p>' +
      '</div>' +
      '<div class="card section">' +
      '<h3 class="section-title">重点留意</h3>' +
      '<div class="two-col">' +
      '<div class="mini-card"><h4>可能偏弱或受冲之处</h4><ul>' + (h.risks.length ? h.risks.map(function (x) { return '<li>' + x + '</li>'; }).join('') : '<li>五行较为均衡，未见突出的受冲结构。</li>') + '</ul></div>' +
      '<div class="mini-card"><h4>养护建议</h4><ul>' + h.advice.map(function (x) { return '<li>' + x + '</li>'; }).join('') + '</ul></div>' +
      '</div>' +
      '<p class="rel-note">' + h.emotion + '</p>' +
      classicBlock(BZ.CLASSICS.huangdi) +
      '<p class="disclaimer">以上内容为传统五行类比的养生参考，不构成医学诊断或治疗建议。如有不适或体检异常，请及时就医并遵医嘱。</p>' +
      '</div>';
  }

  /* ---------------- 大运流年 ---------------- */
  function renderLuckPanel() {
    var panel = $('[data-panel="luck"]');
    if (!panel || !state.chart) return;
    panel.innerHTML = panelLuck(state.chart);
    renderLuckBody();
  }

  function panelLuck() {
    return '<div class="subtabs" id="luckTabs">' +
      '<button type="button" data-lucktab="dayun" class="active">大运</button>' +
      '<button type="button" data-lucktab="key">关键年</button>' +
      '<button type="button" data-lucktab="stage">一生阶段</button>' +
      '</div><div id="luckBody"></div>';
  }

  function renderLuckBody() {
    var body = $('#luckBody');
    if (!body || !state.chart) return;
    var map = { dayun: luckDayun, key: luckKey, stage: luckStages };
    body.innerHTML = (map[state.luckTab] || luckDayun)(state.chart);
    enhanceTerms(body);
    $$('#luckTabs button').forEach(function (b) { b.classList.toggle('active', b.getAttribute('data-lucktab') === state.luckTab); });
  }

  function luckKey(c) {
    var t = c.timeline || { key: [] };
    if (!t.key || !t.key.length) return '<div class="card section"><p class="rel-empty">暂未推演出明显的关键年份。</p></div>';
    var cards = t.key.map(function (y) {
      var tags = y.flags.map(function (f) {
        var cls = f.tone === 'warn' ? 'tag red' : f.tone === 'change' ? 'tag gold' : 'tag green';
        return '<span class="' + cls + '">' + f.label + '</span>';
      }).join('');
      var open = c.currentLiunian && y.year >= c.currentLiunian.year;
      var detail = '';
      if (y.structureText || y.spouseText || y.careerText || y.advice) {
        detail = '<details class="key-detail"' + (open ? ' open' : '') + '><summary>详细分析</summary>' +
          (y.structureText ? '<div class="ky-sec"><b>流年结构</b><p>' + y.structureText + '</p></div>' : '') +
          (y.spouseText ? '<div class="ky-sec"><b>夫妻宫 · 桃花 · 感情</b><p>' + y.spouseText + '</p></div>' : '') +
          (y.careerText ? '<div class="ky-sec"><b>事业 · 财运 · 学习</b><p>' + y.careerText + '</p></div>' : '') +
          (y.advice ? '<div class="ky-sec"><b>怎么做</b><ul>' + y.advice.map(function (x) { return '<li>' + x + '</li>'; }).join('') + '</ul></div>' : '') +
          '</details>';
      }
      return '<div class="key-item' + (y.current ? ' current' : '') + '">' +
        '<div class="ki-year">' + y.year + '<span>' + y.age + ' 岁</span></div>' +
        '<div class="ki-gz">' + y.ganzhi + '</div>' +
        '<div class="ki-body"><div class="chips">' + tags + '</div><p>' + y.note + '</p>' + detail + '</div>' +
        '</div>';
    }).join('');
    return '<div class="card section">' +
      '<h3 class="section-title">关键年份 <small>' + t.key.length + ' 个节点</small></h3>' +
      '<p class="rel-note" style="margin-top:0">当前：' + c.currentLiunian.year + ' ' + c.currentLiunian.ganzhi + ' · ' + c.currentLiunian.shishen + ' · ' + c.currentLiunian.score + ' 分（' + (c.currentLiunian.score >= 65 ? '顺势' : c.currentLiunian.score >= 50 ? '平稳' : '宜守') + '）。</p>' +
      '<p class="rel-note">按换大运、冲合夫妻宫/月柱、配偶星、财官印等信号筛出的“较容易有动静”的年份，不是确定预言。</p>' +
      classicBlock(BZ.CLASSICS.hezhi) +
      '<div class="key-list">' + cards + '</div>' +
      '<p class="rel-note">看到节点，提前准备；没看到节点，也可以主动创造。</p>' +
      '<div class="disclaimer">不预测生死，不替代医疗、法律或投资建议。</div>' +
      '</div>';
  }

  function luckStages(c) {
    var t = c.timeline;
    var stages = (t && t.stages) || [];
    return '<div class="card section">' +
      '<h3 class="section-title">一生阶段 <small>按大运粗分</small></h3>' +
      '<p class="rel-note" style="margin-top:0">一生不是一条直线，而是几段不同的“主题”。这里只看大运的主旋律，不细断具体事件。</p>' +
      '<div class="stage-list">' + stages.map(function (s) {
        var cur = c.currentLiunian && c.currentLiunian.age >= s.min && c.currentLiunian.age <= s.max;
        return '<div class="stage-card' + (cur ? ' current' : '') + '"><div class="st-top"><b>' + s.title + '</b><span>' + s.range + '</span></div>' +
          '<div class="st-theme">' + s.theme + '</div>' +
          '<div class="st-dayun">' + s.dayun + '</div>' +
          '<p>' + s.text + '</p></div>';
      }).join('') + '</div>' +
      '<div class="disclaimer">阶段推演是传统命理的粗线条参考，真正的人生由选择、环境与行动决定。</div>' +
      '</div>';
  }

  function luckDayun(c) {
    var list = c.dayun.list;
    if (!list.length) return '<div class="card section"><p class="rel-empty">暂未计算大运。</p></div>';
    var idx = clamp(state.dayunIdx, 0, list.length - 1);
    var d = list[idx];
    if (state.selectedLn == null) {
      var cur = d.liunian.filter(function (n) { return n.current; })[0];
      state.selectedLn = cur ? cur.year : d.liunian[0].year;
    }

    var cards = list.map(function (x, i) {
      return '<div class="dayun-card ' + (i === idx ? 'active' : '') + '" data-dayun="' + i + '" role="button" tabindex="0" aria-pressed="' + (i === idx) + '">' +
        '<div class="dc-gz"><span class="' + wxClass(BZ.GAN_ELEMENT[x.gan]) + '">' + x.gan + '</span><span class="' + wxClass(BZ.ZHI_ELEMENT[x.zhi]) + '">' + x.zhi + '</span></div>' +
        '<div class="dc-ss">' + x.shishen + '</div>' +
        '<div class="dc-age">' + x.startAge + '–' + x.endAge + ' 岁</div>' +
        '<div class="dc-year">' + x.startYear + '–' + x.endYear + (x.current ? ' · 当前' : '') + '</div>' +
        '<div class="dc-score ' + (x.score < 50 ? 'low' : '') + '"><i style="width:' + x.score + '%"></i></div>' +
        '</div>';
    }).join('');

    var rows = d.liunian.map(function (n) {
      var flag = n.current ? ' · 今' : n.chongDay ? ' · 冲日' : n.heDay ? ' · 合日' : '';
      return '<tr data-ln="' + n.year + '" class="' + (n.current ? 'current' : '') + '">' +
        '<td>' + n.year + flag + '</td>' +
        '<td>' + n.age + '</td>' +
        '<td><span class="' + wxClass(BZ.GAN_ELEMENT[n.ganzhi[0]]) + '">' + n.ganzhi[0] + '</span><span class="' + wxClass(BZ.ZHI_ELEMENT[n.ganzhi[1]]) + '">' + n.ganzhi[1] + '</span></td>' +
        '<td>' + n.shishen + '</td>' +
        '<td><span class="mini-bar"><i style="width:' + n.score + '%"></i></span> <span style="font-size:11px;color:var(--muted)">' + n.score + '</span></td>' +
        '</tr>';
    }).join('');

    return '' +
      '<div class="card section">' +
      '<h3 class="section-title">大运排布 <small>' + (c.dayun.forward ? '阳男阴女顺排' : '阴男阳女逆排') + '</small></h3>' +
      '<p class="rel-note" style="margin-top:0">起运：' + c.dayun.startSolar + '（虚岁 ' + c.dayun.startAge + ' 岁起运）</p>' +
      '<div class="dayun-scroll">' + cards + '</div>' +
      '<p class="rel-note">点击任一大运，查看其十年流年。</p>' +
      '</div>' +
      '<div class="card section">' +
      '<h3 class="section-title">' + d.ganzhi + ' 大运 <small>' + d.startYear + '–' + d.endYear + ' · ' + d.startAge + '–' + d.endAge + ' 岁</small></h3>' +
      '<div class="chips" style="margin-bottom:12px">' +
      '<span class="chip gold">大运十神 ' + d.shishen + '</span>' +
      '<span class="chip">运势评分 ' + d.score + '</span>' +
      '<span class="chip">' + (d.score >= 65 ? '顺势' : d.score >= 50 ? '平稳' : '宜守') + '</span>' +
      '</div>' +
      '<div style="overflow-x:auto"><table class="ln-table"><thead><tr><th>流年</th><th>年龄</th><th>干支</th><th>十神</th><th>评分</th></tr></thead><tbody>' + rows + '</tbody></table></div>' +
      '<div class="ln-detail" id="lnDetail">' + lnDetailHTML(c, d) + '</div>' +
      '</div>';
  }

  function lnDetailHTML(c, d) {
    var n = d.liunian.filter(function (x) { return x.year === state.selectedLn; })[0];
    if (!n) return '点击上方流年查看详情。';
    var zhiSS = BZ.ZHI_HIDE[n.ganzhi[1]] ? E.shishen(c.dayGan, BZ.ZHI_HIDE[n.ganzhi[1]][0]) : '';
    var txt = '流年天干' + n.ganzhi[0] + '为日主之「' + n.shishen + '」，地支' + n.ganzhi[1] + '本气为「' + zhiSS + '」。';
    if (n.chongDay) txt += ' 本年地支冲日支，主变动与调整，感情、住所或工作环境易有变化。';
    if (n.heDay) txt += ' 本年地支合日支，主合作、牵绊与关系靠近。';
    if (n.current) txt += ' 此为当前流年。';
    return '<b>' + n.year + ' ' + n.ganzhi + '</b> · ' + n.shishen + ' · 评分 ' + n.score + '<br>' + txt;
  }

  function updateLnDetail() {
    var box = $('#lnDetail');
    if (!box || !state.chart) return;
    var d = state.chart.dayun.list[state.dayunIdx];
    if (!d) return;
    box.innerHTML = lnDetailHTML(state.chart, d);
    enhanceTerms(box);
  }

  /* ---------------- 先看这里 / 调整建议 ---------------- */
  function panelStart(c) {
    var q = c.quick;
    var p = c.personality;
    var scores = q.scores.map(function (s) {
      return '<button class="score-item" type="button" data-goto="' + s.key + '">' +
        '<span class="si-label">' + s.label + '</span>' +
        '<b class="si-score">' + s.score + '</b>' +
        '<span class="si-grade">' + s.grade + '</span></button>';
    }).join('');
    return '' +
      '<div class="card section hero-summary">' +
      '<div class="eyebrow">' + c.geju + ' · ' + c.strength.label + ' · 喜用 ' + (c.favor.join('、') || '调候') + '</div>' +
      '<h2 class="hero-title">' + q.headline + '</h2>' +
      '<p class="hero-lede">' + q.you + '</p>' +
      '<p class="quick-motto">“' + q.motto + '”</p>' +
      '</div>' +
      '<div class="three-grid">' +
      '<div class="insight"><span>你的优势</span><p>' + p.strengths.join('、') + '。</p></div>' +
      '<div class="insight"><span>现在最值得做</span><p>' + q.now + '</p></div>' +
      '<div class="insight"><span>最该避的坑</span><p>' + q.avoid + '</p></div>' +
      '</div>' +
      '<div class="card section">' +
      '<div class="scores-row">' + scores + '</div>' +
      '<p class="rel-note">五个方面只表示结构倾向，不是命运判决；点一项看依据。</p>' +
      '</div>' +
      '<div class="duo-links">' +
      '<button class="duo-link" type="button" data-goto="family"><span>家庭</span><b>' + c.family.grade + '</b><p>' + c.family.lead + '</p><em>看家庭解读 →</em></button>' +
      '<button class="duo-link" type="button" data-goto="love"><span>感情</span><b>' + c.love.grade + '</b><p>' + c.love.lead + '</p><em>看桃花与正缘 →</em></button>' +
      '</div>' +
      '<div class="cta-row">' +
      '<button class="btn primary" type="button" data-goto="plan">看 30 天建议</button>' +
      '<button class="btn" type="button" data-speak>🔊 朗读</button>' +
      '<button class="btn ghost" type="button" data-goto="chart">看完整命盘</button>' +
      '</div>' +
      '<p class="rel-note" style="text-align:center;margin-top:10px">看不懂“伤官格、身弱、喜用”？点右上角「帮助」查人话术语表。</p>' +
      '<details class="card section">' +
      '<summary class="details-summary">性格优势、需要觉察与详细结论</summary>' +
      '<div class="two-col" style="margin-top:14px">' +
      '<div class="mini-card"><h4>天然优势</h4><ul>' + p.strengths.map(function (x) { return '<li>' + x + '</li>'; }).join('') + '</ul></div>' +
      '<div class="mini-card"><h4>需要觉察</h4><ul>' + p.weaknesses.map(function (x) { return '<li>' + x + '</li>'; }).join('') + '</ul></div>' +
      '</div>' +
      '<p class="rel-note">' + p.strengthText + '</p>' +
      '<ul class="summary-list">' + c.summary.map(function (s) { return '<li>' + s + '</li>'; }).join('') + '</ul>' +
      '<div class="disclaimer">' + BZ.TEXT.disclaimer + '</div>' +
      '</details>';
  }

  function panelPlan(c) {
    var plan = c.plan;
    var key = 'xuanji.plan.' + c.key;
    var done = storeGet(key, []);
    if (!Array.isArray(done)) done = [];

    var actions = plan.actions.map(function (a, i) {
      return '<li><span class="action-num">' + (i + 1) + '</span><div><b>' + a.from + '</b><p>' + a.text + '</p></div></li>';
    }).join('');

    var weeks = plan.weeks.map(function (w) {
      var tasks = w.tasks.map(function (t) {
        var checked = done.indexOf(t.id) >= 0;
        return '<label class="task' + (checked ? ' done' : '') + '"><input type="checkbox" class="task-check" data-task="' + t.id + '"' + (checked ? ' checked' : '') + '><span>' + t.text + '</span></label>';
      }).join('');
      return '<div class="week-card"><div class="week-head"><b>' + w.title + '</b><span>' + w.theme + '</span></div>' + tasks + '</div>';
    }).join('');

    var years = plan.years.map(function (y) {
      return '<div class="year-card"><div class="yc-top"><span class="yc-year">' + y.year + '</span><span class="yc-gz">' + y.ganzhi + '</span><span class="yc-score">' + y.score + '</span></div>' +
        '<div class="yc-label">' + y.label + '</div><p>' + y.advice + '</p></div>';
    }).join('');

    var env = plan.env;
    var m = c.mangpai;
    var mp = '';
    if (m) {
      mp = '<div class="card section mangpai">' +
        '<div class="eyebrow">盲派视角 · 现代适配</div>' +
        '<h2 class="mp-title">你靠什么“做功”</h2>' +
        '<p class="mp-lead">' + m.summary + '</p>' +
        '<div class="info-grid four">' +
        '<div class="info-cell"><div class="k">做功方式</div><div class="v" style="font-size:13px">' + m.workStyle + '</div></div>' +
        '<div class="info-cell"><div class="k">资源位置</div><div class="v" style="font-size:13px">' + m.sideLabel + '</div></div>' +
        '<div class="info-cell"><div class="k">财官虚实</div><div class="v" style="font-size:13px">' + m.solid + '</div></div>' +
        '<div class="info-cell"><div class="k">喜用环境</div><div class="v" style="font-size:13px">' + m.env + '</div></div>' +
        '</div>' +
        '<p class="rel-note">' + m.mainText + '</p>' +
        '<div class="mp-sub">现代环境怎么用</div>' +
        '<div class="two-col">' + m.modern.map(function (x) {
          return '<div class="mini-card"><h4>' + x.area + '</h4><p>' + x.fit + '</p><p class="muted">少做：' + x.avoid + '</p></div>';
        }).join('') + '</div>' +
        '<div class="mp-sub">需要改的地方</div>' +
        '<ol class="mp-changes">' + m.changes.map(function (x, i) {
          return '<li><b>' + (i + 1) + '. ' + x.title + '</b><p class="mp-why">' + x.why + '</p>' +
            '<p class="mp-action">怎么做：' + x.action + '</p><p class="mp-avoid">别做：' + x.avoid + '</p></li>';
        }).join('') + '</ol>' +
        '<div class="disclaimer">' + m.disclaimer + '</div>' +
        '</div>';
    }
    return mp + '' +
      '<div class="card section quick-card">' +
      '<div class="quick-kicker">可以马上做的事</div>' +
      '<h2 class="quick-headline">先做这三件，别贪多</h2>' +
      '<ol class="action-list">' + actions + '</ol>' +
      '<p class="rel-note">' + plan.motto + '</p>' +
      classicBlock(BZ.CLASSICS.liaofan) +
      '</div>' +
      '<div class="card section">' +
      '<h3 class="section-title">30 天调整计划 <small>可勾选，记录只存本机</small></h3>' +
      '<p class="rel-note" style="margin-top:0">不用一次全做，每周挑 2–3 条完成就算赢。勾选状态会自动保存。</p>' +
      '<div class="week-list">' + weeks + '</div>' +
      '<div class="quick-actions"><button class="btn ghost small" type="button" data-reset-plan>清空勾选</button></div>' +
      '</div>' +
      '<div class="card section">' +
      '<h3 class="section-title">环境提醒 <small>是提醒物，不是魔法</small></h3>' +
      '<div class="env-card">' +
      '<div class="env-el ' + wxClass(plan.envElement) + '">' + plan.envElement + '</div>' +
      '<div class="env-rows">' +
      '<div><b>颜色</b><span>' + env.colors + '</span></div>' +
      '<div><b>方位</b><span>' + env.direction + '</span></div>' +
      '<div><b>常去</b><span>' + env.places + '</span></div>' +
      '<div><b>小动作</b><span>' + env.micro + '</span></div>' +
      '</div></div>' +
      '<p class="rel-note">这些只是把“喜用五行”变成日常提醒：看到蓝色想到冷静，走到绿地想到放松。真正改变生活的，还是你的作息、选择和行动。</p>' +
      '</div>' +
      '<div class="card section">' +
      '<h3 class="section-title">接下来三年怎么走</h3>' +
      '<div class="year-grid">' + years + '</div>' +
      '<p class="rel-note">“顺势推进”也别 all in，“宜守调整”也不是躺平；把它当成节奏提示。</p>' +
      '</div>' +
      '<div class="card section">' +
      '<h3 class="section-title">少做清单</h3>' +
      '<ul class="avoid-list">' + plan.avoid.map(function (a) { return '<li><b>' + a.from + '</b><span>' + a.text + '</span></li>'; }).join('') + '</ul>' +
      '<div class="disclaimer">调整建议基于命理结构与常识，不保证结果；涉及医疗、投资、法律，请找持牌专业人士。</div>' +
      '<p class="rel-note">本报告引用：《滴天髓》《三命通会》《渊海子平》《子平真诠》《神峰通考》《尚书·洪范》《黄帝内经》《了凡四训》。</p>' +
      '</div>';
  }

  function speakQuick() {
    if (!('speechSynthesis' in window)) { toast('当前浏览器不支持朗读'); return; }
    if (window.speechSynthesis.speaking) { window.speechSynthesis.cancel(); return; }
    var q = state.chart.quick;
    var text = q.headline + '。' + q.you + '。现在最值得做：' + q.now + '。最需要避的坑：' + q.avoid + '。';
    var u = new SpeechSynthesisUtterance(text);
    u.lang = 'zh-CN';
    u.rate = 0.95;
    window.speechSynthesis.speak(u);
  }

  var TERM_KEYS = null;
  var TERM_RE = null;

  function initTerms() {
    if (TERM_KEYS) return;
    TERM_KEYS = Object.keys(BZ.TERM_INDEX || {}).sort(function (a, b) { return b.length - a.length; });
    var escaped = TERM_KEYS.map(function (t) { return t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); });
    TERM_RE = new RegExp('(' + escaped.join('|') + ')', 'g');
  }

  function enhanceTerms(root) {
    initTerms();
    if (!root || !TERM_RE) return;
    var walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null, false);
    var nodes = [], n;
    while ((n = walker.nextNode())) {
      var p = n.parentNode;
      if (!p) continue;
      if (/^(SCRIPT|STYLE|TEXTAREA|INPUT|CODE|PRE)$/.test(p.nodeName)) continue;
      if (p.closest && p.closest('button,a,summary,label,.term-inline,.chip,.tag,.dayun-card,.score-card,.pillar-chip,.tabs,.subtabs')) continue;
      if (!n.nodeValue || !n.nodeValue.trim()) continue;
      nodes.push(n);
    }
    nodes.forEach(function (node) {
      var text = node.nodeValue;
      TERM_RE.lastIndex = 0;
      if (!TERM_RE.test(text)) return;
      TERM_RE.lastIndex = 0;
      var frag = document.createDocumentFragment();
      var last = 0, m;
      while ((m = TERM_RE.exec(text))) {
        if (m.index > last) frag.appendChild(document.createTextNode(text.slice(last, m.index)));
        var entry = BZ.TERM_INDEX[m[1]];
        var span = document.createElement('span');
        span.className = 'term-inline';
        span.setAttribute('data-term', entry.term);
        span.setAttribute('role', 'button');
        span.setAttribute('tabindex', '0');
        span.textContent = m[1];
        frag.appendChild(span);
        last = m.index + m[1].length;
      }
      if (last < text.length) frag.appendChild(document.createTextNode(text.slice(last)));
      node.parentNode.replaceChild(frag, node);
    });
  }

  function openTerm(key) {
    var e = BZ.TERM_INDEX[key];
    if (!e) return;
    $('#termTitle').textContent = e.term;
    $('#termBody').innerHTML = '<p class="term-plain">' + e.plain + '</p>' +
      (e.detail ? '<p class="term-detail">' + e.detail + '</p>' : '') +
      (e.classic ? classicBlock(e.classic) : '') +
      '<button class="btn small" type="button" data-term-more>查看全部术语</button>';
    $('#termModal').classList.remove('hidden');
  }
  function closeTerm() { $('#termModal').classList.add('hidden'); }

  function renderGlossary(filter) {
    var list = (BZ.GLOSSARY || []).filter(function (g) {
      if (!filter) return true;
      return (g.term + g.plain).indexOf(filter) >= 0;
    });
    $('#glossList').innerHTML = list.length ? list.map(function (g) {
      return '<div class="gloss-item"><b>' + g.term + '</b><p>' + g.plain + '</p></div>';
    }).join('') : '<div class="empty-history">没找到这个词，换个说法试试</div>';
  }

  function openGlossary() {
    renderGlossary('');
    $('#glossSearch').value = '';
    $('#glossaryModal').classList.remove('hidden');
    setTimeout(function () { $('#glossSearch').focus(); }, 50);
  }
  function closeGlossary() { $('#glossaryModal').classList.add('hidden'); }

  function openGuide() { $('#guideModal').classList.remove('hidden'); }
  function closeGuide() {
    $('#guideModal').classList.add('hidden');
    storeSet('xuanji.guided', true);
  }


  /* ---------------- 标签页 & 事件 ---------------- */
  function switchTab(name, scroll) {
    if (name && LIFE_TABS.some(function (t) { return t[0] === name; })) {
      state.lifeTab = name;
      name = 'life';
    }
    if (!name || !$('[data-panel="' + name + '"]')) name = 'start';
    if (name !== 'relations') stopWx(true);
    state.tab = name;
    $$('#tabs button').forEach(function (b) { b.classList.toggle('active', b.dataset.tab === name); });
    $$('.tab-panel').forEach(function (p) { p.classList.toggle('active', p.dataset.panel === name); });
    if (name === 'life') renderLifeBody();
    if (name === 'relations' && state.relTab === 'anim' && !state.wxAutoPlayed && $('#relBody')) {
      state.wxAutoPlayed = true;
      setTimeout(function () { playWx('sheng'); }, 450);
    }
    if (scroll) window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function bindTabs() {
    $('#tabs').addEventListener('click', function (e) {
      var b = e.target.closest('button[data-tab]');
      if (b) switchTab(b.dataset.tab, false);
    });
  }

  function bindPanelClicks() {
    $('#panels').addEventListener('click', function (e) {
      var term = e.target.closest('.term-inline');
      if (term) { openTerm(term.getAttribute('data-term')); return; }
      var go = e.target.closest('[data-goto]');
      if (go) {
        var target = go.getAttribute('data-goto');
        if (LIFE_TABS.some(function (t) { return t[0] === target; })) {
          state.lifeTab = target;
          switchTab('life', true);
        } else {
          switchTab(target, true);
        }
        return;
      }
      var lifeTab = e.target.closest('[data-lifetab]');
      if (lifeTab) { state.lifeTab = lifeTab.getAttribute('data-lifetab'); renderLifeBody(); return; }
      var relTab = e.target.closest('[data-reltab]');
      if (relTab) {
        state.relTab = relTab.getAttribute('data-reltab');
        renderRelBody();
        return;
      }
      var luckTab = e.target.closest('[data-lucktab]');
      if (luckTab) {
        state.luckTab = luckTab.getAttribute('data-lucktab');
        renderLuckBody();
        return;
      }
      if (e.target.closest('[data-speak]')) { speakQuick(); return; }
      if (e.target.closest('[data-reset-plan]')) {
        if (!state.chart) return;
        storeSet('xuanji.plan.' + state.chart.key, []);
        $('[data-panel="plan"]').innerHTML = panelPlan(state.chart);
        enhanceTerms($('[data-panel="plan"]'));
        toast('已清空勾选');
        return;
      }
      var play = e.target.closest('[data-wx-play]');
      if (play) { playWx(play.getAttribute('data-wx-play')); return; }
      if (e.target.closest('[data-wx-stop]')) { stopWx(false); return; }
      var node = e.target.closest('[data-wx-node]');
      if (node) { focusWx(node.getAttribute('data-wx-node')); return; }
      var card = e.target.closest('[data-dayun]');
      if (card) {
        state.dayunIdx = +card.dataset.dayun;
        state.selectedLn = null;
        renderLuckBody();
        updateLnDetail();
        return;
      }
      var row = e.target.closest('tr[data-ln]');
      if (row) {
        state.selectedLn = +row.dataset.ln;
        updateLnDetail();
      }
    });
    $('#panels').addEventListener('change', function (e) {
      var cb = e.target.closest('.task-check');
      if (!cb || !state.chart) return;
      var key = 'xuanji.plan.' + state.chart.key;
      var done = storeGet(key, []);
      if (!Array.isArray(done)) done = [];
      var id = cb.getAttribute('data-task');
      if (cb.checked && done.indexOf(id) < 0) done.push(id);
      if (!cb.checked) done = done.filter(function (x) { return x !== id; });
      storeSet(key, done);
      var label = cb.closest('.task');
      if (label) label.classList.toggle('done', cb.checked);
    });
    $('#panels').addEventListener('keydown', function (e) {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      var term = e.target.closest('.term-inline');
      if (term) { e.preventDefault(); openTerm(term.getAttribute('data-term')); return; }
      var node = e.target.closest('[data-wx-node]');
      if (node) { e.preventDefault(); focusWx(node.getAttribute('data-wx-node')); return; }
      var card = e.target.closest('[data-dayun]');
      if (card) { e.preventDefault(); card.click(); }
    });
  }

  function bindActions() {
    $('#btn-back').addEventListener('click', function () {
      $('#view-result').classList.add('hidden');
      $('#view-input').classList.remove('hidden');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
    $('#btn-save').addEventListener('click', function () {
      if (!state.chart) return;
      saveHistory(state.chart);
      toast('已保存命例');
    });
    $('#btn-copy').addEventListener('click', copySummary);
    $('#btn-print').addEventListener('click', function () { window.print(); });
    window.addEventListener('beforeprint', preparePrint);
    window.addEventListener('afterprint', restorePrint);
    $('#btn-theme').addEventListener('click', toggleTheme);
    $('#btn-history').addEventListener('click', openHistory);
    $('#btn-help').addEventListener('click', openGuide);
    $('#btn-close-guide').addEventListener('click', closeGuide);
    $('#btn-guide-glossary').addEventListener('click', function () { closeGuide(); openGlossary(); });
    $('#btn-guide-start').addEventListener('click', function () {
      closeGuide();
      if (state.chart) { switchTab('start', true); return; }
      window.scrollTo({ top: 0, behavior: 'smooth' });
      setTimeout(function () { var n = $('#f-name'); if (n) n.focus(); }, 300);
    });
    $('#btn-close-glossary').addEventListener('click', closeGlossary);
    $('#btn-close-term').addEventListener('click', closeTerm);
    $('#termModal').addEventListener('click', function (e) { if (e.target === $('#termModal')) closeTerm(); });
    $('#termBody').addEventListener('click', function (e) {
      if (e.target.closest('[data-term-more]')) { closeTerm(); openGlossary(); }
    });
    $('#glossSearch').addEventListener('input', function () { renderGlossary(this.value.trim()); });
    $('#glossaryModal').addEventListener('click', function (e) { if (e.target === $('#glossaryModal')) closeGlossary(); });
    $('#guideModal').addEventListener('click', function (e) { if (e.target === $('#guideModal')) closeGuide(); });
    $('#btn-close-history').addEventListener('click', closeHistory);
    $('#historyModal').addEventListener('click', function (e) {
      if (e.target === $('#historyModal')) closeHistory();
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') { closeHistory(); closeGlossary(); closeTerm(); closeGuide(); }
    });
    $('#historyList').addEventListener('click', function (e) {
      var load = e.target.closest('[data-load]');
      if (load) {
        var item = state.history.filter(function (h) { return String(h.id) === load.dataset.load; })[0];
        if (item) {
          closeHistory();
          fillForm(item.input);
          compute();
        }
        return;
      }
      var del = e.target.closest('[data-del]');
      if (del) {
        state.history = state.history.filter(function (h) { return String(h.id) !== del.dataset.del; });
        storeSet(LS.history, state.history);
        renderHistory();
      }
    });
  }

  /* ---------------- PWA 安装 ---------------- */
  function setupManifest() {
    if (!/^https?:$/.test(location.protocol)) return;
    var link = document.createElement('link');
    link.rel = 'manifest';
    link.href = './manifest.webmanifest';
    document.head.appendChild(link);
  }

  function setupInstall() {
    var ua = navigator.userAgent;
    var isIOS = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    var isSafari = /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS|MicroMessenger|QQ\//.test(ua);
    var standalone = window.navigator.standalone === true || (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches);
    var btn = $('#btn-install');

    if (isIOS && !standalone && btn) {
      btn.classList.remove('hidden');
      btn.textContent = '安装';
    }

    window.addEventListener('beforeinstallprompt', function (e) {
      e.preventDefault();
      installPrompt = e;
      if (btn) {
        btn.classList.remove('hidden');
        btn.textContent = '安装';
      }
    });

    if (btn) {
      btn.addEventListener('click', function () {
        if (isIOS && !installPrompt) {
          toast(isSafari ? '点 Safari 底部“分享”按钮 → 添加到主屏幕' : 'iPhone 请先用 Safari 打开本页，再添加到主屏幕');
          return;
        }
        if (!installPrompt) {
          toast('请使用浏览器菜单“添加到主屏幕”');
          return;
        }
        installPrompt.prompt();
        installPrompt.userChoice.then(function () {
          installPrompt = null;
          btn.classList.add('hidden');
        });
      });
    }
    window.addEventListener('appinstalled', function () {
      if (btn) btn.classList.add('hidden');
      toast('已安装，可离线使用');
    });
  }

  /* ---------------- 主题 & 历史 ---------------- */
  function restoreTheme() {
    var theme = storeGet(LS.theme, 'dark');
    if (theme === 'light') document.body.classList.add('light');
    $('#btn-theme').textContent = theme === 'light' ? '夜间' : '日间';
  }
  function toggleTheme() {
    var light = !document.body.classList.contains('light');
    document.body.classList.toggle('light', light);
    storeSet(LS.theme, light ? 'light' : 'dark');
    $('#btn-theme').textContent = light ? '夜间' : '日间';
  }

  function restoreLast() {
    var last = storeGet(LS.last, null);
    if (last) {
      try { fillForm(last); } catch (e) { /* 忽略损坏的缓存 */ }
    }
    state.history = storeGet(LS.history, []);
    if (!Array.isArray(state.history)) state.history = [];
  }

  function openHistory() {
    renderHistory();
    $('#historyModal').classList.remove('hidden');
  }
  function closeHistory() { $('#historyModal').classList.add('hidden'); }

  function renderHistory() {
    var box = $('#historyList');
    if (!state.history.length) {
      box.innerHTML = '<div class="empty-history">还没有保存的命例<br>排盘后点击“保存命例”即可保留</div>';
      return;
    }
    box.innerHTML = state.history.map(function (item) {
      return '<div class="history-item">' +
        '<div class="hi-main">' +
        '<div class="hi-name">' + esc(item.name || '未命名') + ' <span class="hi-gz">' + esc(item.bazi || '') + '</span></div>' +
        '<div class="hi-sub">' + esc(item.birth || '') + '</div>' +
        '</div>' +
        '<div style="display:flex;gap:6px;flex:none">' +
        '<button class="btn small" type="button" data-load="' + item.id + '">查看</button>' +
        '<button class="btn small danger" type="button" data-del="' + item.id + '">删除</button>' +
        '</div>' +
        '</div>';
    }).join('');
  }

  function saveHistory(c) {
    var signature = JSON.stringify([c.input]);
    var item = {
      id: Date.now(),
      name: c.input.name || '未命名',
      birth: birthText(c) + ' ' + (c.input.gender === 'female' ? '女' : '男'),
      bazi: c.order.map(function (k) { return c.pillars[k].gan + c.pillars[k].zhi; }).join(' '),
      input: c.input,
      signature: signature
    };
    state.history = state.history.filter(function (h) { return h.signature !== signature; });
    state.history.unshift(item);
    if (state.history.length > 15) state.history = state.history.slice(0, 15);
    storeSet(LS.history, state.history);
  }

  /* ---------------- 导出 ---------------- */
  function copySummary() {
    var c = state.chart;
    if (!c) return;
    var text = [
      '玄机八字 · ' + (c.input.name || '未命名'),
      birthText(c) + ' ' + (c.input.gender === 'female' ? '女' : '男'),
      c.order.map(function (k) { return c.pillars[k].name + c.pillars[k].gan + c.pillars[k].zhi; }).join('  '),
      '日主：' + c.dayGan + '（' + c.dayElement + '） · ' + c.strength.label + ' · ' + c.geju,
      '喜用：' + (c.favor.join('、') || '调候') + '；忌：' + (c.avoid.join('、') || '不明显'),
      '财运：' + c.wealth.grade + '（' + c.wealth.score + '）',
      '健康：' + c.health.grade + '（' + c.health.score + '）',
      '大运：' + (c.currentDayun ? c.currentDayun.ganzhi : '—') + '；流年：' + (c.currentLiunian ? c.currentLiunian.ganzhi : '—'),
      '—— 传统文化研究与娱乐参考，非医疗或投资建议'
    ].join('\n');
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { toast('摘要已复制'); }, function () { fallbackCopy(text); });
    } else {
      fallbackCopy(text);
    }
  }
  function fallbackCopy(text) {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); toast('摘要已复制'); } catch (e) { toast('复制失败，请手动选择文本'); }
    ta.remove();
  }

  /* ---------------- 启动 ---------------- */
  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('./sw.js').catch(function () { /* 离线或非安全上下文时忽略 */ });
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
