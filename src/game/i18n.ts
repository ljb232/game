export type Lang = "en" | "zh" | "ja";

export const LANGS: readonly Lang[] = ["en", "zh", "ja"];

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const COPY: Record<Lang, any> = {
  "en": {
    "html": "en",
    "page": "Don't Snip Yet!",
    "title": [
      "DON'T",
      "SNIP",
      "YET!"
    ],
    "name": "Don't Snip Yet!",
    "firstHoldTouch": "Hold screen, don't let go!",
    "firstHoldMouse": "Hold left click, don't let go!",
    "tapShort": "Keep holding!",
    "holdWaitFire": "Keep holding until it lights…",
    "releaseNow": "LET GO!",
    "holdOne": "Hold to start",
    "holdOneMouse": "Hold left click",
    "wait": "Not yet…",
    "level": [
      "LEVEL",
      "{n}"
    ],
    "levelIs": "Level {n}",
    "pre": "Level",
    "post": "",
    "cuts": "{n} to go",
    "holdTwo": "Hold and slide",
    "holdTwoMouse": "Hold click and slide",
    "holdThree": "Hold and slide",
    "holdThreeMouse": "Hold click and slide",
    "guide2": "Watch for bluffs, wait for fire!",
    "guide3Touch": "Hold and slide to pick a fuse",
    "guide3Mouse": "Hold click and slide to pick",
    "guide5Touch": "Hold and slide. Follow the spark!",
    "guide5Mouse": "Hold click. Follow the spark!",
    "tutEarly": [
      "TOO",
      "EARLY"
    ],
    "tutEarlySub": "Wait for real fire first",
    "tutLate": [
      "A BIT",
      "LATE"
    ],
    "tutLateSub": "Let go right when it lights",
    "tutHeld": [
      "HELD",
      "ON"
    ],
    "tutHeldSub": "Let go once it catches fire",
    "tutRetryTouch": "Free retry. Hold to try again.",
    "tutRetryMouse": "Free retry. Hold left click.",
    "twist": {
      "2": "Now it bluffs",
      "3": "Two bombs. Pick a side.",
      "4": "Don't mind the visitors",
      "5": "Three cowards. They run!",
      "6": "They run even faster",
      "7": "Two lighters, one real fire",
      "8": "They bluff together now",
      "9": "Three cowards, two lighters",
      "10": "BOSS: three on three",
      "rush": "Two bombs, short fuse",
      "trio": "Three cowards, short fuse",
      "twins": "Twin lighters are back",
      "crowd": "Three cowards, two lighters",
      "boss": "The boss is back, faster"
    },
    "slide": "Slide left or right",
    "slide3": "Slide left or right to switch",
    "chase": "Follow the spark!",
    "then": "Let go when one lights",
    "streak": "Streak",
    "best": "Best",
    "points": "Score",
    "ms": "ms",
    "sec": "s",
    "left": "Time left",
    "react": "Reaction {n} ms",
    "phew": [
      "PHEW!"
    ],
    "lucky": [
      "LUCKY!"
    ],
    "snipped": [
      "GOT",
      "IT!"
    ],
    "clean": [
      "CLEAN!"
    ],
    "cleared": [
      "CLEARED!"
    ],
    "bossDown": [
      "BOSS",
      "DOWN!"
    ],
    "nextIs": "Next: level",
    "nextPost": "",
    "early": [
      "TOO",
      "SOON"
    ],
    "earlyBy": "{n} s before it lit",
    "earlyYet": "It wasn't lit yet",
    "late": [
      "TOO",
      "LATE"
    ],
    "lateBy": "Missed by",
    "lateNear": "Only",
    "boom": [
      "BOOM!"
    ],
    "held": "You never let go",
    "wrong": [
      "WRONG",
      "ONE!"
    ],
    "litLeft": "The left one was lit",
    "litRight": "The right one was lit",
    "litMid": "The middle one was lit",
    "ranOff": "It ran off with the spark",
    "none": [
      "PICK",
      "ONE!"
    ],
    "noneSub": "Slide left or right first",
    "more": "{n} more to clear the level",
    "retry": "Hold to retry this level",
    "slower": "Hold to retry. A little slower.",
    "lastHeart": "Last heart! Hold to retry.",
    "gone": "No hearts left",
    "broke": "Interrupted. That one is free.",
    "hearts": "Hearts left: {n}",
    "plus": "Plus {n}",
    "target": "To beat",
    "passed": "You passed your friend!",
    "dare": "A friend scored {n}. Beat it!",
    "notMe": "NOT ME!",
    "end": {
      "label": "Your score",
      "first": "First record!",
      "record": "New record!",
      "tie": "Ties your record",
      "short": "{n} short of your best",
      "none": "No score yet. It gets easier.",
      "reached": "Reached",
      "level": "Level {n}",
      "longest": "Best streak",
      "row": "{n} in a row",
      "cuts": "Cuts",
      "fastest": "Fastest",
      "top": "Highest level",
      "msec": "{n} ms",
      "dash": "none",
      "again": "Play again",
      "share": "Share score",
      "over": "You beat your friend by {n}",
      "even": "Dead even with your friend: {n}",
      "under": "{n} short of your friend",
      "close": "Close"
    },
    "share": {
      "title": "Share your score",
      "making": "Drawing your picture…",
      "failed": "The picture didn't work out. The words still do.",
      "send": "Send to a friend",
      "save": "Save picture",
      "copy": "Copy text and link",
      "copied": "Copied",
      "manual": "Select the text and copy it",
      "downloadHint": "No download? Press and hold or right-click the picture to save it.",
      "long": "Press and hold or right-click the picture to save it.",
      "noShare": "Sharing didn't open. Save the picture or copy the text.",
      "alt": "Score picture",
      "text": "I scored {n} in Don't Snip Yet! Level {l}, best streak {k}. Beat me: ",
      "text0": "I scored 0 in Don't Snip Yet! The bombs send their thanks. Beat me: ",
      "dare": "Can you beat me?",
      "link": "Challenge link"
    },
    "tale": {
      "zero": [
        "The bombs say thanks",
        "Three tries, three bangs, zero cuts."
      ],
      "zeroEarly": [
        "Snipped thin air",
        "Three times, before anything was lit."
      ],
      "zeroWrong": [
        "Loyal to the wrong one",
        "Three fires, three innocent fuses cut."
      ],
      "zeroStill": [
        "Hands of stone",
        "The fuse burned down. You watched."
      ],
      "near": [
        "{n} ms too late",
        "So close. The bomb still made it on time."
      ],
      "boss": [
        "Boss defused",
        "Three lighters bluffed. You cut the right one."
      ],
      "atBoss": [
        "Fell to the boss",
        "Three bombs, three lighters, one bad idea."
      ],
      "wrong3": [
        "Always the wrong one",
        "Three cuts, three innocent fuses."
      ],
      "early3": [
        "Faster than fire",
        "Jumped the gun all three times."
      ],
      "chain": [
        "{n} cuts in a row",
        "Then the bombs got their turn."
      ],
      "wrong": [
        "Wrong wire, right spirit",
        "A perfectly innocent fuse is gone."
      ],
      "ran": [
        "Outrun by a bomb",
        "It took the spark along. You stayed behind."
      ],
      "early": [
        "Quicker than the lighter",
        "You cut first. The fire came later."
      ],
      "still": [
        "Held on too long",
        "The scissors were ready. You were not."
      ],
      "quick": [
        "{n} ms reflexes",
        "Fast hands. The bomb was unimpressed."
      ],
      "rookie": [
        "Trainee bomb tickler",
        "Three cowards are still waiting to meet you."
      ],
      "junior": [
        "Apprentice snipper",
        "A little further and the cowards show up."
      ],
      "guard": [
        "Coward herder",
        "Three scared bombs, and one of you."
      ],
      "pro": [
        "Professional nerves",
        "{n} fuses cut. The bombs remember every one."
      ]
    },
    "langs": "Language",
    "auto": "Auto",
    "mute": "Mute",
    "unmute": "Turn sound on",
    "pace": "Fuse time {n} seconds",
    "pickLeft": "Left",
    "pickRight": "Right",
    "pickMid": "Middle",
    "scene": "An upright fuse with a lighter at the top and a bomb at the bottom. Open scissors wait in between.",
    "sceneTwo": "Two bombs side by side, each with its own upright fuse. Lighters hover at the tips. One pair of scissors waits below.",
    "sceneThree": "Three bombs side by side, each with its own upright fuse. All three are scared and change places. Lighters hover at the tips. One pair of scissors waits below.",
    "nogl": [
      "This device can't show 3D.",
      "Try another browser."
    ]
  },
  "zh": {
    "html": "zh-CN",
    "page": "先别剪！",
    "title": [
      "先",
      "别",
      "剪",
      "！"
    ],
    "name": "先别剪！",
    "firstHoldTouch": "长按屏幕，别松手！",
    "firstHoldMouse": "按住鼠标左键，别松开！",
    "tapShort": "按住不放哦！",
    "holdWaitFire": "继续按住，等引线着火……",
    "releaseNow": "松手！",
    "holdOne": "长按开始",
    "holdOneMouse": "按住左键开始",
    "wait": "别急",
    "level": [
      "第",
      "{n}",
      "关"
    ],
    "levelIs": "第 {n} 关",
    "pre": "第",
    "post": "关",
    "cuts": "还差 {n} 次",
    "holdTwo": "长按左右滑",
    "holdTwoMouse": "按住左键左右滑",
    "holdThree": "长按滑选引线",
    "holdThreeMouse": "按住左键滑选引线",
    "guide2": "小心假动作，真着火再松！",
    "guide3Touch": "按住左右滑动，选择引线",
    "guide3Mouse": "按住左键左右滑，选择引线",
    "guide5Touch": "按住左右滑，追着火花剪",
    "guide5Mouse": "按住左键滑动，追着火花剪",
    "tutEarly": [
      "太早了"
    ],
    "tutEarlySub": "等引线真着火再松",
    "tutLate": [
      "慢了点"
    ],
    "tutLateSub": "看到「松手！」立刻放",
    "tutHeld": [
      "忘松手"
    ],
    "tutHeldSub": "着火后要马上松手",
    "tutRetryTouch": "不扣心，长按屏幕重试",
    "tutRetryMouse": "不扣心，按住左键重试",
    "twist": {
      "2": "打火机学会虚晃了",
      "3": "两颗炸弹，选一边",
      "4": "有客人来，别分心",
      "5": "三个胆小鬼，会换位置",
      "6": "跑得更快了",
      "7": "两个打火机，只有一个来真的",
      "8": "它俩一起虚晃",
      "9": "三个胆小鬼，两个打火机",
      "10": "BOSS：三对三",
      "rush": "两颗炸弹，引线更短",
      "trio": "三个胆小鬼，引线更短",
      "twins": "两个打火机又来了",
      "crowd": "三个胆小鬼，两个打火机",
      "boss": "BOSS 又来了，更快"
    },
    "slide": "左右滑，选一根",
    "slide3": "左右滑，换一根",
    "chase": "追着火花剪！",
    "then": "等一根着了再松",
    "streak": "连剪",
    "best": "最高",
    "points": "得分",
    "ms": "毫秒",
    "sec": "秒",
    "left": "还剩",
    "react": "反应 {n} 毫秒",
    "phew": [
      "险胜"
    ],
    "lucky": [
      "蒙中"
    ],
    "snipped": [
      "剪断"
    ],
    "clean": [
      "稳了"
    ],
    "cleared": [
      "过关！"
    ],
    "bossDown": [
      "拿下BOSS！"
    ],
    "nextIs": "接下来 第",
    "nextPost": "关",
    "early": [
      "抢剪"
    ],
    "earlyBy": "离点火还有 {n} 秒",
    "earlyYet": "还没点着",
    "late": [
      "晚了"
    ],
    "lateBy": "慢了",
    "lateNear": "只差",
    "boom": [
      "炸了"
    ],
    "held": "没松手",
    "wrong": [
      "剪错了！"
    ],
    "litLeft": "着的是左边那根",
    "litRight": "着的是右边那根",
    "litMid": "着的是中间那根",
    "ranOff": "它带着火花跑了",
    "none": [
      "没选！"
    ],
    "noneSub": "先左右滑，选一根",
    "more": "再剪断 {n} 次就过关",
    "retry": "按住，重试这一关",
    "slower": "按住重试，放慢一点",
    "lastHeart": "最后一颗心！按住重试",
    "gone": "三颗心用完了",
    "broke": "刚才被打断，不算",
    "hearts": "还剩 {n} 颗心",
    "plus": "加 {n} 分",
    "target": "目标",
    "passed": "超过好友了！",
    "dare": "好友拿了 {n} 分，来超过它",
    "notMe": "不是我！",
    "end": {
      "label": "本局得分",
      "first": "首个纪录！",
      "record": "新纪录！",
      "tie": "追平个人最高分",
      "short": "离个人最高分还差 {n}",
      "none": "还没有得分，下一局会有的",
      "reached": "到达",
      "level": "第 {n} 关",
      "longest": "最长连剪",
      "row": "{n} 连",
      "cuts": "剪对",
      "fastest": "最快反应",
      "top": "历史最高",
      "msec": "{n} 毫秒",
      "dash": "无",
      "again": "再来一次",
      "share": "分享成绩",
      "over": "比好友多 {n} 分！",
      "even": "和好友打平，都是 {n} 分",
      "under": "离好友还差 {n} 分",
      "close": "关闭"
    },
    "share": {
      "title": "分享成绩",
      "making": "正在画成绩图…",
      "failed": "成绩图没画成，文字还能分享",
      "send": "发给朋友",
      "save": "保存图片",
      "copy": "复制文字和链接",
      "copied": "已复制",
      "manual": "选中下面的文字复制",
      "downloadHint": "没看到下载？长按上图或右键另存为",
      "long": "长按上图或右键保存原图",
      "noShare": "没能打开分享，可以存图或复制文字",
      "alt": "成绩图",
      "text": "《先别剪！》我拿了 {n} 分，到了第 {l} 关，最长 {k} 连剪。来超过我：",
      "text0": "《先别剪！》我拿了 0 分，炸弹们向我致谢。来超过我：",
      "dare": "你能超过我吗？",
      "link": "挑战链接"
    },
    "tale": {
      "zero": [
        "炸弹：谢谢惠顾",
        "三次机会，三声巨响，一根没剪断"
      ],
      "zeroEarly": [
        "剪了三次空气",
        "火还没点，剪刀先动了"
      ],
      "zeroWrong": [
        "专剪没着火的",
        "三次着火，三次剪了旁边那根"
      ],
      "zeroStill": [
        "看着它烧完",
        "剪刀准备好了，手没动"
      ],
      "near": [
        "只慢了 {n} 毫秒",
        "第 {l} 关，火比剪刀先到一步"
      ],
      "boss": [
        "BOSS 被你剪了",
        "三个打火机一起演，没骗到你"
      ],
      "atBoss": [
        "倒在 BOSS 面前",
        "三颗炸弹，三个打火机，一次手抖"
      ],
      "wrong3": [
        "次次剪错线",
        "三颗心，全给了没着火的那根"
      ],
      "early3": [
        "比打火机还急",
        "三次都是火没点就剪"
      ],
      "chain": [
        "一口气剪了 {n} 根",
        "然后轮到炸弹了"
      ],
      "wrong": [
        "剪错线，勇气可嘉",
        "那根引线真的是无辜的"
      ],
      "ran": [
        "被炸弹跑赢了",
        "它带着火花换了位置，你没跟上"
      ],
      "early": [
        "手比火快",
        "剪刀先到，火后到"
      ],
      "still": [
        "捏得太紧了",
        "剪刀在等你松手，炸弹没等"
      ],
      "quick": [
        "反应 {n} 毫秒",
        "手是真快，炸弹也是真响"
      ],
      "rookie": [
        "实习拆弹员",
        "三个胆小鬼还等着见你"
      ],
      "junior": [
        "见习拆弹员",
        "再往前一点，胆小鬼们就来了"
      ],
      "guard": [
        "胆小鬼的保镖",
        "三颗都怕，只有你敢动剪刀"
      ],
      "pro": [
        "拆弹老手",
        "剪对 {n} 根，炸弹都记得你"
      ]
    },
    "langs": "语言",
    "auto": "跟随系统",
    "mute": "静音",
    "unmute": "打开声音",
    "pace": "引线 {n} 秒",
    "pickLeft": "左",
    "pickRight": "右",
    "pickMid": "中",
    "scene": "一根竖着的引线，上端是打火机，下端是炸弹，一把剪刀张开刀口等在中间",
    "sceneTwo": "两颗炸弹并排，各有一根竖着的引线。打火机停在线头旁边，一把剪刀等在下面",
    "sceneThree": "三颗炸弹并排，各有一根竖着的引线，三颗都很害怕，会互相换位置。打火机停在线头旁边，一把剪刀等在下面",
    "nogl": [
      "这台设备打不开 3D 画面，",
      "换个浏览器再试试。"
    ]
  },
  "ja": {
    "html": "ja",
    "page": "まだ切るな！",
    "title": [
      "ま",
      "だ",
      "切",
      "る",
      "な",
      "！"
    ],
    "name": "まだ切るな！",
    "firstHoldTouch": "長押ししたまま、離さないで！",
    "firstHoldMouse": "左クリック長押し、離さないで！",
    "tapShort": "押し続けてね！",
    "holdWaitFire": "そのまま長押し、火がつくまで…",
    "releaseNow": "離せ！",
    "holdOne": "長押しでスタート",
    "holdOneMouse": "左長押しでスタート",
    "wait": "まだまだ…",
    "level": [
      "ステージ",
      "{n}"
    ],
    "levelIs": "ステージ{n}",
    "pre": "ステージ",
    "post": "",
    "cuts": "あと{n}回",
    "holdTwo": "長押しして左右に滑らす",
    "holdTwoMouse": "左長押しで左右に滑らす",
    "holdThree": "長押しで左右に切替",
    "holdThreeMouse": "左長押しで左右に切替",
    "guide2": "フェイント注意！本物の火で離そう",
    "guide3Touch": "長押しのまま左右に動かして選ぶ",
    "guide3Mouse": "左長押しで左右に動かして選ぶ",
    "guide5Touch": "長押しで左右に動かし火花を追う",
    "guide5Mouse": "左長押しで動かし火花を追う",
    "tutEarly": [
      "早すぎ"
    ],
    "tutEarlySub": "火がついてから離そう",
    "tutLate": [
      "おしい"
    ],
    "tutLateSub": "「離せ！」ですぐ離そう",
    "tutHeld": [
      "離し忘れ"
    ],
    "tutHeldSub": "火がついたらすぐ離そう",
    "tutRetryTouch": "ハート減らず！長押しで再挑戦",
    "tutRetryMouse": "ハート減らず！左長押しで再挑戦",
    "twist": {
      "2": "フェイントが来るよ",
      "3": "爆弾は2つ。どっちか選ぼう",
      "4": "変なお客は気にしない",
      "5": "弱虫が3人、場所をかわるよ",
      "6": "もっと速く逃げる",
      "7": "ライター2つ、本物の火は1つ",
      "8": "2つそろってフェイント",
      "9": "弱虫3人、ライター2つ",
      "10": "ボス：3対3",
      "rush": "爆弾2つ、短い導火線",
      "trio": "弱虫3人、短い導火線",
      "twins": "ライター2つ、ふたたび",
      "crowd": "弱虫3人、ライター2つ",
      "boss": "ボス再び。もっと速い"
    },
    "slide": "左右に動かして選ぶ",
    "slide3": "左右に動かして切りかえ",
    "chase": "火花を追って切れ！",
    "then": "火がついたら離す",
    "streak": "連続",
    "best": "最高",
    "points": "スコア",
    "ms": "ミリ秒",
    "sec": "秒",
    "left": "残り",
    "react": "反応 {n}ミリ秒",
    "phew": [
      "ギリギリ！"
    ],
    "lucky": [
      "まぐれ！"
    ],
    "snipped": [
      "切れた！"
    ],
    "clean": [
      "お見事！"
    ],
    "cleared": [
      "クリア！"
    ],
    "bossDown": [
      "ボス撃破！"
    ],
    "nextIs": "次はステージ",
    "nextPost": "",
    "early": [
      "早すぎ！"
    ],
    "earlyBy": "着火の{n}秒前",
    "earlyYet": "まだ火はついてない",
    "late": [
      "遅い！"
    ],
    "lateBy": "遅れ",
    "lateNear": "わずか",
    "boom": [
      "ドカン！"
    ],
    "held": "指を離さなかった",
    "wrong": [
      "そっちじゃない！"
    ],
    "litLeft": "火がついたのは左",
    "litRight": "火がついたのは右",
    "litMid": "火がついたのは真ん中",
    "ranOff": "火花ごと逃げられた",
    "none": [
      "選んでない！"
    ],
    "noneSub": "先に左右に動かして選ぶ",
    "more": "あと{n}回でクリア",
    "retry": "長押しで同じステージに再挑戦",
    "slower": "長押しで再挑戦。少しゆっくり",
    "lastHeart": "最後のハート！長押しで再挑戦",
    "gone": "ハートがなくなった",
    "broke": "中断したのでノーカウント",
    "hearts": "残りハート{n}",
    "plus": "{n}点プラス",
    "target": "目標",
    "passed": "友だちを超えた！",
    "dare": "友だちは{n}点。超えてみよう",
    "notMe": "ちがうよ！",
    "end": {
      "label": "今回のスコア",
      "first": "初記録！",
      "record": "新記録！",
      "tie": "自己ベストとタイ",
      "short": "自己ベストまであと{n}",
      "none": "まだ0点。次はきっと切れる",
      "reached": "到達",
      "level": "ステージ{n}",
      "longest": "最長連続",
      "row": "{n}連続",
      "cuts": "成功",
      "fastest": "最速反応",
      "top": "最高到達",
      "msec": "{n}ミリ秒",
      "dash": "なし",
      "again": "もう一回",
      "share": "スコアをシェア",
      "over": "友だちに{n}点差で勝ち！",
      "even": "友だちと同点、{n}点",
      "under": "友だちまであと{n}点",
      "close": "閉じる"
    },
    "share": {
      "title": "スコアをシェア",
      "making": "画像を作っています…",
      "failed": "画像は作れませんでした。文章は送れます",
      "send": "友だちに送る",
      "save": "画像を保存",
      "copy": "文章とリンクをコピー",
      "copied": "コピーしました",
      "manual": "下の文章を選んでコピー",
      "downloadHint": "ダウンロードできない場合は画像を長押し、または右クリックして保存",
      "long": "画像を長押し、または右クリックして保存",
      "noShare": "シェアを開けませんでした。保存かコピーをどうぞ",
      "alt": "スコア画像",
      "text": "「まだ切るな！」で{n}点。ステージ{l}まで、最長{k}連続。超えてみて：",
      "text0": "「まだ切るな！」で0点。爆弾に感謝されました。超えてみて：",
      "dare": "このスコア、超えられる？",
      "link": "挑戦リンク"
    },
    "tale": {
      "zero": [
        "爆弾「毎度どうも」",
        "3回挑戦、3回ドカン、成功ゼロ"
      ],
      "zeroEarly": [
        "空気を3回切った",
        "火がつく前にハサミが動いた"
      ],
      "zeroWrong": [
        "となりばかり切る人",
        "3回とも、燃えてないほうを切った"
      ],
      "zeroStill": [
        "見守りすぎた",
        "ハサミは待っていた。指は動かなかった"
      ],
      "near": [
        "{n}ミリ秒だけ遅刻",
        "ステージ{l}。火のほうが一足早かった"
      ],
      "boss": [
        "ボスを切り抜けた",
        "3つのライターの芝居を見破った"
      ],
      "atBoss": [
        "ボスの前で散る",
        "爆弾3つ、ライター3つ、手ぶれ1回"
      ],
      "wrong3": [
        "3回ともちがう線",
        "ハート3つ、無実の導火線にささげた"
      ],
      "early3": [
        "ライターよりせっかち",
        "3回とも火がつく前に切った"
      ],
      "chain": [
        "一気に{n}本切った",
        "そのあとは爆弾の番"
      ],
      "wrong": [
        "ちがう線、いい度胸",
        "あの導火線は無実だった"
      ],
      "ran": [
        "爆弾に逃げ切られた",
        "火花ごと場所をかわった。追いつけなかった"
      ],
      "early": [
        "火より速い手",
        "ハサミが先、火はあと"
      ],
      "still": [
        "にぎりしめすぎ",
        "ハサミは待った。爆弾は待たなかった"
      ],
      "quick": [
        "反応{n}ミリ秒",
        "手は速い。爆弾もうるさい"
      ],
      "rookie": [
        "爆弾処理の見習い",
        "弱虫3人がまだ待っている"
      ],
      "junior": [
        "かけだし処理班",
        "もう少しで弱虫たちに会える"
      ],
      "guard": [
        "弱虫のボディーガード",
        "3つともふるえていた。ハサミはきみだけ"
      ],
      "pro": [
        "処理班のベテラン",
        "{n}本切った。爆弾はみんな覚えている"
      ]
    },
    "langs": "言語",
    "auto": "自動",
    "mute": "音を消す",
    "unmute": "音を出す",
    "pace": "導火線 {n}秒",
    "pickLeft": "左",
    "pickRight": "右",
    "pickMid": "真ん中",
    "scene": "まっすぐ立った導火線。上にライター、下に爆弾、間に開いたハサミ",
    "sceneTwo": "並んだ2つの爆弾に、導火線が1本ずつ。先端のそばにライター、下にハサミ",
    "sceneThree": "並んだ3つの爆弾に、導火線が1本ずつ。3つともおびえていて、場所をかわる。先端のそばにライター、下にハサミ",
    "nogl": [
      "この端末では3Dを表示できません。",
      "別のブラウザでお試しください。"
    ]
  }
};

export function detectLang(_nav?: Navigator): Lang {
  return "zh";
}

export function fmt(str: string, vars: Record<string, string | number> = {}): string {
  return String(str).replace(/\{(\w+)\}/g, (_, k) =>
    vars[k] !== undefined ? String(vars[k]) : ""
  );
}

export const POSTER_FONT_FAMILY =
  'SnipEn,SnipZh,"PingFang SC","Hiragino Sans GB","Noto Sans CJK SC",sans-serif';
