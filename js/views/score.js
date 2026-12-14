/*
 * 綴り — 作品の採点の画面（面白さ・奇抜さ・売れるか）
 * 開くとすぐ、端末の中で文章の形から採点する（NS.Scoring）。「AI でくわしく採点」で Claude に原稿を読んでもらうこともできる（NS.AI.scoreNovel）。
 * 「売れるか」が5.0点以上なら「売れる可能性あり」。採点の記録は作品に30件まで残す（project.scoreLog・project.scoreAi）。
 */
(function (NS) {
  'use strict';
  const UI = NS.UI;
  const { h, icon, btn, clear, toast } = UI;

  const AXES = [
    { id: 'fun', label: '面白さ', desc: '冒頭の引き・感情の起伏・人物・読みやすさ' },
    { id: 'novelty', label: '奇抜さ', desc: '題材・世界の決まり・語り方の新しさ' },
    { id: 'market', label: '売れるか', desc: '面白さ・つかみ・題材の需要・分量' },
  ];
  const CONF = { low: '低い（短い・途中まで）', medium: 'ふつう', high: '高い' };
  const fmt = (v) => (Number.isFinite(v) ? v.toFixed(1) : '—');

  /** 0〜10 の棒。tick：5.0点（売れる可能性ありの線）の目盛りを付ける */
  function bar(value, tick, label) {
    return h('div', { class: 'sc-bar', role: 'img', 'aria-label': label || `10点中${fmt(value)}点` },
      h('span', { class: 'sc-fill', style: { width: Math.max(0, Math.min(100, value * 10)) + '%' } }),
      tick ? h('span', { class: 'sc-tick', title: '5.0点（売れる可能性ありの線）' }) : null);
  }

  function card(axis, value, sub) {
    return h('div', { class: 'sc-card' + (axis.id === 'market' ? ' sc-card-market' : '') },
      h('div', { class: 'sc-card-label' }, axis.label),
      h('div', { class: 'sc-num' }, h('span', { class: 'sc-big' }, fmt(value)), h('span', { class: 'sc-of' }, '／10')),
      bar(value, axis.id === 'market', `${axis.label}：10点中${fmt(value)}点`),
      h('div', { class: 'sc-card-desc' }, sub || axis.desc));
  }

  function verdictBox(market) {
    const v = NS.Scoring.verdict(market);
    return h('div', { class: 'sc-verdict ' + (v.ok ? 'ok' : 'ng'), role: 'status' },
      icon(v.ok ? 'trophy' : 'info', 24),
      h('div', null,
        h('strong', null, v.label),
        h('div', { class: 'small' }, v.ok ? `「売れるか」${fmt(market)}点（5.0点以上で「売れる可能性あり」）` : `「売れるか」${fmt(market)}点。あと${fmt(v.gap)}点で「売れる可能性あり」（5.0点以上）`)));
  }

  function workLinks(w) {
    return h('span', { class: 'sc-src' }, '出典：', ...(w.src || []).map((s, i) => [i ? '／' : '', h('a', { href: s.u, target: '_blank', rel: 'noopener noreferrer' }, s.t)]).flat());
  }

  function workCard(w, extra) {
    return h('div', { class: 'sc-work' },
      h('div', { class: 'sc-work-title' }, h('strong', null, `『${w.title}』`), h('span', { class: 'muted small' }, ` ${w.author}（${w.label}・${w.year}年）`)),
      extra || null,
      w.why ? h('p', { class: 'small' }, h('span', { class: 'muted' }, '売れた理由：'), w.why) : null,
      w.facts ? h('p', { class: 'small muted' }, w.facts) : null,
      workLinks(w));
  }

  function list(items, cls) {
    return h('ul', { class: 'sc-list' + (cls ? ' ' + cls : '') }, items.map((x) => h('li', null, x)));
  }

  /** 採点の記録に足す（端末の採点は、前回と同じ結果なら足さない） */
  function record(p, entry) {
    if (!Array.isArray(p.scoreLog)) p.scoreLog = [];
    if (entry.kind === 'quick') {
      const last = [...p.scoreLog].reverse().find((x) => x.kind === 'quick' && x.scope === entry.scope && x.chapter === entry.chapter);
      if (last && last.chars === entry.chars && last.fun === entry.fun && last.novelty === entry.novelty && last.market === entry.market) return;
    }
    p.scoreLog.push(entry);
    if (p.scoreLog.length > 30) p.scoreLog.splice(0, p.scoreLog.length - 30);
    NS.App.touch();
  }

  function open(opts) {
    const App = NS.App;
    const p = App.project;
    if (!p || !NS.Scoring) return;
    opts = opts || {};
    const cur = App.currentChapter ? App.currentChapter() : null;
    // ふだんは全話を採点する（表示中の話だけにも切り替えられる）
    let scope = opts.scope === 'chapter' && cur ? 'chapter' : 'all';
    let controller = null;
    let quick = null;

    const body = h('div', { class: 'score' });
    const scopeRow = h('div', { class: 'sc-scope chips', role: 'radiogroup', 'aria-label': '採点する範囲' });
    const quickBox = h('section', { class: 'sc-quick', 'aria-live': 'polite' });
    const aiBox = h('section', { class: 'sc-ai' });
    const histBox = h('section', { class: 'sc-hist' });
    const refBox = h('section', { class: 'sc-ref' });
    body.append(scopeRow, quickBox, aiBox, histBox, refBox);
    UI.modal({ title: '作品の採点', wide: true, body, onClose: () => { if (controller) controller.abort(); } });

    const chapterOpt = () => (scope === 'chapter' && cur ? { chapterId: cur.id } : {});
    const chapterNo = cur ? p.chapters.indexOf(cur) + 1 : 0;

    function drawScope() {
      clear(scopeRow);
      const total = p.chapters.reduce((n, c) => n + (NS.Text.countChars ? NS.Text.countChars(c.body || '') : (c.body || '').length), 0);
      const opt = (id, label) => h('button', {
        type: 'button', class: 'chip' + (scope === id ? ' active' : ''), role: 'radio', 'aria-checked': String(scope === id),
        onclick: () => { if (scope === id || (controller && !controller.signal.aborted)) return; scope = id; drawScope(); runQuick(); drawAi(); },
      }, label);
      scopeRow.append(h('span', { class: 'small muted' }, '範囲：'), opt('all', `全話（${p.chapters.length}話・${UI.fmtNum(total)}字）`));
      if (cur) scopeRow.append(opt('chapter', `表示中の話（第${chapterNo}話「${cur.title || ''}」）`));
    }

    async function runQuick() {
      clear(quickBox);
      quickBox.append(h('p', { class: 'muted small' }, '採点しています…'));
      await UI.afterPaint();
      let r;
      try {
        r = NS.Scoring.score(p, chapterOpt());
      } catch (e) {
        clear(quickBox);
        quickBox.append(h('p', { class: 'sc-error' }, '採点できませんでした：' + (e && e.message ? e.message : e)));
        return;
      }
      quick = r;
      clear(quickBox);
      if (!r.chars) {
        quickBox.append(h('div', { class: 'empty small' }, icon('pen', 22), h('p', null, 'まだ本文がありません。少し書いてから採点してみましょう。')));
        return;
      }
      record(p, { at: r.at, kind: 'quick', scope: r.scope, chapter: r.scope === 'chapter' && cur ? cur.title || '' : '', chars: r.chars, fun: r.scores.fun, novelty: r.scores.novelty, market: r.scores.market });
      quickBox.append(
        h('h3', null, '端末での採点', h('span', { class: 'sc-sub' }, '（文章の形から数えた目安・この端末の中だけで計算）')),
        verdictBox(r.scores.market),
        h('div', { class: 'sc-cards' }, AXES.map((a) => card(a, r.scores[a.id]))),
        h('p', { class: 'small muted sc-meta' }, `${UI.fmtNum(r.chars)}字・${r.chapters}話・${r.kindLabel}・確かさ：${CONF[r.confidence]}` + (r.tags.length ? `・題材：${r.tags.map((t) => t.label).join('、')}` : '')),
        r.notes.length ? h('div', { class: 'sc-notes small' }, r.notes.map((n) => h('p', null, icon('info', 14), ' ', n))) : null,
        r.tips.length ? h('div', { class: 'sc-block' }, h('h4', null, '伸ばすとよい所'), list(r.tips.map((t) => [
          h('strong', null, t.label), h('span', { class: 'sc-axis' }, NS.Scoring.AXES[t.axis]), h('div', null, t.text),
          t.ref ? h('div', { class: 'small muted' }, `参考：『${t.ref.title}』— ${t.ref.why}`) : null,
        ]))) : null,
        r.strengths.length ? h('div', { class: 'sc-block' }, h('h4', null, '良いところ'), list(r.strengths.map((s) => [h('strong', null, s.label), h('span', { class: 'small muted' }, `（${s.detail}）`)]))) : null,
        r.similar.length ? h('div', { class: 'sc-block' }, h('h4', null, '題材が近い人気作'), h('div', { class: 'sc-works' }, r.similar.map((w) => workCard(w, h('div', { class: 'chips' }, w.shared.map((t) => h('span', { class: 'chip static' }, t))))))) : null,
        h('details', { class: 'sc-block sc-parts' }, h('summary', null, '項目ごとの内訳'),
          h('div', { class: 'sc-parts-grid' }, AXES.map((a) => h('div', { class: 'sc-part-col' },
            h('h5', null, `${a.label} ${fmt(r.scores[a.id])}`),
            r.parts[a.id].map((pt) => h('div', { class: 'sc-part' },
              h('div', { class: 'sc-part-head' }, h('span', null, pt.label), h('span', { class: 'sc-part-w muted' }, `重み${Math.round(pt.weight * 100)}`)),
              bar(pt.value * 10, false, `${pt.label}：${Math.round(pt.value * 100)}%`),
              h('div', { class: 'small muted' }, pt.detail + (pt.shrunk ? '（短いので割り引き）' : ''))))))),
          h('p', { class: 'small muted' }, '項目の値（0〜100%）に重みを掛けて平均し、厳しめの曲線で10点満点にしています（平均6割で約4.9点、8割で約7.3点、9割で約8.6点）。')));
    }

    function drawAi() {
      clear(aiBox);
      const AI = NS.AI;
      aiBox.append(h('h3', null, 'AI でくわしく採点', h('span', { class: 'sc-sub' }, '（Claude が原稿を読んで、理由つきで採点）')));
      const last = p.scoreAi && (scope === 'all' ? p.scoreAi.scope === 'all' : p.scoreAi.scope === 'chapter' && cur && p.scoreAi.chapter === (cur.title || ''));
      if (!AI || !AI.hasKey()) {
        aiBox.append(h('p', { class: 'small muted' }, 'AI で採点するには、Anthropic の API キーを登録してください（設定 → AI）。キーはこの端末にだけ保存します。'),
          btn('API キーを登録する', { icon: 'lock', small: true, onClick: () => { document.querySelectorAll('.modal-overlay').forEach((o) => o.remove()); App.openSettings('ai'); } }));
      } else {
        const status = h('div', { class: 'small muted sc-ai-status', 'aria-live': 'polite' });
        const go = btn(last ? 'AI でもう一度採点する' : 'AI でくわしく採点する', { icon: 'sparkles', primary: !last, small: true });
        const stop = btn('中止', { small: true, ghost: true, onClick: () => controller && controller.abort() });
        stop.hidden = true;
        go.addEventListener('click', async () => {
          if (controller) return;
          if (!quick || !quick.chars) { toast('採点する本文がありません'); return; }
          controller = new AbortController();
          go.disabled = true;
          stop.hidden = false;
          status.textContent = 'AI が原稿を読んでいます…（長い作品は数分かかることがあります）';
          let n = 0;
          try {
            const res = await AI.scoreNovel(p, Object.assign({ quick, signal: controller.signal, onText: (snap) => { n = snap.length; status.textContent = `AI が採点を書いています…（${UI.fmtNum(n)}字）`; } }, chapterOpt()));
            p.scoreAi = res;
            record(p, { at: res.at, kind: 'ai', scope: res.scope, chapter: res.chapter, chars: res.chars, fun: res.fun.score, novelty: res.novelty.score, market: res.market.score });
            App.touch();
            toast('AI の採点が届きました');
            drawAi();
            drawHist();
          } catch (e) {
            status.textContent = '';
            const msg = e && e.message ? e.message : String(e);
            if (!/キャンセル/.test(msg)) toast('AI で採点できませんでした：' + msg, 'error');
          } finally {
            controller = null;
            if (go.isConnected) { go.disabled = false; stop.hidden = true; }
          }
        });
        aiBox.append(h('p', { class: 'small muted' }, `本文と設定資料が Anthropic の API に送信されます（長い作品は話ごとに途中を省きます）。料金は API キーの持ち主にかかります。基準にした人気作${NS.Scoring.WORKS.length}作の一覧も一緒に送り、物差しにしてもらいます。`),
          h('div', { class: 'row sc-ai-actions' }, go, stop), status);
      }
      if (last) aiBox.append(aiResult(p.scoreAi));
    }

    function aiResult(a) {
      const byTitle = new Map(NS.Scoring.WORKS.map((w) => [w.title, w]));
      return h('div', { class: 'sc-ai-result' },
        h('p', { class: 'small muted' }, `${UI.fmtDate(a.at, true)} の AI 採点・${a.scope === 'chapter' ? `「${a.chapter}」` : '全話'}・${UI.fmtNum(a.chars)}字・確かさ：${CONF[a.confidence]}`),
        verdictBox(a.market.score),
        h('div', { class: 'sc-cards' }, AXES.map((x) => card(x, a[x.id].score, a[x.id].reason))),
        a.logline ? h('p', { class: 'sc-logline' }, h('span', { class: 'muted small' }, 'ひと言でいうと：'), a.logline) : null,
        a.strengths.length ? h('div', { class: 'sc-block' }, h('h4', null, '良いところ'), list(a.strengths)) : null,
        a.weaknesses.length ? h('div', { class: 'sc-block' }, h('h4', null, '弱いところ'), list(a.weaknesses)) : null,
        a.advice.length ? h('div', { class: 'sc-block' }, h('h4', null, '直し方の提案'), list(a.advice)) : null,
        a.similar.length ? h('div', { class: 'sc-block' }, h('h4', null, '近い人気作'), h('div', { class: 'sc-works' }, a.similar.map((s) => {
          const w = byTitle.get(s.title);
          return w ? workCard(w, h('p', { class: 'small' }, h('span', { class: 'muted' }, '近いところ：'), s.why)) : null;
        }))) : null,
        a.target ? h('p', { class: 'small' }, h('span', { class: 'muted' }, '合う読者と出し方：'), a.target) : null,
        a.note ? h('p', { class: 'small muted' }, a.note) : null);
    }

    function drawHist() {
      clear(histBox);
      const log = Array.isArray(p.scoreLog) ? p.scoreLog.slice().reverse().slice(0, 12) : [];
      if (!log.length) return;
      histBox.append(h('details', { class: 'sc-block' }, h('summary', null, `これまでの採点（${p.scoreLog.length}件）`),
        h('div', { class: 'sc-table-wrap' }, h('table', { class: 'sc-table' },
          h('thead', null, h('tr', null, ['日時', '採点', '範囲', '字数', '面白さ', '奇抜さ', '売れるか'].map((t) => h('th', { scope: 'col' }, t)))),
          h('tbody', null, log.map((x) => h('tr', null,
            h('td', null, UI.fmtDate(x.at, true)), h('td', null, x.kind === 'ai' ? 'AI' : '端末'), h('td', null, x.scope === 'chapter' ? x.chapter || '1話' : '全話'),
            h('td', { class: 'num' }, UI.fmtNum(x.chars)), h('td', { class: 'num' }, fmt(x.fun)), h('td', { class: 'num' }, fmt(x.novelty)),
            h('td', { class: 'num' + (x.market >= NS.Scoring.THRESHOLD ? ' sc-pass' : '') }, fmt(x.market)))))))));
    }

    function drawRef() {
      clear(refBox);
      const W = NS.Scoring.WORKS;
      refBox.append(
        h('details', { class: 'sc-block' }, h('summary', null, `基準にした人気作（${W.length}作）`),
          h('p', { class: 'small muted' }, '本屋大賞・直木賞などの受賞作と、累計部数の大きいライトノベル・Web 発の作品です。受賞歴・部数は、それぞれの出典が発表した時点のもの。「売れた理由」は、この採点のためにまとめた分析です。'),
          h('div', { class: 'sc-works' }, W.map((w) => workCard(w, h('p', { class: 'small' }, w.hook))))),
        h('details', { class: 'sc-block' }, h('summary', null, '採点のしかた'),
          list([
            '「面白さ」は、冒頭の引き（はじめの400字）・会話と地の文の釣り合い・読みやすさと表記・感情や対立の起伏・話の終わりの引き・人物の立ち方を数えます。',
            '「奇抜さ」は、題材の珍しさ（よく見る題材ほど低い）・世界の決まりと代償、または専門の題材の厚み・よく見る型（転生のきっかけ、ステータス画面など）の少なさ・言葉の幅とたとえ・語り方の工夫を数えます。',
            '「売れるか」は、面白さ・つかみ（冒頭・題名・あらすじ）・題材の需要・新しさの程よさ（奇抜さ6〜8点がいちばん売りやすい目安）・人物・読みやすさ・分量を合わせます。5.0点以上で「売れる可能性あり」です。',
            '読みやすさの目安は、一文の平均35字前後・漢字20〜35%（森岡健二の目安）。編集者や新人賞の下読みが見る点（冒頭の誤字や読みにくさで読むのをやめられる、既視感は不利、人物が立っているか）を参考にしました。',
            `短い文章は良さを確かめきれないので、${UI.fmtNum(NS.Scoring.FULL_CHARS)}字に届くまで良い点を割り引きます。人気作の水準を8点台とするため、点は厳しめです。`,
            '端末での採点は、文章の形から数えた目安です。筋の面白さそのものは読めません。くわしくは「AI でくわしく採点」を使ってください。',
          ])));
    }

    drawScope();
    runQuick().then(() => { drawAi(); drawHist(); });
    drawRef();
  }

  NS.ScoreView = { open };
})(window.Tsuzuri = window.Tsuzuri || {});
