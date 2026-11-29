/* 玄机八字 · 排盘与分析引擎
 * 依赖：lunar.js（公历/农历/节气/八字/大运）
 * 本文件只做纯计算与规则化解读，不依赖 DOM，可在 Node 中测试。
 */
(function (root) {
  'use strict';
  var BZ = root.BZ;
  var GAN = BZ.GAN, ZHI = BZ.ZHI;
  var STEM_W = { year: 1, month: 1.2, day: 1, time: 1 };
  var BRANCH_W = { year: 1, month: 2.2, day: 1.4, time: 1.2 };
  var PILLAR_NAME = { year: '年柱', month: '月柱', day: '日柱', time: '时柱' };
  var PILLAR_SHORT = { year: '年', month: '月', day: '日', time: '时' };
  var SS_GROUPS = {
    比劫: ['比肩', '劫财'],
    食伤: ['食神', '伤官'],
    财: ['正财', '偏财'],
    官杀: ['正官', '七杀'],
    印: ['正印', '偏印']
  };
  var GEJU_TEXT = {
    正官格: '月令正官，重规范与名望，宜在组织中稳步晋升，忌因循。',
    七杀格: '月令七杀，压力与魄力并存，能在竞争中出头，需有制度与边界。',
    正财格: '月令正财，务实守成，宜稳定经营与长期积累。',
    偏财格: '月令偏财，机会与流动并重，善经营人脉，忌贪多。',
    食神格: '月令食神，温和有才，宜以技艺、内容与服务生财。',
    伤官格: '月令伤官，才华外露，宜专业立身，需防口舌与规则摩擦。',
    正印格: '月令正印，重学识与名誉，易得贵人提携，宜稳中求进。',
    偏印格: '月令偏印，思维独特，宜深耕冷门专业，忌孤僻。',
    建禄格: '月令为禄，自立自强，宜靠自身本事立身，忌依赖。',
    月劫格: '月令为劫，竞争与分夺之意较强，宜合作中明确边界，靠专业立足。',
    阳刃格: '月令为刃，刚强果决，能扛压亦易冲动，宜以柔济刚。'
  };

  /* ---------------- 基础工具 ---------------- */
  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
  function pct(part, total) { return total ? (part / total) * 100 : 0; }
  function ganElement(g) { return BZ.GAN_ELEMENT[g]; }
  function zhiElement(z) { return BZ.ZHI_ELEMENT[z]; }
  function ganYY(g) { return BZ.GAN_YINYANG[g]; }
  function isYangGan(g) { return ganYY(g) === '阳'; }

  function shishen(dayGan, otherGan) {
    if (!dayGan || !otherGan) return '';
    var me = ganElement(dayGan);
    var other = ganElement(otherGan);
    var same = ganYY(dayGan) === ganYY(otherGan);
    if (other === me) return same ? '比肩' : '劫财';
    if (BZ.SHENG[me] === other) return same ? '食神' : '伤官';
    if (BZ.KE[me] === other) return same ? '偏财' : '正财';
    if (BZ.BEING_KE[me] === other) return same ? '七杀' : '正官';
    if (BZ.BEING_SHENG[me] === other) return same ? '偏印' : '正印';
    return '';
  }

  function zhiShishen(dayGan, zhi) {
    var hide = BZ.ZHI_HIDE[zhi];
    return hide && hide.length ? shishen(dayGan, hide[0]) : '';
  }

  function isChong(a, b) {    return BZ.ZHI_CHONG.some(function (p) { return (p[0] === a && p[1] === b) || (p[0] === b && p[1] === a); });
  }
  function isHe(a, b) {
    return BZ.ZHI_HE.some(function (p) { return (p[0] === a && p[1] === b) || (p[0] === b && p[1] === a); });
  }
  function isHai(a, b) {
    return BZ.ZHI_HAI.some(function (p) { return (p[0] === a && p[1] === b) || (p[0] === b && p[1] === a); });
  }

  /* 均时差（分钟），精度约 ±0.5 分钟 */
  function equationOfTime(y, m, d) {
    var start = Date.UTC(y, 0, 0);
    var day = Math.floor((Date.UTC(y, m - 1, d) - start) / 86400000);
    var b = 2 * Math.PI * (day - 81) / 364;
    return 9.87 * Math.sin(2 * b) - 7.53 * Math.cos(b) - 1.5 * Math.sin(b);
  }

  function validateSolar(y, m, d, h, mi) {
    if (y < 1900 || y > 2100) throw new Error('年份请填写 1900–2100 之间');
    var dt = new Date(y, m - 1, d, h, mi);
    if (dt.getFullYear() !== y || dt.getMonth() + 1 !== m || dt.getDate() !== d) {
      throw new Error('公历日期不存在，请检查年月日');
    }
    if (h < 0 || h > 23 || mi < 0 || mi > 59) throw new Error('出生时间请填写 00:00–23:59');
  }

  /* ---------------- 五行力量 ---------------- */
  function elementScores(pillars) {
    var s = { 木: 0, 火: 0, 土: 0, 金: 0, 水: 0 };
    ['year', 'month', 'day', 'time'].forEach(function (k) {
      var p = pillars[k];
      s[ganElement(p.gan)] += STEM_W[k];
      var w = BRANCH_W[k];
      p.hide.forEach(function (hg, i) {
        s[ganElement(hg)] += w * BZ.HIDE_WEIGHT[i];
      });
    });
    var total = s.木 + s.火 + s.土 + s.金 + s.水;
    var out = {};
    Object.keys(s).forEach(function (k) { out[k] = { raw: s[k], pct: pct(s[k], total) }; });
    return { byElement: out, total: total };
  }

  function shishenStats(pillars, dayGan) {
    var s = {};
    BZ.GAN.forEach(function (g) { s[g] = 0; });
    var counts = {};
    Object.keys(BZ.SHISHEN).forEach(function (k) { counts[k] = 0; });
    ['year', 'month', 'day', 'time'].forEach(function (k) {
      var p = pillars[k];
      if (k !== 'day') counts[shishen(dayGan, p.gan)] += STEM_W[k];
      p.hide.forEach(function (hg, i) {
        counts[shishen(dayGan, hg)] += BRANCH_W[k] * BZ.HIDE_WEIGHT[i];
      });
    });
    var total = 0;
    Object.keys(counts).forEach(function (k) { total += counts[k]; });
    var groups = {};
    Object.keys(SS_GROUPS).forEach(function (g) {
      groups[g] = SS_GROUPS[g].reduce(function (a, k) { return a + counts[k]; }, 0);
    });
    var groupPct = {};
    Object.keys(groups).forEach(function (g) { groupPct[g] = pct(groups[g], total); });
    return { counts: counts, total: total, groups: groups, groupPct: groupPct };
  }

  /* ---------------- 生克关系 ---------------- */
  function posName(k, isGan) {
    return PILLAR_NAME[k].replace('柱', '') + (isGan ? '干' : '支');
  }

  function buildRelations(pillars, monthZhi) {
    var R = { ganHe: [], ganChong: [], ganKe: [], zhiHe: [], sanhe: [], banhe: [], sanhui: [], chong: [], hai: [], xing: [], po: [], zixing: [] };
    var ks = ['year', 'month', 'day', 'time'];

    for (var i = 0; i < ks.length; i++) {
      for (var j = i + 1; j < ks.length; j++) {
        var a = pillars[ks[i]], b = pillars[ks[j]];
        var ga = a.gan, gb = b.gan;
        BZ.GAN_HE.forEach(function (h) {
          if ((h[0] === ga && h[1] === gb) || (h[0] === gb && h[1] === ga)) {
            R.ganHe.push({
              label: posName(ks[i], true) + ga + ' 合 ' + posName(ks[j], true) + gb,
              a: ks[i], b: ks[j], hua: h[2],
              huaActive: h[2] === zhiElement(monthZhi),
              note: h[2] === zhiElement(monthZhi) ? '月令为' + h[2] + '，合化有条件成立' : '合而未必化，重在看月令与全局'
            });
          }
        });
        BZ.GAN_CHONG.forEach(function (h) {
          if ((h[0] === ga && h[1] === gb) || (h[0] === gb && h[1] === ga)) {
            R.ganChong.push({ label: posName(ks[i], true) + ga + ' 冲 ' + posName(ks[j], true) + gb, a: ks[i], b: ks[j] });
          }
        });
        var ea = ganElement(ga), eb = ganElement(gb);
        if (BZ.KE[ea] === eb) R.ganKe.push({ label: posName(ks[i], true) + ga + ' 克 ' + posName(ks[j], true) + gb, a: ks[i], b: ks[j] });
        else if (BZ.KE[eb] === ea) R.ganKe.push({ label: posName(ks[j], true) + gb + ' 克 ' + posName(ks[i], true) + ga, a: ks[j], b: ks[i] });

        var za = a.zhi, zb = b.zhi;
        BZ.ZHI_HE.forEach(function (h) {
          if ((h[0] === za && h[1] === zb) || (h[0] === zb && h[1] === za)) {
            R.zhiHe.push({
              label: posName(ks[i], false) + za + ' 合 ' + posName(ks[j], false) + zb,
              a: ks[i], b: ks[j], hua: h[2],
              huaActive: h[2] === zhiElement(monthZhi),
              note: '六合主亲近与牵绊，化气需月令支持'
            });
          }
        });
        if (isChong(za, zb)) {
          R.chong.push({
            label: posName(ks[i], false) + za + ' 冲 ' + posName(ks[j], false) + zb,
            a: ks[i], b: ks[j], pair: [za, zb]
          });
        }
        if (isHai(za, zb)) {
          R.hai.push({ label: posName(ks[i], false) + za + ' 害 ' + posName(ks[j], false) + zb, a: ks[i], b: ks[j], pair: [za, zb] });
        }
        BZ.ZHI_PO.forEach(function (h) {
          if ((h[0] === za && h[1] === zb) || (h[0] === zb && h[1] === za)) {
            R.po.push({ label: posName(ks[i], false) + za + ' 破 ' + posName(ks[j], false) + zb, a: ks[i], b: ks[j], pair: [za, zb] });
          }
        });
      }
    }

    /* 三合 / 半合 / 三会 */
    BZ.ZHI_SANHE.forEach(function (g) {
      var hits = [];
      ks.forEach(function (k) { if (g[0].indexOf(pillars[k].zhi) >= 0) hits.push(k); });
      var uniq = [];
      hits.forEach(function (k) { if (uniq.indexOf(pillars[k].zhi) < 0) uniq.push(pillars[k].zhi); });
      if (uniq.length === 3) {
        R.sanhe.push({
          label: '三合' + g[1] + '局：' + hits.map(function (k) { return PILLAR_SHORT[k] + '支' + pillars[k].zhi; }).join('、'),
          element: g[1], positions: hits.slice()
        });
      } else if (uniq.length === 2) {
        var center = BZ.SANHE_CENTER[g[1]];
        if (uniq.indexOf(center) >= 0) {
          R.banhe.push({
            label: '半合' + g[1] + '局：' + hits.map(function (k) { return PILLAR_SHORT[k] + '支' + pillars[k].zhi; }).join('、'),
            element: g[1], positions: hits.slice()
          });
        }
      }
    });
    BZ.ZHI_SANHUI.forEach(function (g) {
      var hits = [];
      ks.forEach(function (k) { if (g[0].indexOf(pillars[k].zhi) >= 0) hits.push(k); });
      var uniq = [];
      hits.forEach(function (k) { if (uniq.indexOf(pillars[k].zhi) < 0) uniq.push(pillars[k].zhi); });
      if (uniq.length === 3) {
        R.sanhui.push({
          label: '三会' + g[1] + '方：' + hits.map(function (k) { return PILLAR_SHORT[k] + '支' + pillars[k].zhi; }).join('、'),
          element: g[1], positions: hits.slice()
        });
      }
    });

    /* 相刑 */
    BZ.ZHI_XING.forEach(function (g) {
      var hits = [];
      ks.forEach(function (k) { if (g.indexOf(pillars[k].zhi) >= 0) hits.push(k); });
      var uniq = [];
      hits.forEach(function (k) { if (uniq.indexOf(pillars[k].zhi) < 0) uniq.push(pillars[k].zhi); });
      if (uniq.length >= 3) {
        R.xing.push({
          label: '三刑：' + hits.map(function (k) { return PILLAR_SHORT[k] + '支' + pillars[k].zhi; }).join('、'),
          positions: hits.slice(), level: 'full'
        });
      } else if (uniq.length === 2) {
        var first = hits.filter(function (k) { return pillars[k].zhi === uniq[0]; })[0];
        var second = hits.filter(function (k) { return pillars[k].zhi === uniq[1]; })[0];
        R.xing.push({
          label: '相刑：' + posName(first, false) + pillars[first].zhi + ' 刑 ' + posName(second, false) + pillars[second].zhi,
          positions: [first, second], level: 'pair'
        });
      }
    });
    BZ.ZHI_ZIXING.forEach(function (z) {
      var hits = [];
      ks.forEach(function (k) { if (pillars[k].zhi === z) hits.push(k); });
      if (hits.length >= 2) {
        R.zixing.push({ label: '自刑：' + z + ' 见 ' + z + '（' + hits.map(function (k) { return PILLAR_SHORT[k] + '支'; }).join('、') + '）', zhi: z, positions: hits.slice() });
      }
    });

    /* 为每条关系补上类别与查表键，供详解数据层使用 */
    function tablePair(table, a, b) {
      for (var t = 0; t < table.length; t++) {
        var p = table[t];
        if ((p[0] === a && p[1] === b) || (p[0] === b && p[1] === a)) return p[0] + p[1];
      }
      return a + b;
    }
    R.ganHe.forEach(function (x) { x.kind = 'ganHe'; x.key = tablePair(BZ.GAN_HE, pillars[x.a].gan, pillars[x.b].gan); });
    R.ganChong.forEach(function (x) { x.kind = 'ganChong'; x.key = tablePair(BZ.GAN_CHONG, pillars[x.a].gan, pillars[x.b].gan); });
    R.ganKe.forEach(function (x) { x.kind = 'ganKe'; x.key = 'generic'; });
    R.zhiHe.forEach(function (x) { x.kind = 'zhiHe'; x.key = tablePair(BZ.ZHI_HE, pillars[x.a].zhi, pillars[x.b].zhi); });
    R.chong.forEach(function (x) { x.kind = 'zhiChong'; x.key = tablePair(BZ.ZHI_CHONG, x.pair[0], x.pair[1]); });
    R.hai.forEach(function (x) { x.kind = 'zhiHai'; x.key = tablePair(BZ.ZHI_HAI, x.pair[0], x.pair[1]); });
    R.po.forEach(function (x) { x.kind = 'zhiPo'; x.key = tablePair(BZ.ZHI_PO, x.pair[0], x.pair[1]); });
    R.xing.forEach(function (x) {
      x.kind = 'zhiXing';
      var zs = x.positions.map(function (k) { return pillars[k].zhi; });
      zs.sort(function (a, b) { return BZ.ZHI.indexOf(a) - BZ.ZHI.indexOf(b); });
      x.key = zs.slice(0, 2).join('');
    });
    R.zixing.forEach(function (x) { x.kind = 'zhiZixing'; x.key = x.zhi; });
    R.sanhe.forEach(function (x) { x.kind = 'sanhe'; x.key = x.element; });
    R.banhe.forEach(function (x) { x.kind = 'banhe'; x.key = x.element; });
    R.sanhui.forEach(function (x) { x.kind = 'sanhui'; x.key = x.element; });

    return R;
  }

  /* ---------------- 神煞 ---------------- */
  function buildShensha(pillars) {
    var ks = ['year', 'month', 'day', 'time'];
    var dayGan = pillars.day.gan;
    var out = [];
    var seen = {};

    function add(name, tone, desc, key, text) {
      var id = name + '|' + key;
      if (seen[id]) return;
      seen[id] = true;
      out.push({ name: name, tone: tone, desc: desc, pillar: key, pillarLabel: PILLAR_NAME[key], extra: text || '' });
    }

    ks.forEach(function (k) {
      var p = pillars[k];
      ['tianyi', 'wenchang', 'lu', 'yangren', 'jinyu'].forEach(function (id) {
        var cfg = BZ.SHENSHA[id];
        var list = cfg.map[dayGan] || [];
        if (list.indexOf(p.zhi) >= 0) add(cfg.name, cfg.tone, cfg.desc, k);
      });
      /* 天德 / 月德：以月支查天干或地支 */
      var td = BZ.SHENSHA.tiande.map[pillars.month.zhi] || [];
      var yd = BZ.SHENSHA.yuede.map[pillars.month.zhi] || [];
      if (td.indexOf(p.gan) >= 0 || td.indexOf(p.zhi) >= 0) add('天德贵人', 'good', BZ.SHENSHA.tiande.desc, k);
      if (yd.indexOf(p.gan) >= 0) add('月德贵人', 'good', BZ.SHENSHA.yuede.desc, k);
    });

    ['hongluan', 'tianxi'].forEach(function (id) {
      var cfg = BZ.SHENSHA[id];
      var target = cfg.map[pillars.year.zhi];
      if (!target) return;
      ks.forEach(function (k) {
        if (pillars[k].zhi === target) add(cfg.name, cfg.tone, cfg.desc, k, '以年支起');
      });
    });

    ['year', 'day'].forEach(function (base) {
      var z = pillars[base].zhi;
      Object.keys(BZ.TRIAD_STARS).forEach(function (id) {
        var cfg = BZ.TRIAD_STARS[id];
        var target = cfg.map[z];
        if (!target) return;
        ks.forEach(function (k) {
          if (pillars[k].zhi === target) add(cfg.name, cfg.tone, cfg.desc, k, '以' + PILLAR_NAME[base] + '起');
        });
      });
    });

    /* 同名神煞合并柱位，避免重复展示 */
    var merged = [], byName = {};
    out.forEach(function (o) {
      var hit = byName[o.name];
      if (hit) {
        if (hit.pillars.indexOf(o.pillarLabel) < 0) hit.pillars.push(o.pillarLabel);
      } else {
        o.pillars = [o.pillarLabel];
        byName[o.name] = o;
        merged.push(o);
      }
    });
    merged.forEach(function (o) { o.pillarLabel = o.pillars.join('、'); });
    return merged;
  }

  /* ---------------- 大运 / 流年 ---------------- */
  function yearGanzhi(year) {
    var idx = ((year - 1984) % 60 + 60) % 60;
    return BZ.JIAZI[idx];
  }

  function scoreGanzhi(gz, ctx) {
    var e1 = ganElement(gz[0]), e2 = zhiElement(gz[1]);
    var s = 50;
    [e1, e2].forEach(function (e) {
      if (ctx.favor.indexOf(e) >= 0) s += 9;
      if (ctx.avoid.indexOf(e) >= 0) s -= 8;
      if (ctx.favor2.indexOf(e) >= 0) s += 3;
    });
    if (isChong(gz[1], ctx.dayZhi)) s -= 6;
    if (isChong(gz[1], ctx.monthZhi)) s -= 4;
    if (isHe(gz[1], ctx.dayZhi)) s += 4;
    if (gz[1] === ctx.dayZhi) s += 2;
    return clamp(Math.round(s), 10, 95);
  }

  function buildDayun(ec, gender, ctx) {
    var yun = ec.getYun(gender === 'male' ? 1 : 0, 1);
    var list = yun.getDaYun(11).slice(1).map(function (d, idx) {
      var gz = d.getGanZhi();
      if (!gz) return null;
      var ln = d.getLiuNian(10).map(function (n) {
        var ngz = n.getGanZhi();
        return {
          year: n.getYear(),
          age: n.getAge(),
          ganzhi: ngz,
          shishen: shishen(ctx.dayGan, ngz[0]),
          score: scoreGanzhi(ngz, ctx),
          chongDay: isChong(ngz[1], ctx.dayZhi),
          heDay: isHe(ngz[1], ctx.dayZhi),
          current: n.getYear() === ctx.currentYear
        };
      });
      return {
        index: idx + 1,
        ganzhi: gz,
        gan: gz[0], zhi: gz[1],
        element: ganElement(gz[0]) + '/' + zhiElement(gz[1]),
        shishen: shishen(ctx.dayGan, gz[0]),
        shishenZhi: zhiShishen(ctx.dayGan, gz[1]),
        startYear: d.getStartYear(),
        endYear: d.getEndYear(),
        startAge: d.getStartAge(),
        endAge: d.getEndAge(),
        score: scoreGanzhi(gz, ctx),
        liunian: ln,
        current: ctx.currentYear >= d.getStartYear() && ctx.currentYear <= d.getEndYear()
      };
    }).filter(Boolean);
    var startSolar = yun.getStartSolar();
    return {
      forward: yun.isForward(),
      startYear: yun.getStartYear(), startMonth: yun.getStartMonth(), startDay: yun.getStartDay(),
      startSolar: startSolar.toYmd(),
      startAge: list.length ? list[0].startAge : 0,
      list: list
    };
  }

  /* ---------------- 财 / 健康 / 性格 ---------------- */
  function buildWealth(ctx) {
    var st = ctx.stats;
    var p = st.groupPct;
    var strong = ctx.strength.pct >= 53;
    var mid = ctx.strength.pct > 46 && ctx.strength.pct < 53;
    var score = 50;
    var highlights = [], risks = [], advice = [];

    score += clamp((p.财 - 20) * 0.9, -8, 12);
    score += clamp((p.食伤 - 15) * 0.5, -4, 8);
    if (strong) score += 7; else if (!mid) score -= 7;
    if (!strong && p.财 > 28) { score -= 10; risks.push('财星偏旺而日主偏弱，古称“财多身弱”，机会虽多却不易承接，宜先固本再扩张。'); }
    if (p.比劫 > 32) { score -= 9; risks.push('比劫偏重，主竞争与分夺，合伙、借贷、担保需白纸黑字，避免义气用事。'); }
    if (p.财 < 8) { score -= 5; highlights.push('财星不显，财运多来自专业技能、口碑与贵人提携，而非直接经商。'); }
    if (p.食伤 > 20 && p.财 > 12) { score += 4; highlights.push('食伤生财，有“财源”之象：以技艺、内容、产品与服务换取收入较为顺遂。'); }
    if (ctx.caiPos.length) {
      highlights.push('财星见于' + ctx.caiPos.join('、') + '，' + (ctx.caiPos.indexOf('月柱') >= 0 ? '青年至中年阶段财路较明显。' : '财缘分布较散，宜多渠道经营。'));
    }
    if (ctx.caiKu) { score += 3; highlights.push('命带财库（' + ctx.caiKu + '），有积蓄与守财之象，适合长期资产配置。'); }
    if (ctx.caiChong) { score -= 6; risks.push('财星所在之支逢冲，主财来财去、变动较大，宜预留现金流缓冲。'); }
    if (ctx.favor.indexOf(ctx.caiElement) >= 0) { score += 5; highlights.push('财星为喜用，求财较顺，正财偏财皆可着力。'); }
    if (ctx.avoid.indexOf(ctx.caiElement) >= 0) { score -= 4; risks.push('财星为忌，因财生扰的概率较高，宜量力而行、见好就收。'); }
    if (mid) highlights.push('日主中和，财来能担，关键在于节奏与纪律。');

    score = clamp(Math.round(score), 8, 95);
    var grade = score >= 80 ? '财气充沛' : score >= 65 ? '财路渐旺' : score >= 50 ? '平稳可期' : score >= 35 ? '需谨慎经营' : '宜守成蓄力';

    if (strong) highlights.unshift('日主偏旺，能担财官，适合主动开拓、承担更大盘子的资源与责任。');
    else if (!mid) highlights.unshift('日主偏弱，求财宜稳，先借平台与团队之力，再谈独立扩张。');

    advice.push(ctx.favor.indexOf(ctx.caiElement) >= 0 ? '财运方向：与“' + ctx.caiElement + '”相关的行业、方位与颜色可作加分项，但仍以能力与现金流为本。' : '财运方向：先补足喜用（' + ctx.favor.join('、') + '）所代表的资源，再谈扩张。');
    advice.push(p.比劫 > 32 ? '合作前明确股权、分成与退出机制，避免“先君子后小人”。' : '建立三到六个月的现金储备，区分消费、投资与应急账户。');
    advice.push('每年立春后复盘一次收支结构与风险敞口，比追逐短期机会更重要。');

    var zheng = st.counts['正财'] || 0;
    var pian = st.counts['偏财'] || 0;
    var posMeaning = { 年柱: '祖业与早年', 月柱: '父母与事业', 日柱: '自身与配偶', 时柱: '子女与晚年' };
    var positions = ctx.caiPos.map(function (x) { return { palace: x, meaning: posMeaning[x] || '' }; });
    var lead = zheng > pian * 1.25 ? '正财' : pian > zheng * 1.25 ? '偏财' : '正偏财并见';
    var zhengPianText = lead === '正财'
      ? '正财为主：更适合工资、租金、长期经营与可复利的收入，靠稳定与信用积累。'
      : lead === '偏财'
        ? '偏财为主：机会财、项目财与人脉财较多，来得快也去得快，宜见好就收、分散风险。'
        : '正偏财并见：既有稳定收入，也有机会型收入；关键是分账户管理，别用正财的底气去赌偏财。';

    var timing = (ctx.dayun ? ctx.dayun.list : []).filter(function (d) {
      return ['正财', '偏财', '食神', '伤官'].indexOf(d.shishen) >= 0 && d.score >= 50;
    }).slice(0, 3).map(function (d) {
      return { years: d.startYear + '–' + d.endYear, ganzhi: d.ganzhi, note: d.shishen + '运 · ' + d.score + '分' };
    });

    return {
      score: score, grade: grade,
      summary: '财运看财星是否有根、日主能否担财、食伤能否生财、比劫是否夺财。你的财星占 ' + p.财.toFixed(1) + '%，' + (strong ? '身旺能担。' : '身弱宜稳。'),
      quote: { text: '何知其人富，财气通门户。', source: '《滴天髓·何知章》' },
      highlights: highlights.slice(0, 5), risks: risks.slice(0, 5), advice: advice.slice(0, 3),
      zheng: zheng, pian: pian, lead: lead, zhengPianText: zhengPianText,
      positions: positions, timing: timing
    };
  }

  var CHONG_ORGAN = {
    子午: '心肾、水火不济', 丑未: '脾胃、湿土', 寅申: '肝胆与肺、筋骨',
    卯酉: '肝肺、神经与皮肤', 辰戌: '脾胃、土气壅滞', 巳亥: '心肾、泌尿与循环'
  };

  function buildHealth(ctx) {
    var by = ctx.elements.byElement;
    var score = 92, imbalance = 0;
    var organs = [], risks = [], advice = [];
    BZ.WUXING.forEach(function (e) {
      imbalance += Math.abs(by[e].pct - 20);
    });
    score -= imbalance * 0.5;
    score -= ctx.relations.chong.length * 4;
    score -= ctx.relations.xing.length * 3;
    var missing = BZ.WUXING.filter(function (e) { return by[e].pct < 3; });
    score -= missing.length * 4;
    score = clamp(Math.round(score), 30, 95);

    BZ.WUXING.forEach(function (e) {
      var v = by[e].pct;
      var state = v > 30 ? '偏旺' : v < 8 ? '偏弱' : '平和';
      organs.push({
        element: e, pct: Math.round(v), state: state,
        organ: BZ.TEXT.wuxing[e].organ,
        note: state === '偏旺' ? BZ.TEXT.wuxing[e].excess : state === '偏弱' ? BZ.TEXT.wuxing[e].deficient : '五行力量适中，相关脏腑以日常养护为主。'
      });
      if (state === '偏旺') risks.push('“' + e + '”偏旺，' + BZ.TEXT.wuxing[e].organ + '易呈亢奋或紧张之象；' + BZ.TEXT.wuxing[e].excess.replace(/^.*?：/, ''));
      if (state === '偏弱') risks.push('“' + e + '”偏弱，' + BZ.TEXT.wuxing[e].organ + '为需重点关照之处；' + BZ.TEXT.wuxing[e].deficient.replace(/^.*?：/, ''));
    });

    ctx.relations.chong.forEach(function (c) {
      var key1 = c.pair[0] + c.pair[1], key2 = c.pair[1] + c.pair[0];
      var organ = CHONG_ORGAN[key1] || CHONG_ORGAN[key2];
      if (organ) risks.push(c.label + '，对应' + organ + '，主该处易有波动或旧疾反复，换季时尤须留意。');
    });
    if (ctx.relations.xing.length) risks.push('命局见刑，主内耗与反复，情绪压力容易转嫁到身体，宜规律作息与适度运动。');
    if (missing.length) risks.push('五行缺' + missing.join('、') + '，相应脏腑宜以温和方式长期养护，不必刻意“补”，均衡作息更重要。');

    var seen = {};
    risks = risks.filter(function (r) { if (seen[r]) return false; seen[r] = 1; return true; }).slice(0, 6);

    BZ.WUXING.forEach(function (e) {
      if (by[e].pct > 30) advice.push(BZ.TEXT.wuxing[e].care);
      if (by[e].pct < 8) advice.push(BZ.TEXT.wuxing[e].care);
    });
    advice = advice.filter(function (v, i, a) { return a.indexOf(v) === i; }).slice(0, 3);
    if (advice.length < 2) advice.push('保持规律作息与每周三次中等强度运动，比刻意“补五行”更实在。');

    var grade = score >= 80 ? '根基稳固' : score >= 65 ? '总体平和' : score >= 50 ? '注意调养' : score >= 35 ? '需重点养护' : '宜系统调理';
    var focus = organs.filter(function (o) { return o.state !== '平和'; })[0];
    return {
      score: score, grade: grade, organs: organs, risks: risks, advice: advice,
      summary: '健康看五行是否偏枯、冲刑落在何处。你的' + (missing.length ? '五行缺' + missing.join('、') + '，' : '五行俱全，') + '重点在' + (focus ? focus.organ : '日常养护') + '。',
      quote: BZ.CLASSICS.qingzhi,
      emotion: '情志与脏腑相互影响：长期焦虑伤肝、思虑过度伤脾、悲伤耗肺、恐惧伤肾。先把睡眠与情绪稳住，比盲目进补更重要。'
    };
  }

  function pillarRelations(R, key) {
    var out = [];
    R.zhiHe.forEach(function (x) { if (x.a === key || x.b === key) out.push('六合'); });
    R.chong.forEach(function (x) { if (x.a === key || x.b === key) out.push('六冲'); });
    R.hai.forEach(function (x) { if (x.a === key || x.b === key) out.push('六害'); });
    R.po.forEach(function (x) { if (x.a === key || x.b === key) out.push('相破'); });
    R.xing.forEach(function (x) { if (x.positions.indexOf(key) >= 0) out.push('相刑'); });
    R.zixing.forEach(function (x) { if (x.positions.indexOf(key) >= 0) out.push('自刑'); });
    R.sanhe.forEach(function (x) { if (x.positions.indexOf(key) >= 0) out.push('三合'); });
    R.sanhui.forEach(function (x) { if (x.positions.indexOf(key) >= 0) out.push('三会'); });
    return out.filter(function (v, i, a) { return a.indexOf(v) === i; });
  }

  function starPct(counts, total, names) {
    if (!total) return 0;
    return names.reduce(function (a, n) { return a + (counts[n] || 0); }, 0) / total * 100;
  }

  function gradeBy(score, list) {
    for (var i = 0; i < list.length; i++) if (score >= list[i][0]) return list[i][1];
    return list[list.length - 1][1];
  }

  /* ---------------- 事业 ---------------- */
  function buildCareer(ctx, dayun) {
    var p = ctx.stats.groupPct;
    var strong = ctx.strength.pct >= 53;
    var score = 50;
    var highlights = [], risks = [], advice = [];

    if (p.官杀 >= 8) {
      score += strong ? 8 : 3;
      highlights.push('官杀有气：有责任感、规则意识与平台缘。' + (strong ? '日主能担官，适合在组织中承担责任、带团队。' : '身弱官旺，宜借平台与团队之力，不宜单打独斗。'));
    } else {
      risks.push('官杀偏轻：对制度与上级的约束感不强，容易自由散漫或缺少靠山。');
    }
    if (p.印 >= 12) { score += 4; highlights.push('印星有力：利学历、证书、专业资格与长辈贵人，适合走“资历型”路线。'); }
    if (p.食伤 >= 18) { score += strong ? 5 : 2; highlights.push('食伤有气：表达与输出能力强，适合靠作品、技艺、内容或产品立身。'); }
    if (p.财 >= 15) { score += 4; highlights.push('财星有根：对资源、成本与结果敏感，适合经营、商务或商业化岗位。'); }
    if (!strong && p.官杀 > 32) { score -= 7; risks.push('官杀重而日主弱：压力大于承载力，易被责任压垮；宜先固本、分权、设边界。'); }
    if (ctx.stats.counts['伤官'] > 8 && ctx.stats.counts['正官'] > 8) { score -= 4; risks.push('伤官见官：才华与规则容易冲突，注意与上级、制度的沟通方式。'); }
    if (ctx.stats.counts['正官'] > 6 && ctx.stats.counts['七杀'] > 6) { risks.push('官杀混杂：机会与压力并存，宜选一主一辅，别多头应付。'); }
    if (ctx.relations.chong.some(function (x) { return x.a === 'month' || x.b === 'month'; })) {
      score -= 5; risks.push('月柱逢冲：青年阶段的平台与环境易变动，换工作、换城市的概率较高。');
    }
    if (ctx.relations.chong.some(function (x) { return x.a === 'day' || x.b === 'day'; })) {
      score -= 3; risks.push('日柱逢冲：内在稳定性受影响，重大职业决定容易反复。');
    }

    score = clamp(Math.round(score), 10, 95);
    var grade = gradeBy(score, [[80, '事业有成'], [65, '稳步上升'], [50, '平稳积累'], [35, '多磨需守'], [0, '宜蓄力转型']]);

    var groups = ['官杀', '印', '食伤', '财', '比劫'].slice().sort(function (a, b) { return p[b] - p[a]; }).slice(0, 2);
    var paths = groups.map(function (g) {
      var c = BZ.CAREER_PATHS[g];
      return { group: g, title: c.title, text: c.text, jobs: c.jobs };
    });

    if (strong) advice.push('身旺能担，主动争取更大的盘子与责任；但要把“敢扛”变成“会分”。');
    else advice.push('身弱先借力：选好平台、跟对人、用团队补短板，再谈独立。');
    if (ctx.stats.counts['伤官'] > 8) advice.push('把反对意见包装成方案，用“怎么做”代替“为什么不行”。');
    else advice.push('每年立春后复盘一次：能力、平台、收入三条线是否都在向上。');

    var timing = (dayun ? dayun.list : []).filter(function (d) {
      return ['正官', '七杀', '正印', '偏印', '食神', '伤官'].indexOf(d.shishen) >= 0 && d.score >= 55;
    }).slice(0, 3).map(function (d) {
      return { years: d.startYear + '–' + d.endYear, ganzhi: d.ganzhi, note: d.shishen + '运 · ' + d.score + '分' };
    });

    return {
      score: score, grade: grade,
      summary: '事业看官杀（平台与责任）、印星（资格与靠山）、食伤（输出与才华）、财星（资源与结果）。你的组合偏向' + (groups.length ? BZ.CAREER_PATHS[groups[0]].title : '稳中求进') + '。',
      quote: { text: '何知其人贵，官星有理会。', source: '《滴天髓·何知章》' }, highlights: highlights.slice(0, 4), risks: risks.slice(0, 5), advice: advice.slice(0, 3), paths: paths, timing: timing
    };
  }

  /* ---------------- 家庭 ---------------- */
  var PALACE_EFFECT = {
    '六冲': '主变动、聚少离多或旧事翻出',
    '六合': '主亲近、牵绊与互相照顾',
    '六害': '主暗耗、误解与人事不和',
    '相刑': '主内耗、反复与规矩摩擦',
    '自刑': '主自我消耗、想太多',
    '三合': '主气势汇聚、亲缘助力明显',
    '三会': '主一方之气成局、影响强烈',
    '相破': '主小摩擦、计划被打断'
  };

  function buildFamily(ctx) {
    var p = ctx.stats.groupPct;
    var score = 60;
    var highlights = [], risks = [], advice = [];

    score += Math.min(6, p.印 * 0.25);
    score += Math.min(4, p.财 * 0.15);
    score += Math.min(3, p.比劫 * 0.15);

    var chongYear = ctx.relations.chong.some(function (x) { return x.a === 'year' || x.b === 'year'; });
    var chongMonth = ctx.relations.chong.some(function (x) { return x.a === 'month' || x.b === 'month'; });
    var chongDay = ctx.relations.chong.some(function (x) { return x.a === 'day' || x.b === 'day'; });
    var chongTime = ctx.relations.chong.some(function (x) { return x.a === 'time' || x.b === 'time'; });
    if (chongYear) { score -= 5; risks.push('年柱逢冲：早年家庭环境易有变动，或较早离家、与祖辈聚少离多。'); }
    if (chongMonth) { score -= 5; risks.push('月柱逢冲：与父母、兄弟姐妹的节奏易不一致，沟通成本偏高。'); }
    if (chongDay) { score -= 4; risks.push('日支逢冲：夫妻宫被引动，亲密关系需要更多主动经营。'); }
    if (chongTime) { score -= 3; risks.push('时柱逢冲：子女缘或晚年安排易有变动，宜早做规划。'); }
    score -= ctx.relations.xing.length * 2;

    var parentPct = starPct(ctx.stats.counts, ctx.stats.total, ['偏财']);
    var motherPct = starPct(ctx.stats.counts, ctx.stats.total, ['正印', '偏印']);
    if (parentPct < 5) { score -= 3; risks.push('偏财偏弱：与父亲的缘分偏淡，或父亲忙碌、聚少离多；也可能是家庭资源需要自己争取。'); }
    if (motherPct < 5) { score -= 3; risks.push('印星偏弱：与母亲或长辈的照顾缘偏淡，很多事习惯自己扛。'); }
    if (p.比劫 > 35) risks.push('比劫偏重：兄弟姐妹或同辈之间的竞争感较强，涉及钱财要分明。');
    if (ctx.shensha.some(function (s) { return s.name === '桃花'; })) highlights.push('命带桃花：家庭与社交场合人缘较好，但要把边界放在第一位。');

    score = clamp(Math.round(score), 30, 95);
    var grade = gradeBy(score, [[80, '和顺有靠'], [65, '总体平稳'], [50, '需多沟通'], [35, '聚散多变'], [0, '宜主动修复']]);

    var palaces = ctx.order.map(function (k) {
      var p2 = ctx.pillars[k];
      var ss = k === 'day' ? '日主 · 支藏' + zhiShishen(ctx.dayGan, p2.zhi) : p2.shishenGan + ' · 支藏' + zhiShishen(ctx.dayGan, p2.zhi);
      var flags = pillarRelations(ctx.relations, k);
      var effect = flags.map(function (f) { return PALACE_EFFECT[f]; }).filter(Boolean).join('；');
      return {
        key: k, name: BZ.TEXT.familyPalace[k].name, role: BZ.TEXT.familyPalace[k].role,
        pillar: p2.gan + p2.zhi, shishen: ss, flags: flags,
        note: BZ.TEXT.familyPalace[k].text + (flags.length ? ' 本柱见' + flags.join('、') + '，' + effect + '。' : ' 本柱无明显冲合，状态相对平稳。')
      };
    });

    var stars = [
      { role: '父亲', star: '偏财', pct: parentPct },
      { role: '母亲', star: '正印+偏印', pct: motherPct },
      { role: '兄弟姐妹', star: '比劫', pct: p.比劫 },
      { role: '配偶', star: ctx.gender === 'male' ? '财星' : '官杀', pct: ctx.gender === 'male' ? p.财 : p.官杀 },
      { role: '子女', star: ctx.gender === 'male' ? '官杀' : '食伤', pct: ctx.gender === 'male' ? p.官杀 : p.食伤 }
    ].map(function (s) {
      s.level = s.pct >= 22 ? '偏旺' : s.pct >= 8 ? '有气' : s.pct >= 3 ? '偏弱' : '不显';
      return s;
    });

    if (p.印 >= 15) highlights.push('印星有气：长辈缘与家庭支持较好，遇事容易得到照应。');
    if (p.财 >= 15 && p.财 <= 35) highlights.push('财星适中：家庭资源与责任感较平衡，利于稳定过日子。');
    if (p.比劫 >= 10) highlights.push('比劫有气：兄弟姐妹或同辈能帮上忙，遇事有人商量。');

    advice.push('与父母保持固定频率的联系，比逢年过节的大礼更重要。');
    advice.push('家庭财务要分清“赠与、借款、共同开支”，先讲清楚再讲情分。');
    advice.push(chongDay ? '伴侣之间建立固定的沟通时间，冲突时先暂停半小时再谈。' : '把伴侣放进长期计划里，而不是只放在情绪里。');

    var dayFlagsAll = palaceDayFlags(palaces);
    var timeFlagsAll = palaceTimeFlags(palaces);
    var relations = [
      {
        role: '与父母',
        text: '父亲（偏财）缘分' + (parentPct >= 12 ? '较厚' : parentPct >= 5 ? '平稳' : '偏淡') +
          '，母亲（印星）缘分' + (motherPct >= 12 ? '较厚' : motherPct >= 5 ? '平稳' : '偏淡') + '。' +
          (chongMonth ? '月柱逢冲，成年后容易各忙各的，更需要主动联系。' : '月柱相对安稳，遇事容易得到家里回应。')
      },
      {
        role: '与伴侣',
        text: dayFlagsAll.length ? '夫妻宫见' + dayFlagsAll.join('、') + '：' + (dayFlagsAll.indexOf('六冲') >= 0 ? '关系有聚散与节奏差，别用冷战解决问题。' : dayFlagsAll.indexOf('六合') >= 0 ? '容易亲近、互相照顾，但也要留各自空间。' : '亲密关系需要多确认、少猜。') : '夫妻宫平稳，感情更看重日常相处与长期一致。'
      },
      {
        role: '与子女',
        text: (ctx.hourUnknown ? '时辰不详，子女与晚年部分只作参考。' : '') +
          (timeFlagsAll.length ? '时柱见' + timeFlagsAll.join('、') + '，子女缘或晚年安排会有变动，宜早沟通。' : '时柱安稳，子女缘与晚年节奏偏顺。')
      },
      {
        role: '家庭氛围',
        text: '整体' + grade + '：' + (p.印 >= 15 ? '长辈支持是你的底气，别把照顾当成理所当然。' : p.财 >= 15 ? '家里更重实际与责任，钱的事说清楚反而更亲。' : '很多事习惯自己扛，适当求助不会掉价。')
      }
    ];

    return {
      score: score, grade: grade,
      summary: '家庭看宫位与六亲星：年为祖上、月为父母兄弟、日支为配偶、时柱为子女。你的家庭结构偏' + (p.印 >= 15 ? '有靠' : p.财 >= 15 ? '务实' : '自立') + '。',
      quote: BZ.CLASSICS.gongwei, highlights: highlights.slice(0, 4), risks: risks.slice(0, 5), advice: advice.slice(0, 3),
      palaces: palaces, stars: stars, relations: relations,
      lead: relations[0].text
    };
  }

  function palaceDayFlags(palaces) {
    var p = palaces.filter(function (x) { return x.key === 'day'; })[0];
    return p ? p.flags : [];
  }
  function palaceTimeFlags(palaces) {
    var p = palaces.filter(function (x) { return x.key === 'time'; })[0];
    return p ? p.flags : [];
  }

  /* ---------------- 爱情 ---------------- */
  function buildLove(ctx) {
    var male = ctx.gender === 'male';
    var spouseNames = male ? ['正财', '偏财'] : ['正官', '七杀'];
    var p = ctx.stats.groupPct;
    var spouseGroup = male ? '财' : '官杀';
    var spousePct = p[spouseGroup];
    var strong = ctx.strength.pct >= 53;
    var score = 55;
    var highlights = [], risks = [], advice = [];

    if (spousePct >= 12 && spousePct <= 35) { score += 8; highlights.push('配偶星有气：感情机会不缺，也具备经营关系的能力。'); }
    else if (spousePct > 35) { score -= 6; risks.push('配偶星偏旺：选择多、要求高，容易在比较中错过合适的人。'); }
    else if (spousePct < 8) { score -= 5; risks.push('配偶星偏弱：感情缘分来得慢或表达较内敛，宜主动扩大社交圈。'); }
    if (strong && spousePct >= 10) { score += 4; highlights.push('日主能担：在关系中更有底气，不易因感情失去自我。'); }
    if (!strong && spousePct > 30) { score -= 6; risks.push('身弱而配偶星旺：容易被对方节奏带着走，需守住自己的边界。'); }

    var daySS = zhiShishen(ctx.dayGan, ctx.dayZhi);
    var dayFlags = pillarRelations(ctx.relations, 'day');
    if (dayFlags.indexOf('六冲') >= 0) { score -= 7; risks.push('夫妻宫逢冲：感情易有聚散、异地或节奏不一致，吵架时别翻旧账。'); }
    if (dayFlags.indexOf('六合') >= 0) { score += 4; highlights.push('夫妻宫逢合：容易遇到愿意靠近、互相照顾的人。'); }
    if (dayFlags.indexOf('相刑') >= 0) { score -= 3; risks.push('夫妻宫逢刑：亲密关系里容易内耗、反复确认，需把需求说清楚。'); }
    if (dayFlags.indexOf('六害') >= 0) { score -= 2; risks.push('夫妻宫逢害：容易因小事误解，冷战比争吵更伤。'); }
    if (ctx.shensha.some(function (s) { return s.name === '桃花'; })) { score += 2; highlights.push('命带桃花：有魅力、有异性缘，但“被喜欢”不等于“适合”。'); }

    var peachStars = ctx.shensha.filter(function (s) { return s.name === '桃花'; });
    var peach = { has: false, count: 0, positions: [], type: '不显', text: '', advice: '' };
    if (peachStars.length) {
      var peachPos = [];
      peachStars.forEach(function (s) {
        (s.pillars || [s.pillarLabel]).forEach(function (x) { if (peachPos.indexOf(x) < 0) peachPos.push(x); });
      });
      var inner = peachPos.indexOf('年柱') >= 0 || peachPos.indexOf('月柱') >= 0;
      var outer = peachPos.indexOf('日柱') >= 0 || peachPos.indexOf('时柱') >= 0;
      peach.has = true;
      peach.count = peachPos.length;
      peach.positions = peachPos;
      peach.type = inner && outer ? '内外皆有桃花' : inner ? '墙内桃花' : '墙外桃花';
      peach.text = '命带桃花，落于' + peachPos.join('、') + '。' +
        (peach.type === '墙内桃花' ? '属墙内桃花：感情更偏向稳定关系与婚恋，魅力在熟人圈里更明显。'
          : peach.type === '墙外桃花' ? '属墙外桃花：异性缘外露、社交吸引力强，容易在聚会、工作、网络中被注意到，也更需要边界。'
            : '内外都有桃花：既有稳定关系的吸引力，也有外部社交的魅力，关键在取舍。');
      peach.advice = '桃花不是“越多越好”：把它用在表达、审美与社交上，别用来证明自己被喜欢。';
    } else {
      peach.text = '命局未见桃花星，不代表没有感情，只表示桃花不是最显眼的标签：你的吸引力更可能来自专业、可靠、幽默或长期相处。';
      peach.advice = '没有桃花星的人，感情往往靠“主动出现”和“稳定输出”赢得，而不是等缘分敲门。';
    }
    var redStars = ctx.shensha.filter(function (s) { return s.name === '红鸾' || s.name === '天喜'; })
      .map(function (s) { return s.name + '（' + s.pillarLabel + '）'; });

    score = clamp(Math.round(score), 20, 95);
    var grade = gradeBy(score, [[80, '姻缘顺遂'], [65, '感情可期'], [50, '需主动经营'], [35, '聚散需磨合'], [0, '宜先修己']]);

    var zheng = (ctx.stats.counts[male ? '正财' : '正官'] || 0) / (ctx.stats.total || 1) * 100;
    var pian = (ctx.stats.counts[male ? '偏财' : '七杀'] || 0) / (ctx.stats.total || 1) * 100;
    var spouseDesc = BZ.TEXT.spouseByShishen[daySS] || '';

    var timing = [];
    var peachTargets = natalPeachTargets(ctx);
    (ctx.dayun ? ctx.dayun.list : []).forEach(function (d) {
      d.liunian.forEach(function (n) {
        if (n.year < ctx.currentYear || n.year > ctx.currentYear + 10) return;
        var notes = [], details = [];
        if (spouseNames.indexOf(n.shishen) >= 0) {
          notes.push('配偶星到位');
          details.push('流年天干' + n.ganzhi[0] + '为' + (male ? '财星（妻星）' : '官杀（夫星）') + '，感情机会增多。');
        }
        var zss = zhiShishen(ctx.dayGan, n.ganzhi[1]);
        if (spouseNames.indexOf(zss) >= 0 && spouseNames.indexOf(n.shishen) < 0) {
          notes.push('配偶星到位');
          details.push('流年地支' + n.ganzhi[1] + '本气为' + zss + '，也引动配偶星。');
        }
        if (isChong(n.ganzhi[1], ctx.dayZhi)) {
          notes.push('冲夫妻宫');
          details.push('流年地支冲夫妻宫（日支' + ctx.dayZhi + '），关系、住所或节奏容易变动。');
        }
        if (isHe(n.ganzhi[1], ctx.dayZhi)) {
          notes.push('合夫妻宫');
          details.push('流年地支合夫妻宫，关系容易靠近，适合见面与表达。');
        }
        if (peachTargets.indexOf(n.ganzhi[1]) >= 0) {
          notes.push('桃花被引动');
          details.push('流年地支与命局桃花同位，社交曝光与被介绍的机会增多。');
        } else if (peachTargets.some(function (t) { return isChong(t, n.ganzhi[1]); })) {
          notes.push('冲桃花');
          details.push('流年冲动桃花，关系容易起变化，旧关系翻篇或新关系突然出现。');
        }
        if (notes.length && !timing.some(function (t) { return t.year === n.year; })) {
          timing.push({ year: n.year, ganzhi: n.ganzhi, note: notes.join('、'), detail: details.join(' ') });
        }
      });
    });
    timing = timing.slice(0, 8);

    advice.push('把“我想要什么”说清楚，比让对方猜更有效。');
    advice.push(male ? '男命财星多时，注意区分“心动”和“适合”，专一比多线更省力。' : '女命官杀多时，选择多反而易犹豫，先看人品与节奏是否合拍。');
    advice.push('关系里保留自己的朋友、爱好与收入，亲密而不粘连。');

    return {
      score: score, grade: grade,
      summary: (male ? '男命以财为妻，' : '女命以官杀为夫，') + '看配偶星与夫妻宫（日支）。你的日支为「' + daySS + '」，' + spouseDesc,
      quote: BZ.CLASSICS.spouse, highlights: highlights.slice(0, 4), risks: risks.slice(0, 4), advice: advice.slice(0, 3),
      spouseStar: { group: spouseGroup, pct: spousePct, zheng: zheng, pian: pian },
      daySS: daySS, dayFlags: dayFlags, timing: timing,
      peach: peach, redStars: redStars,
      lead: peach.has ? peach.type + ' · 落' + peach.positions.join('、') : '桃花不显，靠主动与稳定取胜'
    };
  }

  var SANHE_GROUPS = [['申', '子', '辰'], ['亥', '卯', '未'], ['寅', '午', '戌'], ['巳', '酉', '丑']];
  function sameSanhe(a, b) {
    if (a === b) return false;
    return SANHE_GROUPS.some(function (g) { return g.indexOf(a) >= 0 && g.indexOf(b) >= 0; });
  }

  function buildMarriage(ctx, love) {
    var male = ctx.gender === 'male';
    var spouseNames = male ? ['正财', '偏财'] : ['正官', '七杀'];
    var peachTargets = natalPeachTargets(ctx);
    var hongluan = BZ.SHENSHA.hongluan.map[ctx.pillars.year.zhi];
    var tianxi = BZ.SHENSHA.tianxi.map[ctx.pillars.year.zhi];
    var years = [];

    (ctx.dayun ? ctx.dayun.list : []).forEach(function (d) {
      d.liunian.forEach(function (n) {
        if (n.year < ctx.currentYear || n.year > ctx.currentYear + 12) return;
        if (n.age < 20) return;
        var zss = zhiShishen(ctx.dayGan, n.ganzhi[1]);
        var score = 50;
        var reasons = [], caution = [];
        if (spouseNames.indexOf(n.shishen) >= 0) { score += 14; reasons.push('流年天干为配偶星'); }
        if (spouseNames.indexOf(zss) >= 0 && spouseNames.indexOf(n.shishen) < 0) { score += 8; reasons.push('地支本气为配偶星'); }
        if (isHe(n.ganzhi[1], ctx.dayZhi)) { score += 10; reasons.push('六合夫妻宫'); }
        else if (sameSanhe(n.ganzhi[1], ctx.dayZhi)) { score += 7; reasons.push('三合/半合夫妻宫'); }
        if (peachTargets.indexOf(n.ganzhi[1]) >= 0) { score += 6; reasons.push('桃花同位'); }
        if (n.ganzhi[1] === hongluan || n.ganzhi[1] === tianxi) { score += 5; reasons.push('红鸾/天喜'); }
        if (spouseNames.indexOf(d.shishen) >= 0) { score += 5; reasons.push('大运配偶星'); }
        if (isChong(n.ganzhi[1], ctx.dayZhi)) { score -= 12; caution.push('冲夫妻宫'); }
        if (sameSanhe(n.ganzhi[1], ctx.dayZhi) && isChong(n.ganzhi[1], ctx.dayZhi)) { score -= 4; }
        score = clamp(Math.round(score), 25, 96);
        var grade = score >= 82 ? '很适合定下来' : score >= 70 ? '可以考虑' : score >= 58 ? '可以推进，但要经营' : '先稳定关系';
        years.push({
          year: n.year, age: n.age, ganzhi: n.ganzhi, score: score, grade: grade,
          reasons: reasons, caution: caution
        });
      });
    });

    var qualified = years.filter(function (y) { return y.score >= 55 && !y.caution.length; });
    var near = qualified.filter(function (y) { return y.year <= ctx.currentYear + 5; })
      .sort(function (a, b) { return b.score - a.score; }).slice(0, 3);
    var far = qualified.filter(function (y) { return y.year > ctx.currentYear + 5; })
      .sort(function (a, b) { return b.score - a.score; }).slice(0, 2);
    var windows = near.concat(far).sort(function (a, b) { return a.year - b.year; });
    var avoid = years.filter(function (y) { return y.caution.length && y.score < 62; })
      .sort(function (a, b) { return a.score - b.score; }).slice(0, 2)
      .sort(function (a, b) { return a.year - b.year; });

    var summary = windows.length
      ? '未来 12 年，较适合定下来的窗口是 ' + windows.map(function (w) { return w.year + '（' + w.age + '岁）'; }).join('、') + '。'
      : '未来 12 年没有特别集中的结婚窗口，不代表不能结婚；先把关系经营稳，窗口会随大运变化。';

    var stability = 58;
    if (love.spouseStar.pct >= 10 && love.spouseStar.pct <= 30) stability += 10;
    else if (love.spouseStar.pct > 35) stability -= 6;
    else if (love.spouseStar.pct < 8) stability -= 6;
    if (love.dayFlags.indexOf('六合') >= 0) stability += 8;
    if (love.dayFlags.indexOf('六冲') >= 0) stability -= 12;
    if (love.dayFlags.indexOf('相刑') >= 0) stability -= 5;
    if (love.dayFlags.indexOf('六害') >= 0) stability -= 4;
    if (love.peach.count >= 2) stability -= 3;
    if (ctx.strength.pct >= 53) stability += 5;
    if (ctx.strength.pct < 45 && love.spouseStar.pct > 30) stability -= 6;
    stability = clamp(Math.round(stability), 30, 95);
    var stabilityGrade = stability >= 80 ? '稳中有靠' : stability >= 65 ? '总体可经营' : stability >= 50 ? '需要多沟通' : '变动较多，宜晚成';

    var patternTitle, pattern;
    if (love.dayFlags.indexOf('六冲') >= 0) {
      patternTitle = '聚散磨合型';
      pattern = '夫妻宫逢冲，关系容易受距离、工作节奏或家庭安排影响；越急越容易散，越稳越能走远。';
    } else if (love.dayFlags.indexOf('六合') >= 0) {
      patternTitle = '相伴型';
      pattern = '夫妻宫逢合，容易遇到愿意靠近、互相照顾的人；长期相处的底子较好，但别把亲近当成不用沟通。';
    } else if (love.peach.count >= 2) {
      patternTitle = '吸引选择型';
      pattern = '桃花不止一处，异性缘与社交吸引力较强；关键不是“有没有人”，而是筛选与边界。';
    } else if (love.spouseStar.pct < 8) {
      patternTitle = '晚成型';
      pattern = '配偶星偏弱，缘分来得慢或表达更内敛；一旦稳定，更看重实际与长期一致。';
    } else {
      patternTitle = '日常积累型';
      pattern = '感情不戏剧化，靠相处、共同目标与日常回应慢慢积累；稳定比激情更重要。';
    }

    var conditions = [
      '冲突后能不能在 24 小时内恢复沟通，而不是冷战、翻旧账。',
      '钱、家务、双方父母边界，能不能在婚前谈清楚，而不是婚后再猜。',
      '是否愿意把对方放进长期计划里，而不是只放在情绪里。'
    ];
    var advice = love.advice.slice(0, 2);
    advice.push('结婚前把三件事谈清楚：钱怎么管、家务怎么分、双方父母边界在哪。');

    return {
      score: stability,
      grade: stabilityGrade,
      pattern: pattern,
      patternTitle: patternTitle,
      windows: windows,
      avoid: avoid,
      summary: summary,
      criteria: '评分看：配偶星到位、六合/三合夫妻宫、桃花与红鸾天喜引动；冲夫妻宫会降分。',
      note: '具体领证、婚礼日期请结合双方家庭、工作与现实安排，不建议只按命理择日。',
      strengths: love.highlights.slice(0, 2),
      risks: love.risks.slice(0, 2),
      conditions: conditions,
      advice: advice,
      disclaimer: '婚姻状态是“结构倾向 + 经营重点”的参考，不是结婚时间或离婚结果的确定预言。'
    };
  }

  var ENV_MAP = {
    木: { colors: '绿色、青色、原木色', direction: '东方', places: '公园、树林、书店、植物多的地方', micro: '养一盆好养的绿植，每天到户外走 15 分钟' },
    火: { colors: '红色、橙色、暖色光', direction: '南方', places: '阳光充足的房间、运动场、热闹的街区', micro: '每天晒 15 分钟太阳，固定一项有氧运动' },
    土: { colors: '米色、黄色、陶土色', direction: '中央、西南/东北', places: '厨房、田园、陶艺馆、稳定的老地方', micro: '三餐定时，饭后散步 10 分钟' },
    金: { colors: '白色、银色、浅灰', direction: '西方', places: '简洁的空间、器械健身房、图书馆', micro: '每天做 5 分钟深呼吸，清理一次桌面' },
    水: { colors: '蓝色、黑色、深灰', direction: '北方', places: '水边、书房、安静的角落', micro: '睡前泡脚 10 分钟，把入睡时间提前 30 分钟' }
  };

  var FLAG_TEXT = {
    '换大运': '换运前后，环境、方向或人际容易调整，适合提前准备。',
    '冲夫妻宫': '感情或合作容易有变动，别在情绪高点做决定。',
    '冲月柱': '工作、住所或家庭安排易变，重要计划留余量。',
    '冲时柱': '子女、晚年或居住安排易有变动，宜早沟通。',
    '合夫妻宫': '关系容易靠近，适合表达、见家长或推进合作。',
    '配偶星': '感情机会增多，主动社交更容易遇到人。',
    '子女星': '子女、家庭或晚辈相关的事容易有动静，宜提前沟通。',
    '财星年': '收入与机会增加，但仍要看身强弱，别贪多。',
    '官杀年': '事业压力与机会并存，适合争取平台与职位。',
    '印星年': '适合学习、考证、找靠山、做长期积累。',
    '食伤年': '适合输出作品、做内容、换一种表达方式。',
    '高分年': '整体顺势，适合推进重要计划。',
    '低分年': '整体偏守，别硬冲，先修内功。'
  };

  function natalPeachTargets(ctx) {
    var out = [];
    [ctx.pillars.year.zhi, ctx.pillars.day.zhi].forEach(function (z) {
      var t = BZ.TRIAD_STARS.taohua && BZ.TRIAD_STARS.taohua.map[z];
      if (t && out.indexOf(t) < 0) out.push(t);
    });
    return out;
  }

  function buildTimeline(ctx, dayun) {
    var male = ctx.gender === 'male';
    var spouseNames = male ? ['正财', '偏财'] : ['正官', '七杀'];
    var childNames = male ? ['正官', '七杀'] : ['食神', '伤官'];
    var peach = natalPeachTargets(ctx);
    var list = dayun ? dayun.list : [];
    var all = [];

    list.forEach(function (d, di) {
      var perDayun = 0;
      d.liunian.forEach(function (n) {
        var zhi = n.ganzhi[1];
        var adult = n.age >= 16 && n.age <= 60;
        var flags = [];
        function push(type, label, weight, tone) {
          if (flags.some(function (f) { return f.label === label; })) return;
          flags.push({ type: type, label: label, weight: weight, tone: tone || 'good' });
        }
        if (di > 0 && n.year === d.startYear) push('change', '换大运', 2, 'change');
        if (isChong(zhi, ctx.dayZhi)) {
          if (adult) push('love', '冲夫妻宫', 2, 'warn');
          else push('change', '冲日支', 1.2, 'warn');
        }
        if (isChong(zhi, ctx.monthZhi)) push('change', '冲月柱', 2, 'warn');
        if (!ctx.hourUnknown && isChong(zhi, ctx.pillars.time.zhi)) push('family', '冲时柱', 1.5, 'warn');
        if (adult && isHe(zhi, ctx.dayZhi)) push('love', '合夫妻宫', 1.5, 'good');
        if (adult && spouseNames.indexOf(n.shishen) >= 0) push('love', '配偶星', 1.5, 'good');
        var zss = zhiShishen(ctx.dayGan, zhi);
        if (adult && spouseNames.indexOf(zss) >= 0 && spouseNames.indexOf(n.shishen) < 0) push('love', '配偶星', 1.2, 'good');
        if (childNames.indexOf(n.shishen) >= 0 && n.age >= 22 && n.age <= 50) push('family', '子女星', 1, 'good');
        if (['正财', '偏财'].indexOf(n.shishen) >= 0 || ['正财', '偏财'].indexOf(zss) >= 0) push('wealth', '财星年', 1, 'good');
        if (['正官', '七杀'].indexOf(n.shishen) >= 0 || ['正官', '七杀'].indexOf(zss) >= 0) push('career', '官杀年', 1, 'good');
        if (['正印', '偏印'].indexOf(n.shishen) >= 0 || ['正印', '偏印'].indexOf(zss) >= 0) push('study', '印星年', 1, 'good');
        if (['食神', '伤官'].indexOf(n.shishen) >= 0 || ['食神', '伤官'].indexOf(zss) >= 0) push('create', '食伤年', 1, 'good');
        if (n.score >= 72) push('good', '高分年', 1, 'good');
        if (n.score <= 32) push('low', '低分年', 1, 'warn');

        var weight = flags.reduce(function (a, f) { return a + f.weight; }, 0);
        all.push({
          year: n.year, age: n.age, ganzhi: n.ganzhi, score: n.score,
          shishen: n.shishen, zhiSS: zss, dayunSS: d.shishen,
          dayun: d.ganzhi, dayunAge: d.startAge + '–' + d.endAge,
          flags: flags, weight: weight, current: n.current,
          chongDay: isChong(zhi, ctx.dayZhi), heDay: isHe(zhi, ctx.dayZhi),
          isSpouse: spouseNames.indexOf(n.shishen) >= 0 || spouseNames.indexOf(zss) >= 0,
          isWealth: ['正财', '偏财'].indexOf(n.shishen) >= 0 || ['正财', '偏财'].indexOf(zss) >= 0,
          isCareer: ['正官', '七杀'].indexOf(n.shishen) >= 0 || ['正官', '七杀'].indexOf(zss) >= 0,
          isStudy: ['正印', '偏印'].indexOf(n.shishen) >= 0 || ['正印', '偏印'].indexOf(zss) >= 0,
          isCreate: ['食神', '伤官'].indexOf(n.shishen) >= 0 || ['食神', '伤官'].indexOf(zss) >= 0,
          peachHit: peach.indexOf(zhi) >= 0,
          peachClash: peach.some(function (t) { return isChong(t, zhi); }),
          peachHe: peach.some(function (t) { return isHe(t, zhi); }),
          start: flags.some(function (f) { return f.label === '换大运'; })
        });
      });
    });

    var important = all.filter(function (y) {
      return y.age <= 80 && (y.weight >= 3 || y.start || y.score >= 75 || y.score <= 30);
    });
    var starts = important.filter(function (y) { return y.start; });
    var others = important.filter(function (y) { return !y.start; })
      .sort(function (a, b) { return b.weight - a.weight || a.year - b.year; })
      .slice(0, 4);
    var key = [];
    starts.concat(others).forEach(function (y) {
      if (key.some(function (k) { return k.year === y.year; })) return;
      var notes = y.flags.slice(0, 2).map(function (f) { return FLAG_TEXT[f.label]; }).filter(Boolean);
      var love = [];
      if (y.isSpouse && y.age >= 16 && y.age <= 60) love.push('流年见' + (male ? '财星' : '官杀') + '（配偶星）：感情机会增多，容易遇到愿意靠近的人。');
      if (y.chongDay && y.age >= 16 && y.age <= 60) love.push('流年地支' + y.ganzhi[1] + '冲夫妻宫（日支' + ctx.dayZhi + '）：关系、住所或节奏容易变动，别在情绪高点做决定。');
      if (y.heDay && y.age >= 16 && y.age <= 60) love.push('流年地支' + y.ganzhi[1] + '合夫妻宫：关系容易靠近，适合见面、表达、推进。');
      if (y.peachHit && y.age >= 16 && y.age <= 60) love.push('流年地支' + y.ganzhi[1] + '与命局桃花同位：社交曝光、被介绍、暧昧的机会增多，但别把新鲜感当适合。');
      else if (y.peachClash && y.age >= 16 && y.age <= 60) love.push('流年冲桃花：关系容易起变化，旧关系翻篇或新关系突然出现。');
      else if (y.peachHe && y.age >= 16 && y.age <= 60) love.push('流年合桃花：关系容易靠近，适合见面、表达、推进。');
      if (!love.length) love.push('本年夫妻宫（日支' + ctx.dayZhi + '）无冲无合，感情状态偏稳；桃花也未直接被引动。');

      var career = [];
      if (y.isCareer) career.push('官杀年：平台、职位、责任与压力同时到来，适合争取名分，但要量力。');
      if (y.isWealth) career.push('财星年：收入、客户与资源机会增多；身弱先固本，身强再扩张。');
      if (y.isStudy) career.push('印星年：适合学习、考证、找靠山、做长期积累。');
      if (y.isCreate) career.push('食伤年：适合输出作品、做内容、换表达方式，靠技艺变现。');
      if (!career.length) career.push('本年十神为「' + y.shishen + '」，没有特别强的财官信号，适合按既定节奏积累。');

      var adv = [];
      if (y.start) adv.push('换运前后 3–6 个月，重大决定留缓冲，先观察再行动。');
      if (love.length) adv.push('感情上把需求说清楚，别用试探代替沟通。');
      if (y.isWealth) adv.push('钱上先看身强弱：身弱先固本，身强再扩张。');
      if (y.isCareer) adv.push('事业上争取平台与名分，但别硬扛超出能力的责任。');
      if (!adv.length) adv.push('按自己的节奏走，重要决定先睡一觉再定。');

      key.push({
        year: y.year, age: y.age, ganzhi: y.ganzhi, score: y.score,
        dayun: y.dayun, dayunAge: y.dayunAge,
        flags: y.flags, current: y.current,
        structureText: '流年天干「' + y.shishen + '」，地支本气「' + y.zhiSS + '」；当前大运「' + y.dayunSS + '」。',
        spouseText: love.join(' '),
        careerText: career.join(' '),
        advice: adv.slice(0, 3),
        note: notes.join(' ') || '这一年整体平稳，按自己的节奏走即可。'
      });
    });
    key.sort(function (a, b) { return a.year - b.year; });

    var bands = [
      { title: '少年', range: '0–20 岁', min: 0, max: 20, base: '打底：身体、学习习惯、安全感。' },
      { title: '青年', range: '21–35 岁', min: 21, max: 35, base: '定方向：试错、技能、第一段长期关系。' },
      { title: '中年', range: '36–55 岁', min: 36, max: 55, base: '扛责任：事业、家庭、资产结构。' },
      { title: '晚年', range: '56 岁以后', min: 56, max: 120, base: '守与传：健康、现金流、关系。' }
    ];
    var stages = bands.map(function (b) {
      var ds = list.filter(function (d) { return d.startAge <= b.max && d.endAge >= b.min; });
      if (!ds.length) return null;
      var counts = {};
      ds.forEach(function (d) { counts[d.shishen] = (counts[d.shishen] || 0) + 1; });
      var top = Object.keys(counts).sort(function (x, y) { return counts[y] - counts[x]; })[0];
      var short = (BZ.SHISHEN[top] && BZ.SHISHEN[top].short) || '';
      return {
        title: b.title, range: b.range, min: b.min, max: b.max,
        dayun: ds.map(function (d) { return d.ganzhi + ' ' + d.startAge + '–' + d.endAge; }).join(' · '),
        theme: top + (short ? ' · ' + short : ''),
        text: b.base + ' 这一段的大运以「' + top + '」为主，' + (short ? '关键词是' + short + '。' : '')
      };
    }).filter(Boolean);

    return {
      key: key,
      stages: stages,
      summary: '一生节奏：' + stages.map(function (s) { return s.title + '（' + s.range + '）' + s.theme; }).join('；') + '。'
    };
  }

  function buildMangpai(ctx, a) {
    var male = ctx.gender === 'male';
    var p = ctx.stats.groupPct;
    var caiGuan = ['正财', '偏财', '正官', '七杀'];

    function sideScore(keys) {
      var s = 0;
      keys.forEach(function (k) {
        if (caiGuan.indexOf(ctx.pillars[k].shishenGan) >= 0) s++;
        if (caiGuan.indexOf(zhiShishen(ctx.dayGan, ctx.pillars[k].zhi)) >= 0) s++;
      });
      return s;
    }
    var mainScore = sideScore(['day', 'time']);
    var guestScore = sideScore(['year', 'month']);
    var side = mainScore > guestScore ? 'main' : mainScore < guestScore ? 'guest' : 'even';
    var sideLabel = side === 'main' ? '主位（日时）' : side === 'guest' ? '宾位（年月）' : '主宾均衡';

    var ganCG = 0, zhiCG = 0;
    ['year', 'month', 'day', 'time'].forEach(function (k) {
      if (caiGuan.indexOf(ctx.pillars[k].shishenGan) >= 0) ganCG++;
      if (caiGuan.indexOf(zhiShishen(ctx.dayGan, ctx.pillars[k].zhi)) >= 0) zhiCG++;
    });
    var solid = ganCG > zhiCG ? '财官透干' : ganCG < zhiCG ? '财官藏支' : '透藏均衡';
    var solidText = solid === '财官透干'
      ? '财官露在天干：适合在明面上争取职位、报价、合作，也容易被看见，注意口碑与边界。'
      : solid === '财官藏支'
        ? '财官藏在地支：资源偏内在，适合专业、幕后、长期积累；别等着别人来发现你。'
        : '财官透藏都有：既能被看见，也要靠落地承接，别只停在名声上。';

    var styles = [
      { key: 'skill', label: '食伤生财：靠技能、作品、内容换资源', score: p.食伤 * 1.2 + p.财 * 0.8 },
      { key: 'platform', label: '官印相生：靠平台、组织、资质换资源', score: p.官杀 * 1.0 + p.印 * 1.0 },
      { key: 'resource', label: '财官资源：靠客户、渠道、项目换资源', score: p.财 * 1.0 + p.官杀 * 0.6 },
      { key: 'team', label: '比劫合作：靠团队、合伙、分账换资源', score: p.比劫 * 1.0 + p.财 * 0.4 },
      { key: 'study', label: '印星专业：靠学历、证书、研究换资源', score: p.印 * 1.3 + p.食伤 * 0.4 }
    ].sort(function (x, y) { return y.score - x.score; });
    var style = styles[0].key;
    var styleLabel = styles[0].label;

    var styleInfo = {
      skill: {
        career: '专业型、内容型、自由职业、小团队交付',
        money: '工资 + 技能副业 / 作品收入；先把一个技能做成可重复交付',
        risk: '只卖时间、不积累作品'
      },
      platform: {
        career: '大平台、组织内晋升、公职、金融 / 法务 / 管理',
        money: '稳定现金流 + 平台资源；别用高杠杆赌',
        risk: '只做幕后螺丝钉、不积累个人信用'
      },
      resource: {
        career: '销售、商务、渠道、项目制、资源整合',
        money: '底薪 + 提成 / 项目分成；别垫资、别担保',
        risk: '只做执行、不碰客户与定价'
      },
      team: {
        career: '合伙、工作室、团队分成、小公司',
        money: '合伙分账、股权与退出写清楚；别兄弟式合伙',
        risk: '口头合伙、账目不清'
      },
      study: {
        career: '研究、教育、咨询、认证型专业服务',
        money: '证书 / 专业服务定价；别低价内卷',
        risk: '只学习、不变现'
      }
    };
    var info = styleInfo[style];

    var dayFlags = pillarRelations(ctx.relations, 'day');
    var relationFit = dayFlags.indexOf('六冲') >= 0
      ? '找能沟通、节奏一致的人；把边界和需求说清楚，别用冷战解决。'
      : dayFlags.indexOf('六合') >= 0
        ? '适合熟人介绍、长期朋友发展；别只图新鲜感。'
        : dayFlags.indexOf('相刑') >= 0 || dayFlags.indexOf('六害') >= 0
          ? '容易因小事内耗，先约定沟通规则，别反复试探。'
          : '先看人品与稳定性；别把“被喜欢”当成“适合”。';

    var env = ENV_MAP[ctx.favor[0] || ctx.dayElement] || ENV_MAP[ctx.dayElement];
    var envText = '喜用 ' + (ctx.favor.join('、') || ctx.dayElement) + ' · ' + env.direction + ' / ' + env.colors;

    var modern = [
      { area: '职业形态', fit: info.career, avoid: info.risk },
      { area: '收入结构', fit: info.money, avoid: style === 'team' ? '口头合伙、账目不清' : '只靠单一死工资、不积累可迁移资产' },
      { area: '关系模式', fit: relationFit, avoid: '用试探、冷战、翻旧账代替沟通' },
      { area: '环境选择', fit: envText + '；工作环境优先 ' + env.places, avoid: '长期待在让你持续消耗、没有反馈的环境' }
    ];

    var changes = [];
    if (side === 'main') {
      changes.push({
        title: '把资源握在自己手里', why: '财官落在日时主位，资源更容易由你直接掌握。',
        action: '直接面对客户 / 结果，减少只做内部执行；把客户名单、作品、案例整理成自己的资产。',
        avoid: '把关键资源全留在平台或中间人手里。'
      });
    } else if (side === 'guest') {
      changes.push({
        title: '先借平台，再练独立', why: '财官落在年月宾位，资源更多在外部平台、公司或客户手里。',
        action: '先在平台拿到名分、资源与案例，同时积累个人作品和外部关系。',
        avoid: '没资源、没案例就裸辞单干。'
      });
    } else {
      changes.push({
        title: '平台 + 个人品牌两条腿', why: '主宾力量接近，既需要平台，也需要自己的东西。',
        action: '一边稳住平台内的位置，一边做一个能被外部看见的作品或服务。',
        avoid: '把所有安全感押在单一平台上。'
      });
    }
    changes.push({
      title: style === 'team' ? '先立规则，再谈合伙' : '把“能力”变成“可交付的结果”',
      why: styleLabel + '，你的价值要通过具体结果被看见。',
      action: style === 'team'
        ? '股权、分账、退出、决策权写清楚，先从小项目试合作。'
        : '选一个能重复交付的技能，做成模板 / 服务包 / 作品集，先卖 10 次。',
      avoid: style === 'team' ? '兄弟式合伙、账目不清。' : '只卖时间、不积累作品。'
    });
    changes.push({
      title: '把关系里的需求说清楚', why: '夫妻宫状态：' + (dayFlags.length ? dayFlags.join('、') : '平稳') + '。',
      action: relationFit,
      avoid: '用试探、冷战、翻旧账代替沟通。'
    });
    changes.push({
      title: '每年立春做一次复盘', why: '盲派重“做功”是否落地，环境变了，做法也要变。',
      action: '只看三条线：能力有没有升级、平台有没有给资源、收入有没有变得可持续。',
      avoid: '用忙碌掩盖方向错误。'
    });

    return {
      workStyle: styleLabel,
      sideLabel: sideLabel,
      solid: solid,
      solidText: solidText,
      env: envText,
      mainText: side === 'main'
        ? '资源在你自己手里，适合直接面对客户与结果；别把所有事都自己扛。'
        : side === 'guest'
          ? '资源在外部平台 / 公司 / 客户手里，先借平台拿资源与名分，再谈独立。'
          : '主宾差不多，适合“平台 + 个人品牌”两条腿走路。',
      summary: '盲派先看“做功”：你的盘以「' + styleLabel + '」为主，财官落在' + sideLabel + '。现代环境里，最适合' + info.career + '；最需要改的是把能力变成可交付的结果。',
      modern: modern,
      changes: changes,
      disclaimer: '盲派重象法与做功，各派口径不同；以上为现代环境适配参考，不是盲派师承定论，也不替代现实决策。'
    };
  }

  function buildPlan(ctx, a, dayun) {
    var actions = [];
    function push(from, text) {
      if (!text) return;
      text = String(text).replace(/^[·\s]+/, '');
      if (!actions.some(function (x) { return x.text === text; })) actions.push({ from: from, text: text });
    }
    push('健康', a.health.advice[0]);
    push('财务', a.wealth.advice[1] || a.wealth.advice[0]);
    push('事业', a.career.advice[0]);
    push('家庭', a.family.advice[0]);
    push('感情', a.love.advice[0]);

    var avoid = [];
    [['财务', a.wealth.risks], ['事业', a.career.risks], ['家庭', a.family.risks], ['感情', a.love.risks]].forEach(function (pair) {
      pair[1].forEach(function (r) {
        if (!avoid.some(function (x) { return x.text === r; })) avoid.push({ from: pair[0], text: r });
      });
    });
    avoid = avoid.slice(0, 4);
    avoid.push({ from: '通用', text: '不替人做担保、不借超出承受能力的钱、不在情绪高点辞职或投资。' });

    var fav = ctx.favor[0] || ctx.dayElement;
    var env = ENV_MAP[fav] || ENV_MAP[ctx.dayElement];

    var weeks = [
      {
        title: '第 1 周 · 先把身体和作息稳住', theme: '身体',
        tasks: [
          a.health.advice[0],
          env.micro,
          '连续 7 天在 23:30 前放下手机，睡够 7 小时'
        ]
      },
      {
        title: '第 2 周 · 把钱和工作理清楚', theme: '财务',
        tasks: [
          a.wealth.advice[1] || a.wealth.advice[0],
          a.career.advice[0],
          '做一次收支盘点：固定支出、可变支出、应急金分三个账户'
        ]
      },
      {
        title: '第 3 周 · 把重要关系照顾好', theme: '关系',
        tasks: [
          a.family.advice[0],
          a.love.advice[0],
          '给一个重要的人打一次超过 10 分钟的电话，只聊近况不聊对错'
        ]
      },
      {
        title: '第 4 周 · 复盘，留下有用的', theme: '复盘',
        tasks: [
          '复盘本月：睡眠天数、支出、冲突次数各记一个数字',
          '退出一个消耗你的群，或减少一次无效社交',
          '给下个月定一个可量化的小目标（例如存下 X 元、运动 8 次）'
        ]
      }
    ].map(function (w, wi) {
      w.tasks = w.tasks.map(function (t, ti) { return { id: 'w' + (wi + 1) + '-' + (ti + 1), text: t }; });
      return w;
    });

    var years = [];
    (dayun ? dayun.list : []).forEach(function (d) {
      d.liunian.forEach(function (n) {
        if (n.year < ctx.currentYear || n.year > ctx.currentYear + 2) return;
        var label = n.score >= 65 ? '顺势推进' : n.score >= 50 ? '稳中求进' : '宜守调整';
        var advice = n.score >= 65 ? '适合主动争取、换岗、开拓新项目。' : n.score >= 50 ? '适合稳步积累，别一次押太大。' : '适合复盘、修内功、少做重大变动。';
        var ssTip = {
          正财: '收入与合同是关键词，适合谈薪、稳健理财。',
          偏财: '机会型收入增多，见好就收、分散风险。',
          食神: '适合输出作品、改善生活节奏。',
          伤官: '表达欲强，注意与上级、客户的分寸。',
          正官: '适合争取职位、资质与正式合作。',
          七杀: '压力与机会并存，先立规矩再冲刺。',
          正印: '适合学习、考证、找靠山。',
          偏印: '适合钻研、转型，少做无效社交。',
          比肩: '合作与竞争并存，合同与分成写清楚。',
          劫财: '注意合伙分钱与冲动消费。'
        }[n.shishen] || '';
        advice = (ssTip ? ssTip + ' ' : '') + advice;
        years.push({ year: n.year, ganzhi: n.ganzhi, score: n.score, label: label, advice: advice });
      });
    });
    years.sort(function (x, y) { return x.year - y.year; });

    var motto = ctx.strength.pct >= 53
      ? '把力气用在对的地方，学会分权与留白。'
      : ctx.strength.pct <= 46
        ? '先借力，再独立；先固本，再扩张。'
        : '稳住节奏，别被短期情绪带走。';

    return { actions: actions.slice(0, 3), avoid: avoid.slice(0, 5), weeks: weeks, env: env, envElement: fav, years: years, motto: motto };
  }

  function buildQuick(ctx, a, plan, personality) {
    var scores = [
      { key: 'wealth', label: '财运', score: a.wealth.score, grade: a.wealth.grade },
      { key: 'career', label: '事业', score: a.career.score, grade: a.career.grade },
      { key: 'family', label: '家庭', score: a.family.score, grade: a.family.grade },
      { key: 'love', label: '爱情', score: a.love.score, grade: a.love.grade },
      { key: 'health', label: '健康', score: a.health.score, grade: a.health.grade }
    ];
    var lowest = scores.slice().sort(function (a, b) { return a.score - b.score; })[0];
    var plainAvoid = {
      wealth: '钱上的事别急：先留 3–6 个月应急金，不担保、不跟风投资。',
      career: '工作上别硬扛：压力大时先分权，别在情绪高点辞职。',
      family: '家里的事别憋着：把期待说清楚，别用冷战解决问题。',
      love: '关系里别猜：有需求直接说，给彼此留空间。',
      health: '身体别透支：睡眠优先，情绪要有出口，别靠硬撑。'
    }[lowest ? lowest.key : 'health'];
    return {
      headline: '你是' + ctx.dayGan + ctx.dayElement + '，' + personality.image + '，' + ctx.strength.label + '。',
      you: personality.summary,
      now: plan.actions[0] ? plan.actions[0].text : '',
      avoid: plainAvoid,
      action: plan.weeks[0].tasks[0] ? plan.weeks[0].tasks[0].text : '',
      motto: plan.motto,
      scores: scores
    };
  }

  function buildPersonality(ctx) {    var dm = BZ.TEXT.dayMaster[ctx.dayGan];
    var dom = ctx.stats.dominant;
    var domText = dom ? BZ.TEXT.shishen[dom].desc : '';
    var strongText = ctx.strength.pct >= 53
      ? '日主偏旺，主观能动性强，遇事更愿意自己拿主意；需留意固执与过度用力。'
      : ctx.strength.pct <= 46
        ? '日主偏弱，感受力与配合度高，善借外力；需留意边界感与决断力。'
        : '日主中和，进退较有弹性，关键在于把节奏握在自己手里。';
    return {
      title: dm.title,
      image: dm.image,
      summary: dm.summary,
      strengths: dm.strengths,
      weaknesses: dm.weaknesses,
      career: dm.career,
      dominant: dom,
      dominantText: domText,
      strengthText: strongText,
      wealthHint: dm.wealth,
      healthHint: dm.health,
      classicQuote: BZ.GAN_NATURE ? BZ.GAN_NATURE[ctx.dayGan].quote : '',
      classicSource: BZ.GAN_NATURE ? BZ.GAN_NATURE[ctx.dayGan].source : ''
    };
  }

  /* ---------------- 主计算 ---------------- */
  function compute(input) {
    if (!root.Solar || !root.Lunar) throw new Error('历法库未加载');
    var y = +input.year, m = +input.month, d = +input.day, h = +input.hour, mi = +input.minute;
    var calendar = input.calendar === 'lunar' ? 'lunar' : 'solar';
    var leap = !!input.leap;
    var gender = input.gender === 'female' ? 'female' : 'male';
    var hourUnknown = !!input.hourUnknown;
    if (hourUnknown) { h = 12; mi = 0; }

    if (!isFinite(y) || !isFinite(m) || !isFinite(d) || !isFinite(h) || !isFinite(mi)) {
      throw new Error('请完整填写出生年月日与时间');
    }

    var clockSolar;
    if (calendar === 'lunar') {
      if (y < 1900 || y > 2100) throw new Error('年份请填写 1900–2100 之间');
      if (m < 1 || m > 12) throw new Error('农历月份请选择 1–12 月');
      if (leap) {
        var ly = root.LunarYear.fromYear(y);
        var leapMonth = ly.getLeapMonth();
        if (leapMonth !== m) throw new Error('该农历年没有闰' + m + '月');
        m = -m;
      }
      var lm = root.LunarMonth.fromYm(y, m);
      if (!lm) throw new Error('该农历月份不存在');
      if (d < 1 || d > lm.getDayCount()) throw new Error('农历日期超出该月天数');
      clockSolar = root.Lunar.fromYmdHms(y, m, d, h, mi, 0).getSolar();
    } else {
      validateSolar(y, m, d, h, mi);
      clockSolar = root.Solar.fromYmdHms(y, m, d, h, mi, 0);
    }

    var trueInfo = null;
    var solar = clockSolar;
    if (input.trueSolar && input.longitude != null && input.longitude !== '') {
      var lng = +input.longitude;
      if (!isFinite(lng) || lng < 60 || lng > 150) throw new Error('经度请填写 60–150 之间');
      var eot = equationOfTime(clockSolar.getYear(), clockSolar.getMonth(), clockSolar.getDay());
      var delta = (lng - 120) * 4 + eot;
      var ms = Date.UTC(clockSolar.getYear(), clockSolar.getMonth() - 1, clockSolar.getDay(), clockSolar.getHour(), clockSolar.getMinute(), 0) + delta * 60000;
      var adj = new Date(ms);
      solar = root.Solar.fromYmdHms(adj.getUTCFullYear(), adj.getUTCMonth() + 1, adj.getUTCDate(), adj.getUTCHours(), adj.getUTCMinutes(), adj.getUTCSeconds());
      trueInfo = { delta: delta, longitude: lng, text: solar.toYmdHms() };
    }

    var lunar = solar.getLunar();
    var ec = lunar.getEightChar();
    var sect = Number(input.sect) === 2 ? 2 : 1;
    ec.setSect(sect);

    var pillars = {
      year: { key: 'year', name: '年柱', gan: ec.getYearGan(), zhi: ec.getYearZhi(), shishenGan: ec.getYearShiShenGan(), hide: ec.getYearHideGan(), hideSS: ec.getYearShiShenZhi(), nayin: ec.getYearNaYin(), dishi: ec.getYearDiShi(), xunkong: ec.getYearXunKong() },
      month: { key: 'month', name: '月柱', gan: ec.getMonthGan(), zhi: ec.getMonthZhi(), shishenGan: ec.getMonthShiShenGan(), hide: ec.getMonthHideGan(), hideSS: ec.getMonthShiShenZhi(), nayin: ec.getMonthNaYin(), dishi: ec.getMonthDiShi(), xunkong: ec.getMonthXunKong() },
      day: { key: 'day', name: '日柱', gan: ec.getDayGan(), zhi: ec.getDayZhi(), shishenGan: '日主', hide: ec.getDayHideGan(), hideSS: ec.getDayShiShenZhi(), nayin: ec.getDayNaYin(), dishi: ec.getDayDiShi(), xunkong: ec.getDayXunKong() },
      time: { key: 'time', name: '时柱', gan: ec.getTimeGan(), zhi: ec.getTimeZhi(), shishenGan: ec.getTimeShiShenGan(), hide: ec.getTimeHideGan(), hideSS: ec.getTimeShiShenZhi(), nayin: ec.getTimeNaYin(), dishi: ec.getTimeDiShi(), xunkong: ec.getTimeXunKong() }
    };

    var dayGan = pillars.day.gan;
    var dayElement = ganElement(dayGan);
    var elements = elementScores(pillars);
    var stats = shishenStats(pillars, dayGan);
    stats.dominant = Object.keys(stats.counts).sort(function (a, b) { return stats.counts[b] - stats.counts[a]; })[0];

    /* 日主强弱 */
    var same = elements.byElement[dayElement].raw + elements.byElement[BZ.BEING_SHENG[dayElement]].raw;
    var strengthPct = pct(same, elements.total);
    var strengthLabel = strengthPct >= 62 ? '身旺' : strengthPct >= 53 ? '偏旺' : strengthPct >= 46 ? '中和' : strengthPct >= 37 ? '偏弱' : '身弱';
    var deLing = zhiElement(pillars.month.zhi) === dayElement || zhiElement(pillars.month.zhi) === BZ.BEING_SHENG[dayElement];
    var deDi = ['year', 'month', 'day', 'time'].some(function (k) {
      var e = zhiElement(pillars[k].zhi);
      return e === dayElement || e === BZ.BEING_SHENG[dayElement];
    });
    var deShi = ['year', 'month', 'time'].filter(function (k) {
      var e = ganElement(pillars[k].gan);
      return e === dayElement || e === BZ.BEING_SHENG[dayElement];
    }).length >= 2;

    /* 喜用参考 */
    var yin = BZ.BEING_SHENG[dayElement], bi = dayElement, shi = BZ.SHENG[dayElement], cai = BZ.KE[dayElement], guan = BZ.BEING_KE[dayElement];
    var favor = [], avoid = [], favorReasons = [];
    if (strengthPct >= 53) {
      var order = [cai, guan, shi].sort(function (a, b) { return elements.byElement[a].raw - elements.byElement[b].raw; });
      favor = order.slice(0, 2);
      avoid = [yin, bi];
      favorReasons.push('日主' + strengthLabel + '，宜以财、官、食伤“克泄耗”为用，先取局中最弱的一环补之。');
    } else if (strengthPct <= 46) {
      favor = elements.byElement[yin].raw <= elements.byElement[bi].raw ? [yin, bi] : [bi, yin];
      avoid = [cai, guan, shi];
      favorReasons.push('日主' + strengthLabel + '，宜以印、比“生扶”为用，先固本再图进取。');
    } else {
      favor = [];
      BZ.WUXING.forEach(function (e) { if (elements.byElement[e].pct < 12) favor.push(e); });
      if (!favor.length) favor = [BZ.BEING_SHENG[dayElement]];
      avoid = [];
      favorReasons.push('日主中和，以调候、通关为主，五行不宜偏枯。');
    }
    if (['亥', '子', '丑'].indexOf(pillars.month.zhi) >= 0 && elements.byElement['火'].pct < 12) {
      if (favor.indexOf('火') < 0 && avoid.indexOf('火') < 0) {
        favor.push('火');
        favorReasons.push('生于寒月，火力偏弱，调候喜火以暖局。');
      } else if (avoid.indexOf('火') >= 0) {
        favorReasons.push('生于寒月，调候需火，但火在忌神之列，宜以环境、作息与饮食暖局，不宜过度催旺。');
      }
    }
    if (['巳', '午', '未'].indexOf(pillars.month.zhi) >= 0 && elements.byElement['水'].pct < 12) {
      if (favor.indexOf('水') < 0 && avoid.indexOf('水') < 0) {
        favor.push('水');
        favorReasons.push('生于炎月，水气偏弱，调候喜水以润局。');
      } else if (avoid.indexOf('水') >= 0) {
        favorReasons.push('生于炎月，调候需水，但水在忌神之列，宜以环境与作息润燥，不宜过度催旺。');
      }
    }
    var favorSet = favor.slice(), avoidSet = avoid.slice();
    var favor2 = favorSet.slice(1);

    /* 关系与神煞 */
    var relations = buildRelations(pillars, pillars.month.zhi);
    var shensha = buildShensha(pillars);

    /* 财运定位 */
    var caiElement = cai;
    var caiPos = [];
    var caiKu = null;
    var kuMap = { 木: '未', 火: '戌', 土: '辰', 金: '丑', 水: '辰' };
    ['year', 'month', 'day', 'time'].forEach(function (k) {
      var p = pillars[k];
      var hit = shishen(dayGan, p.gan) === '正财' || shishen(dayGan, p.gan) === '偏财' ||
        p.hide.some(function (hg) { return shishen(dayGan, hg) === '正财' || shishen(dayGan, hg) === '偏财'; });
      if (hit) caiPos.push(PILLAR_NAME[k]);
      if (p.zhi === kuMap[caiElement] && !caiKu) caiKu = p.zhi;
    });
    var caiChong = relations.chong.some(function (c) {
      return caiPos.some(function (label) { return label === PILLAR_NAME[c.a] || label === PILLAR_NAME[c.b]; });
    });

    var currentYear = input.currentYear || new Date().getFullYear();
    var ctx = {
      dayGan: dayGan, dayElement: dayElement, elements: elements, stats: stats,
      strength: { pct: strengthPct, label: strengthLabel, deLing: deLing, deDi: deDi, deShi: deShi },
      favor: favorSet, avoid: avoidSet, favor2: favor2,
      relations: relations, caiElement: caiElement, caiPos: caiPos, caiKu: caiKu, caiChong: caiChong,
      dayZhi: pillars.day.zhi, monthZhi: pillars.month.zhi, currentYear: currentYear,
      gender: gender, pillars: pillars, order: ['year', 'month', 'day', 'time'], shensha: shensha,
      hourUnknown: hourUnknown
    };

    var dayun = buildDayun(ec, gender, ctx);
    ctx.dayun = dayun;
    var timeline = buildTimeline(ctx, dayun);
    var wealth = buildWealth(ctx);
    var health = buildHealth(ctx);
    var career = buildCareer(ctx, dayun);
    var family = buildFamily(ctx);
    var love = buildLove(ctx);
    love.marriage = buildMarriage(ctx, love);
    var personality = buildPersonality(ctx);
    var analyses = { wealth: wealth, health: health, career: career, family: family, love: love };
    var mangpai = buildMangpai(ctx, analyses);
    var plan = buildPlan(ctx, analyses, dayun);
    var quick = buildQuick(ctx, analyses, plan, personality);

    var currentDayun = dayun.list.filter(function (d) { return d.current; })[0] || null;
    var currentLiunian = null;
    if (currentDayun) currentLiunian = currentDayun.liunian.filter(function (n) { return n.current; })[0] || null;
    if (!currentLiunian) {
      var gzNow = yearGanzhi(currentYear);
      currentLiunian = { year: currentYear, age: currentYear - clockSolar.getYear() + 1, ganzhi: gzNow, shishen: shishen(dayGan, gzNow[0]), score: scoreGanzhi(gzNow, ctx), current: true };
    }

    /* 格局 */
    var monthMain = BZ.ZHI_HIDE[pillars.month.zhi][0];
    var monthSS = shishen(dayGan, monthMain);
    var geju;
    if (monthSS === '比肩') {
      geju = '建禄格';
    } else if (monthSS === '劫财') {
      var ren = (BZ.SHENSHA.yangren.map[dayGan] || []);
      geju = ren.indexOf(pillars.month.zhi) >= 0 ? '阳刃格' : '月劫格';
    } else {
      geju = monthSS + '格';
    }
    var gejuText = GEJU_TEXT[geju] || '';

    /* 五行缺失与最旺 */
    var missing = BZ.WUXING.filter(function (e) { return elements.byElement[e].pct < 3; });
    var strongest = BZ.WUXING.slice().sort(function (a, b) { return elements.byElement[b].pct - elements.byElement[a].pct; })[0];
    var weakest = BZ.WUXING.slice().sort(function (a, b) { return elements.byElement[a].pct - elements.byElement[b].pct; })[0];

    var summary = [];
    summary.push('日主' + dayGan + '（' + BZ.GAN_YINYANG[dayGan] + dayElement + '），生于' + pillars.month.zhi + '月，' + strengthLabel + '（同类约占 ' + strengthPct.toFixed(0) + '%）。');
    summary.push('格局取“' + geju + '”：' + gejuText);
    summary.push('喜用参考：' + (favorSet.length ? favorSet.join('、') : '以调候为主') + '；忌神参考：' + (avoidSet.length ? avoidSet.join('、') : '不明显') + '。');
    summary.push('财运：' + wealth.grade + '（' + wealth.score + ' 分）。' + (wealth.highlights[0] || ''));
    summary.push('事业：' + career.grade + '（' + career.score + ' 分）。' + (career.highlights[0] || ''));
    summary.push('家庭：' + family.grade + '（' + family.score + ' 分）。' + (family.highlights[0] || ''));
    summary.push('感情：' + love.grade + '（' + love.score + ' 分）。' + (love.highlights[0] || ''));
    var issueOrgans = health.organs.filter(function (o) { return o.state !== '平和'; }).map(function (o) { return o.organ; });
    summary.push('健康：' + health.grade + '（' + health.score + ' 分）。' + (issueOrgans.length ? '重点留意' + issueOrgans.join('、') + '。' : '五行较为均衡，以日常养护为主。'));
    if (currentDayun) summary.push('当前大运 ' + currentDayun.ganzhi + '（' + currentDayun.startYear + '–' + currentDayun.endYear + '，' + currentDayun.shishen + '），流年 ' + currentLiunian.ganzhi + '。');

    return {
      ok: true,
      input: {
        name: input.name || '', gender: gender, calendar: calendar, leap: leap,
        year: +input.year, month: +input.month, day: +input.day, hour: h, minute: mi,
        trueSolar: !!input.trueSolar, longitude: input.longitude, city: input.city || '',
        sect: sect, hourUnknown: hourUnknown
      },
      meta: {
        clock: clockSolar.toYmdHms(),
        solar: solar.toYmdHms(),
        lunar: lunar.toString(),
        lunarFull: lunar.getYearInChinese() + '年' + lunar.getMonthInChinese() + '月' + lunar.getDayInChinese(),
        shengxiao: lunar.getYearShengXiao(),
        hourUnknown: hourUnknown,
        trueSolar: trueInfo,
        jieqi: lunar.getPrevJieQi() ? lunar.getPrevJieQi().getName() + ' ' + lunar.getPrevJieQi().getSolar().toYmdHms() : '',
        nextJieqi: lunar.getNextJieQi() ? lunar.getNextJieQi().getName() + ' ' + lunar.getNextJieQi().getSolar().toYmdHms() : ''
      },
      pillars: pillars,
      order: ['year', 'month', 'day', 'time'],
      dayGan: dayGan,
      dayElement: dayElement,
      elements: elements,
      strength: { pct: strengthPct, label: strengthLabel, deLing: deLing, deDi: deDi, deShi: deShi, same: same, total: elements.total },
      favor: favorSet,
      avoid: avoidSet,
      favorReasons: favorReasons,
      stats: stats,
      relations: relations,
      shensha: shensha,
      caiPos: caiPos,
      caiKu: caiKu,
      caiChong: caiChong,
      caiElement: caiElement,
      geju: geju,
      gejuText: gejuText,
      missing: missing,
      strongest: strongest,
      weakest: weakest,
      taiyuan: ec.getTaiYuan(),
      minggong: ec.getMingGong(),
      shengong: ec.getShenGong(),
      dayun: dayun,
      timeline: timeline,
      mangpai: mangpai,
      currentDayun: currentDayun,
      currentLiunian: currentLiunian,
      wealth: wealth,
      career: career,
      family: family,
      love: love,
      health: health,
      personality: personality,
      plan: plan,
      quick: quick,
      key: [pillars.year.gan + pillars.year.zhi, pillars.month.gan + pillars.month.zhi, pillars.day.gan + pillars.day.zhi, pillars.time.gan + pillars.time.zhi, gender, hourUnknown ? 'nu' : 'exact'].join('-'),
      summary: summary
    };
  }

  root.BZEngine = {
    compute: compute,
    shishen: shishen,
    elementScores: elementScores,
    isChong: isChong,
    isHe: isHe,
    version: '1.0.0'
  };
})(typeof window !== 'undefined' ? window : globalThis);

