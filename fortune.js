/**
 * 線の強さ(0〜100)から占い文を作る。純粋な関数のみ。
 * 文章はエンターテインメント用の一般的な手相解釈をもとにしています。
 */
(function (root) {
  const LINE_TEXTS = {
    heart: {
      name: '感情線',
      strong: '人への思いやりが深く、大切な人とは気持ちを素直に分かち合える傾向があります。恋愛運も良好です。',
      normal: '感情と理性のバランスがよく、人間関係を穏やかに築けるでしょう。',
      weak:   '感情を表に出すのが少し苦手かもしれません。信頼できる人から少しずつ心を開いてみてください。',
    },
    head: {
      name: '頭脳線',
      strong: '物事を論理的に考え、計画を立てて進めるのが得意です。学ぶ意欲も高いでしょう。',
      normal: '柔軟な思考を持ち、状況に応じて判断できます。',
      weak:   '直感を大切にするタイプです。考えすぎるより、まず行動してみると道が開けるかもしれません。',
    },
    life: {
      name: '生命線',
      strong: '活力に満ちており、体力と気力の回復も早いタイプです。健康管理を意識するとさらに充実します。',
      normal: '穏やかで安定したペースで日々を過ごせるでしょう。',
      weak:   '疲れを感じやすいかもしれません。十分な休息と規則正しいリズムを大切にしてください。',
    },
    fate: {
      name: '運命線',
      strong: '自分の進む道がはっきりしており、目標に向かって努力を積み重ねられるタイプです。',
      normal: '周囲の流れを見ながら、自分に合った道を選べるでしょう。',
      weak:   '進路や方向性がまだ定まっていない時期かもしれません。いろいろな経験が道しるべになります。',
    },
    marriage: {
      name: '結婚線',
      strong: '結婚線がはっきりしており、パートナーとの縁が深い傾向があります。長く続く関係に恵まれやすいでしょう。',
      normal: '結婚線が見られ、人生の節目で大切な人との縁が結ばれるかもしれません。',
      weak:   '結婚線は控えめです。焦らず、自分らしく過ごす中で良い出会いが訪れるでしょう。',
    },
  };

  function levelOf(score) {
    if (score >= 30) return 'strong';
    if (score >= 15) return 'normal';
    return 'weak';
  }

  function titleOf(scores) {
    const heart = levelOf(scores.heart.score) === 'strong';
    const head = levelOf(scores.head.score) === 'strong';
    const fate = levelOf(scores.fate.score) === 'strong';
    if (heart && head) return '情熱と理性を兼ね備えたバランス型';
    if (heart) return '感情豊かで、情に厚いタイプ';
    if (head) return '冷静で、分析力のあるタイプ';
    if (fate) return '自分の道をしっかり歩むタイプ';
    return 'これから花開く大器晩成タイプ';
  }

  /**
   * @param {Object<string, {score:number}>} scores  key: heart / head / life / fate
   * @returns {{title:string, lines:Array, summary:string}}
   */
  function makeFortune(scores) {
    const lines = ['heart', 'head', 'life', 'fate', 'marriage'].map((key) => {
      const score = scores[key].score;
      const level = levelOf(score);
      return {
        key,
        name: LINE_TEXTS[key].name,
        score,
        level,
        text: LINE_TEXTS[key][level],
      };
    });
    const avg = lines.reduce((s, l) => s + l.score, 0) / lines.length;
    const summary = avg >= 25
      ? '全体的に線がはっきりしており、力強い運気を感じさせる手相です。'
      : avg >= 12
        ? '線の濃淡に個性があり、タイミングによって運気が変わりやすい手相です。'
        : '線が控えめな手相です。撮影条件を変えてもう一度試すと、結果が変わるかもしれません。';
    return { title: titleOf(scores), lines, summary };
  }

  const api = { makeFortune, levelOf, LINE_TEXTS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.Fortune = api;
})(typeof self !== 'undefined' ? self : globalThis);
