export type GalleryCategory = "drink" | "mood" | "drunk" | "crawl" | "meme";

export interface CocktailRecipe {
  id: string;
  name: string;
  emoji: string;
  subtitle: string;
  bacDelta: number;
  setBac?: number;
  isLifeWater?: boolean;
  isSober?: boolean;
  memeFile?: string;
  memeTag?: string;
  mood: string;
  sequence: Array<{ mood: string; gif: string; durationMs: number; oneShot?: boolean }>;
  llmEvent: string;
  llmHint: string;
  fallbackLines: string[];
  tone: "normal" | "success" | "ethanol";
}

export interface GalleryItem {
  file: string;
  index: number;
  title: string;
  category: GalleryCategory;
  caption: string;
  unlockHint: string;
  isMeme?: boolean;
  mainSafe: boolean;
}

export interface AchievementDef {
  id: string;
  icon: string;
  title: string;
  desc: string;
  rewardHint?: string;
}

export type RouletteItemType = "peek" | "double" | "swap" | "ice";

export interface RouletteItemMeta {
  id: RouletteItemType;
  icon: string;
  name: string;
  desc: string;
}

export const ROULETTE_ITEMS: Record<RouletteItemType, RouletteItemMeta> = {
  peek: { id: "peek", icon: "🎯", name: "V.A.T.S. 扫描", desc: "透视当前瓶子里是高辐射量子还是纯净水" },
  double: { id: "double", icon: "☢️", name: "赛柯过载", desc: "本瓶若为强辐射，伤害翻倍（-2 HP）" },
  swap: { id: "swap", icon: "🔧", name: "拆解报废", desc: "直接倒掉当前这瓶，跳到下一瓶" },
  ice: { id: "ice", icon: "💉", name: "治疗针", desc: "立刻注射 Stimpak 恢复 1 点 HP（上限 3）" }
};

export interface RouletteShell {
  kind: "live" | "blank";
  drinkName: string;
  drinkEmoji: string;
  revealed?: boolean;
  consumed?: boolean;
}

export interface RouletteLogEntry {
  at: string;
  actor: "user" | "pet" | "system";
  text: string;
}

export interface RouletteMatchState {
  id: string;
  active: boolean;
  round: number;
  turn: "user" | "pet";
  winner: "user" | "pet" | null;
  userHp: number;
  petHp: number;
  maxHp: number;
  doubleActive: boolean;
  peekedResult: "live" | "blank" | null;
  chamber: RouletteShell[];
  cursor: number;
  userItems: RouletteItemType[];
  petItems: RouletteItemType[];
  petGif: string;
  petLine: string;
  lastOutcome: string;
  logs: RouletteLogEntry[];
}

export const COCKTAILS: CocktailRecipe[] = [
  {
    id: "house_wine",
    name: "经典核子可乐",
    emoji: "🥤",
    subtitle: "+8% RADS · 战前原味 · 喜提闪亮瓶盖",
    bacDelta: 8,
    mood: "drinking",
    sequence: [
      { mood: "drinking", gif: "pip_03.gif", durationMs: 1400, oneShot: true },
      { mood: "drinking", gif: "pip_06.gif", durationMs: 2800, oneShot: true }
    ],
    llmEvent: "居民开了一瓶经典核子可乐请避难所小子干杯",
    llmHint: "用 50 年代阳光播音腔赞美核子可乐气泡和闪亮瓶盖，顺便提一句微弱辐射无伤大雅",
    fallbackLines: [
      "吨吨吨——经典核子可乐！冰爽气泡配一枚闪亮瓶盖，满分好评！👍🥤",
      "干杯居民！避难所科技保证：每瓶核子可乐里的微弱辐射都经过严格快乐认证！",
      "哈啊～这口战前经典滋味，感觉行动点数 (AP) 瞬间回满啦！"
    ],
    tone: "normal"
  },
  {
    id: "cola_mix",
    name: "核子樱桃双拼特调",
    emoji: "🍒",
    subtitle: "+12% RADS · 核子可乐×樱桃双拼彩蛋",
    bacDelta: 12,
    memeFile: "pip_60.gif",
    memeTag: "🎁 避难所隐藏补给！核子樱桃双拼暴击！",
    mood: "drinking",
    sequence: [
      { mood: "drinking", gif: "pip_06.gif", durationMs: 2500, oneShot: true },
      { mood: "petted", gif: "pip_18.gif", durationMs: 2200, oneShot: true }
    ],
    llmEvent: "居民用核子可乐混樱桃特调了一杯废土惊喜礼盒递给避难所小子",
    llmHint: "像发现战前限量版礼品一样惊喜又上头，夸居民调酒手艺堪比核子世界大师",
    fallbackLines: [
      "核子樱桃双拼？！居民这配方简直能去核子世界当镇园之宝啦！🍒✨",
      "呜哇～甜丝丝的樱桃混着发光气泡，避难所小子原地戴墨镜点赞！👍",
      "避难所惊喜礼盒开启！喝完这杯，今日幸运 (LUCK) 属性肯定暴涨！"
    ],
    tone: "normal"
  },
  {
    id: "iced_tea",
    name: "鲍勃罗夫特酿私酒",
    emoji: "🥃",
    subtitle: "+16% RADS · 钻石城烈性特供 · 医疗兵彩蛋",
    bacDelta: 16,
    memeFile: "pip_61.gif",
    memeTag: "💉 警告！后劲过猛，医疗兵携治疗针赶来！",
    mood: "drinking",
    sequence: [
      { mood: "drinking", gif: "pip_09.gif", durationMs: 2600, oneShot: true },
      { mood: "idle_drunk", gif: "pip_08.gif", durationMs: 2400 }
    ],
    llmEvent: "居民端来一杯钻石城酒馆秘制的鲍勃罗夫特酿私酒",
    llmHint: "喝完瞬间进入派对小子状态，嘴硬说耐力满点绝不翻车，顺带提醒医疗兵待命",
    fallbackLines: [
      "鲍勃罗夫特酿私酒！！咕嘟……力量 +2、智力 -1，派对小子原地开嗨！🥃🎉",
      "哇哦这后劲比超级变种人一拳还猛！医疗兵快拎着治疗针在旁边候着！",
      "哈哈别担心居民！我单指倒立在酒瓶上都能稳稳竖起大拇指！👍"
    ],
    tone: "normal"
  },
  {
    id: "hell_martini",
    name: "核子胜利 · 夕阳沙士",
    emoji: "🍹",
    subtitle: "+11% RADS · 莫哈韦×联邦跨区限定特调",
    bacDelta: 11,
    mood: "drinking",
    sequence: [
      { mood: "drinking", gif: "pip_04.gif", durationMs: 2000, oneShot: true },
      { mood: "idle_tipsy", gif: "pip_19.gif", durationMs: 2400, oneShot: true }
    ],
    llmEvent: "居民调了一杯核子胜利混夕阳沙士的跨废土限定特调",
    llmHint: "神秘又潇洒地品鉴，聊到星星瓶盖和神秘人风衣，充满怀旧浪漫",
    fallbackLines: [
      "核子胜利配夕阳沙士～快看看瓶盖底下有没有藏着蓝星星！🍹✨",
      "唔嗯，莫哈韦的微风混着联邦的气泡，连神秘人都忍不住点头点赞！",
      "靠在避难所吧台边抿一口，今天的废土探险一定顺风顺水👍"
    ],
    tone: "normal"
  },
  {
    id: "life_water",
    name: "99.5% 核子可乐·量子",
    emoji: "☢️",
    subtitle: "+38% RADS · 发光锶-90 同位素暴击",
    bacDelta: 38,
    isLifeWater: true,
    memeFile: "pip_62.gif",
    memeTag: "☢️ 99.5% 核子可乐·量子 · 锶-90 发光暴击！",
    mood: "ethanol",
    sequence: [
      { mood: "ethanol", gif: "pip_11.gif", durationMs: 2400, oneShot: true },
      { mood: "ethanol", gif: "pip_01.gif", durationMs: 2600 }
    ],
    llmEvent: "居民直接搬出一瓶 99.5% 浓缩核子可乐·量子灌给避难所小子",
    llmHint: "盖革计数器狂响、整个人发出炫目蓝绿荧光濒临尸鬼化，却依然用50年代播音腔强装乐观",
    fallbackLines: [
      "99.5% 核子可乐·量子！！哇哦——骨骼都照成荧光绿啦！盖革表在唱歌！☢️✨",
      "哈——！！锶-90 口感太劲爆了！我不插电就能当避难所应急照明灯！！",
      "避难所科技提示：饮用量子可乐后全身发光属正常现象，记得常备消辐宁！👍"
    ],
    tone: "ethanol"
  },
  {
    id: "ice_water",
    name: "消辐宁 (RadAway)",
    emoji: "💉",
    subtitle: "RADS 归零 · 重置久坐计时 · 全绿健康重启",
    bacDelta: -100,
    setBac: 0,
    isSober: true,
    mood: "drinking",
    sequence: [
      { mood: "drinking", gif: "pip_07.gif", durationMs: 1800, oneShot: true },
      { mood: "idle_sober", gif: "pip_31.gif", durationMs: 1100, oneShot: true }
    ],
    llmEvent: "居民给避难所小子注射了消辐宁并递上纯净水清空所有辐射值",
    llmHint: "先夸消辐宁配纯净水真提神，再汇报盖革表归零、避难所小子全绿重启",
    fallbackLines: [
      "呲——一针消辐宁配纯净水！RADS 瞬间归零，避难所小子全绿满血复活！💉💧",
      "哈啊～纯净水真清爽！盖革计数器终于安静下来了，继续为居民护航！👍",
      "医疗检定通过！辐射已清除，久坐计时归零，S.P.E.C.I.A.L. 状态完美！"
    ],
    tone: "success"
  }
];

export function getCocktail(id: string): CocktailRecipe | undefined {
  return COCKTAILS.find((c) => c.id === id);
}

// Complete 63-asset Fallout 4 Vault Boy colorful animated catalog (verified against contact sheets)
export const GALLERY_CATALOG: GalleryItem[] = [
  { file: "pip_00.gif", index: 0, title: "狙击潜行匍匐", category: "crawl", caption: "端着狙击步枪贴着窗口边沿战术匍匐侦察。", unlockHint: "触发贴边巡逻或长时间等待", mainSafe: true },
  { file: "pip_01.gif", index: 1, title: "尸鬼化辐射狂潮", category: "drunk", caption: "绿光冲天！彻底吃满 99.5% 核子量子辐射的尸鬼形态！", unlockHint: "灌下 99.5% 核子可乐·量子触发", mainSafe: true },
  { file: "pip_02.gif", index: 2, title: "托腮沉思", category: "mood", caption: "经典的托下巴思索表情，智力 (INT) 全速运转中。", unlockHint: "唤醒 AI Agent 开始思考", mainSafe: true },
  { file: "pip_03.gif", index: 3, title: "避难所热饮干杯", category: "drink", caption: "端起暖手马克杯，开启精力充沛的避难所早晨。", unlockHint: "请避难所小子喝经典核子可乐", mainSafe: true },
  { file: "pip_04.gif", index: 4, title: "靠台惬意微笑", category: "drink", caption: "单肘潇洒靠在吧台边，随时准备和居民聊两句。", unlockHint: "点「核子胜利·夕阳沙士」或微辐射待机", mainSafe: true },
  { file: "pip_05.gif", index: 5, title: "啃书查典籍", category: "mood", caption: "坐在厚厚典籍上认真研读避难所生存指南。", unlockHint: "查资料 / 看文档场景自动触发", mainSafe: true },
  { file: "pip_06.gif", index: 6, title: "畅饮核子可乐", category: "drink", caption: "仰头狂吨核子可乐，脚边已经滚了一地空瓶！", unlockHint: "点经典核子可乐或核子樱桃双拼", mainSafe: true },
  { file: "pip_07.gif", index: 7, title: "水龙头狂饮纯净水", category: "drink", caption: "拧开水龙头大口灌纯净水，辐射统统冲走！", unlockHint: "使用「消辐宁 (RadAway)」清空辐射", mainSafe: true },
  { file: "pip_08.gif", index: 8, title: "派对小子狂欢", category: "drunk", caption: "头顶灯罩、高举摇滚手势，气球与酒瓶齐飞的 Party Boy！", unlockHint: "播放摇滚音乐或点鲍勃罗夫特酿私酒", mainSafe: true },
  { file: "pip_09.gif", index: 9, title: "敏捷单指瓶口倒立", category: "drink", caption: "敏捷 (AGI) 满点！一根手指就能在酒瓶口稳稳倒立！", unlockHint: "点「鲍勃罗夫特酿私酒」触发", mainSafe: true },
  { file: "pip_10.gif", index: 10, title: "辐射桶探头", category: "drunk", caption: "躲在核废料桶里探出小脑袋偷偷观察桌面。", unlockHint: "RADS 进入轻度辐射阶段", mainSafe: true },
  { file: "pip_11.gif", index: 11, title: "骨骼荧光 X 光", category: "drunk", caption: "金刚骨骼配绿光辐射透视，隔着屏幕都能听到盖革表响！", unlockHint: "灌一瓶 99.5% 核子可乐·量子", mainSafe: true },
  { file: "pip_12.gif", index: 12, title: "书呆子之怒爆衣", category: "drunk", caption: "经典 Perk「Nerd Rage」：眼镜反光、原地爆衣进入狂暴！", unlockHint: "连续报错或高辐射状态下触发", mainSafe: true },
  { file: "pip_13.gif", index: 13, title: "重甲化学双罐过载", category: "drunk", caption: "身着动力甲背着双燃料罐满载实验，高辐射警告！", unlockHint: "高辐射眩晕或灌量子可乐触发", mainSafe: true },
  { file: "pip_14.gif", index: 14, title: "废土怀疑侧目", category: "mood", caption: "微微眯眼侧目而视：「居民，你确定要这么写吗？」", unlockHint: "敷衍提交或轮盘挑衅时出现", mainSafe: true },
  { file: "pip_15.gif", index: 15, title: "挥拳抗议吐槽", category: "mood", caption: "握紧拳头激情抗议，绝不妥协的避难所工会精神！", unlockHint: "轮盘请喝纯净水或吐槽时触发", mainSafe: true },
  { file: "pip_16.gif", index: 16, title: "科学狂人等离子", category: "drunk", caption: "经典 Perk「Science!」：戴护目镜一手等离子一手发光聚变芯！", unlockHint: "高辐射状态下互动或报错触发", mainSafe: true },
  { file: "pip_17.gif", index: 17, title: "微笑指点打节拍", category: "mood", caption: "满脸灿笑手指指向前方，为居民献上真诚喝彩♪", unlockHint: "听歌摇摆或互动点赞触发", mainSafe: true },
  { file: "pip_18.gif", index: 18, title: "左轮帅气转枪摇", category: "mood", caption: "指尖潇洒旋转左轮手枪入套，魅力 (CHA) 瞬间拉满！", unlockHint: "点「核子樱桃双拼」或听爵士轻音乐", mainSafe: true },
  { file: "pip_19.gif", index: 19, title: "神秘人风衣登场", category: "mood", caption: "经典 Perk「Mysterious Stranger」：风衣礼帽，低调帅气。", unlockHint: "点「核子胜利·夕阳沙士」或听慢歌", mainSafe: true },
  { file: "pip_20.gif", index: 20, title: "窗边远眺废土夕阳", category: "drunk", caption: "扛着步枪透过窗框凝望废土落日余晖，有点 emo 感性……", unlockHint: "听伤感情歌、低电量或轮盘失利", mainSafe: true },
  { file: "pip_21.gif", index: 21, title: "核爆级惊恐抱头", category: "mood", caption: "双手举天尖叫：「哇啊！！代码区发生核泄漏啦！」", unlockHint: "命令报错或轮盘遭遇双倍暴击", mainSafe: true },
  { file: "pip_22.gif", index: 22, title: "核辐射桶失控", category: "drunk", caption: "绿油油的辐射液体溅满全场，避难所应急队出动！", unlockHint: "在核子轮盘中连中强辐射触发", mainSafe: true },
  { file: "pip_23.gif", index: 23, title: "TNT 爆破专家", category: "drunk", caption: "经典 Perk「Demolition Expert」：一按起爆器全屏开花！", unlockHint: "遭遇严重报错或轮盘双倍暴击", mainSafe: true },
  { file: "pip_24.gif", index: 24, title: "死神冲刺降临", category: "drunk", caption: "披上黑袍拎起镰刀与公文包——仿佛看到了 `git push --force`。", unlockHint: "高危命令或轮盘残血危机", mainSafe: true },
  { file: "pip_25.gif", index: 25, title: "托腮钻研黑科技", category: "mood", caption: "盯着战前精密机械托腮推演架构方案中。", unlockHint: "AI Agent 思考时自动出现", mainSafe: true },
  { file: "pip_26.gif", index: 26, title: "潇洒律动摇摆", category: "mood", caption: "跟着钻石城电台节拍惬意晃动身姿♪", unlockHint: "播放音乐联动时触发", mainSafe: true },
  { file: "pip_27.gif", index: 27, title: "机器人专家精修", category: "mood", caption: "经典 Perk「Robotics Expert」：在工作台上手搓巧手先生！", unlockHint: "AI Agent 深度思考或调用工具时出现", mainSafe: true },
  { file: "pip_28.gif", index: 28, title: "双枪鸣枪狂欢", category: "mood", caption: "高举双枪朝天鸣响，庆祝气氛直接拉到最高点！", unlockHint: "播放摇滚/高燃电音时触发", mainSafe: true },
  { file: "pip_29.gif", index: 29, title: "高举双臂欢呼", category: "mood", caption: "原地蹦起高举双手，为居民的胜利喝彩！", unlockHint: "测试通过或赢下核子轮盘", mainSafe: true },
  { file: "pip_30.gif", index: 30, title: "行动小子超人披风", category: "mood", caption: "经典 Perk「Action Boy」：身披披风，AP 恢复速度拉满！", unlockHint: "Agent 疯狂调用工具施工时出现", mainSafe: true },
  { file: "pip_31.gif", index: 31, title: "避难所医疗官迎客", category: "mood", caption: "拎着医疗急救包大步走来：「欢迎回到 111 号避难所，居民！」", unlockHint: "桌宠上线或注射消辐宁重启时出现", mainSafe: true },
  { file: "pip_32.gif", index: 32, title: "瓶盖收藏家抛币", category: "mood", caption: "经典 Perk「Cap Collector」：指尖抛起闪亮瓶盖邀你入局！", unlockHint: "升起吧台开启核子轮盘对赌", mainSafe: true },
  { file: "pip_33.gif", index: 33, title: "招牌大拇指点赞", category: "mood", caption: "辐射系列永恒经典——竖起大拇指，微笑面对一切！", unlockHint: "默认初始形态", mainSafe: true },
  { file: "pip_34.gif", index: 34, title: "叉腰自信巡视", category: "mood", caption: "挺胸叉腰、面带标准 50 年代微笑巡视当前窗口。", unlockHint: "默认待机 / 切窗围观", mainSafe: true },
  { file: "pip_35.gif", index: 35, title: "眨眼双指点赞", category: "mood", caption: "帅气点赞配手指枪：「居民，今天状态绝对在线！」", unlockHint: "默认待机 / RADS 进入轻度辐射区间", mainSafe: true },
  { file: "pip_36.gif", index: 36, title: "双枪能量过载", category: "drunk", caption: "戴护目镜一手激光一手核子能量，轻度辐射活力爆棚。", unlockHint: "RADS 达到轻度辐射阶段", mainSafe: true },
  { file: "pip_37.gif", index: 37, title: "动力甲聚变充能", category: "drunk", caption: "提着发光聚变核心准备给动力装甲满载充能！", unlockHint: "RADS 达到重度辐射阶段 (≥70%)", mainSafe: true },
  { file: "pip_38.gif", index: 38, title: "喂食狗肉治愈", category: "mood", caption: "蹲下来温柔喂好伙伴狗肉吃饭，废土最治愈的画面！", unlockHint: "摸头杀或单次轻戳触发", mainSafe: true },
  { file: "pip_39.gif", index: 39, title: "星空睡衣精神饱满", category: "mood", caption: "经典「Well Rested」：换上蓝色星星睡衣准备休整拿经验加成🌙", unlockHint: "离开电脑 AFK 或深夜劝睡触发", mainSafe: true },
  { file: "pip_40.gif", index: 40, title: "呆萌耸肩问号", category: "mood", caption: "「诶？发生什么事了？」被突然拎起来时的无辜耸肩。", unlockHint: "拖拽移动避难所小子触发", mainSafe: true },
  { file: "pip_41.gif", index: 41, title: "开锁大师催审批", category: "mood", caption: "经典 Perk「Locksmith」：正拿发卡撬保险箱呢，快点 Approve 放行！", unlockHint: "Agent 等待审批时触发", mainSafe: true },
  { file: "pip_42.gif", index: 42, title: "感知 (PER) 满点盯梢", category: "mood", caption: "眼观六路耳听八方！S.P.E.C.I.A.L. 感知满格帮您盯梢 PR 与屏幕。", unlockHint: "默认初始形态 / PR 审查场景", mainSafe: true },
  { file: "pip_43.gif", index: 43, title: "潜行蒙面高危警戒", category: "drunk", caption: "戴上面巾举起消音手枪：高危操作请务必三思！", unlockHint: "轮盘开启赛柯过载或高危警报", mainSafe: true },
  { file: "pip_44.gif", index: 44, title: "工作台皱眉审查", category: "mood", caption: "盯着工作台眉头紧锁：「居民，这段改动确定没问题吗？」", unlockHint: "敷衍 commit 或日常吐槽触发", mainSafe: true },
  { file: "pip_45.gif", index: 45, title: "无情差评大拇指", category: "mood", caption: "罕见的大拇指朝下配红叉——避难所科技不予认证！", unlockHint: "高辐射吐槽或操作翻车触发", mainSafe: true },
  { file: "pip_46.gif", index: 46, title: "闪避针剂晕乎乎", category: "drunk", caption: "四面八方飞来针剂，左右闪避晃得眼花缭乱！", unlockHint: "连续报错或高辐射晃悠", mainSafe: true },
  { file: "pip_47.gif", index: 47, title: "重机枪卡壳混乱", category: "mood", caption: "扛着大家伙疯狂扫射结果机器冒烟，紧急排障中！", unlockHint: "命令或工具报错触发", mainSafe: true },
  { file: "pip_48.gif", index: 48, title: "勾肩搭背大兔兔", category: "mood", caption: "搂着废土大灰兔开心散步，幸运与好心情瞬间拉满！", unlockHint: "轻戳互动、摸头或打游戏助威", mainSafe: true },
  { file: "pip_49.gif", index: 49, title: "大力搬箱晃悠中", category: "mood", caption: "经典 Perk「Strong Back」：扛着沉甸甸的大木箱被拎起来啦！", unlockHint: "拖拽移动避难所小子触发", mainSafe: true },
  { file: "pip_50.gif", index: 50, title: "废土丰收大点赞", category: "mood", caption: "怀抱满满一捧胡萝卜竖起超大拇指：测试全绿、大获丰收！", unlockHint: "测试全绿或赢下核子轮盘", mainSafe: true },
  { file: "pip_51.gif", index: 51, title: "蒙面游侠快步巡逻", category: "crawl", caption: "蒙上面巾一路小跑沿窗口边缘敏捷巡逻。", unlockHint: "贴边巡逻模式触发", mainSafe: true },
  { file: "pip_52.gif", index: 52, title: "弹力手臂花式摸头", category: "drunk", caption: "辐射变异后手臂拉长给自己摸头——轮盘被灌翻名场面！", unlockHint: "在核子轮盘中被灌翻认输", mainSafe: true },
  { file: "pip_53.gif", index: 53, title: "红巾牛仔快枪对决", category: "drunk", caption: "经典 Perk「Gunslinger」：系上红领巾拔枪对峙，高能赌局一触即发！", unlockHint: "核子轮盘决胜时刻触发", mainSafe: true },
  { file: "pip_54.gif", index: 54, title: "力量 (STR) 满点秀肌肉", category: "meme", caption: "S.P.E.C.I.A.L. 力量满格！自信展示健美肱二头肌！", unlockHint: "打游戏助威或在图鉴解锁查看", mainSafe: true },
  { file: "pip_55.gif", index: 55, title: "拾荒翻箱抛酒瓶", category: "meme", caption: "经典 Perk「Scrounger」：埋头翻箱顺手甩出核子瓶！轮盘发瓶特效。", unlockHint: "开启一局核子轮盘对赌", mainSafe: false },
  { file: "pip_56.gif", index: 56, title: "工作台扳手技师", category: "crawl", caption: "穿背带裤站在红色工具柜前手握大扳手，硬核开发专属态！", unlockHint: "写代码场景或打开偏好设置", mainSafe: true },
  { file: "pip_57.gif", index: 57, title: "携黑猫沿边巡逻", category: "crawl", caption: "带着一只幸运小黑猫大步流星沿窗口边沿巡检！", unlockHint: "AI 长时间思考或开启贴边巡逻", mainSafe: true },
  { file: "pip_58.gif", index: 58, title: "活力跳绳防久坐", category: "crawl", caption: "甩起跳绳原地蹦跳！避难所科技官方防久坐健身操！", unlockHint: "防久坐提醒或贴边巡逻触发", mainSafe: true },
  { file: "pip_59.gif", index: 59, title: "避难所霹雳街舞", category: "meme", caption: "单手撑地高难度高踢腿霹雳舞！小电视专属彩蛋📺", unlockHint: "打开「避难所舞厅 (小电视)」", mainSafe: false },
  { file: "pip_60.gif", index: 60, title: "避难所医疗补给箱", category: "meme", caption: "打开补给箱掏出治疗针与血袋——核子樱桃双拼限定彩蛋！", unlockHint: "在补给站点击「核子樱桃双拼特调」", isMeme: true, mainSafe: false },
  { file: "pip_61.gif", index: 61, title: "医疗兵治疗针小队", category: "meme", caption: "全副武装携满身治疗针奔赴现场——私酒暴击与医疗救援彩蛋！", unlockHint: "在补给站点击「鲍勃罗夫特酿私酒」", isMeme: true, mainSafe: false },
  { file: "pip_62.gif", index: 62, title: "99.5% 核子可乐·量子", category: "meme", caption: "360° 旋转发光的镇店神器「核子可乐·量子」，锶-90 辐射暴击！", unlockHint: "点击「99.5% 核子可乐·量子」或上下文过载触发", isMeme: true, mainSafe: false }
];

export const GALLERY_BY_FILE = new Map<string, GalleryItem>(
  GALLERY_CATALOG.map((item) => [item.file, item])
);

export const ACHIEVEMENTS: AchievementDef[] = [
  { id: "first_toast", icon: "🥤", title: "初出 111 号避难所", desc: "和避难所小子共饮第 1 瓶核子可乐" },
  { id: "cola_alchemist", icon: "🍒", title: "核子调配大师", desc: "品尝过「核子樱桃双拼特调」" },
  { id: "iced_tea_trap", icon: "🥃", title: "钻石城酒馆常客", desc: "点过「鲍勃罗夫特酿私酒」并触发医疗兵彩蛋" },
  { id: "hell_bartender", icon: "🍹", title: "联邦全补给品鉴家", desc: "把 6 款废土补给站饮品全部点过一遍" },
  { id: "life_water_survivor", icon: "☢️", title: "发光海幸存者", desc: "累计灌下 3 瓶 99.5% 核子可乐·量子" },
  { id: "water_heretic", icon: "💉", title: "消辐宁依赖症", desc: "注射消辐宁 / 喝纯净水清空辐射累计 3 次" },
  { id: "roulette_first_win", icon: "🎲", title: "新维加斯萌新赌王", desc: "在核子轮盘对赌中赢下避难所小子 1 局" },
  { id: "roulette_streak_3", icon: "👑", title: "幸运 (LUCK) 10 连庄", desc: "在核子轮盘对赌中达成 3 连胜" },
  { id: "roulette_drunk_ko", icon: "💫", title: "盖革表爆表认输", desc: "在核子轮盘对赌中被辐射灌翻 1 次" },
  { id: "decision_maker", icon: "🎰", title: "S.P.E.C.I.A.L. 天命", desc: "用「S.P.E.C.I.A.L. 命运转盘」帮自己做过决定" },
  { id: "headpat_master", icon: "🐕", title: "狗肉最佳拍档", desc: "累计摸头或轻戳避难所小子 20 次" },
  { id: "collector_half", icon: "📖", title: "Perk 海报·半册收集", desc: "收集解锁 30 张以上避难所小子彩色动图" },
  { id: "collector_all", icon: "🏆", title: "S.P.E.C.I.A.L. 全图鉴制霸", desc: "收集全部 63 张避难所小子彩色动图与彩蛋" }
];

// ===========================
// Vault-Tec Nuka-Roulette Engine
// ===========================
const LIVE_DRINKS = [
  { name: "99.5% 核子可乐·量子", emoji: "☢️" },
  { name: "发光海浓缩辐射汁", emoji: "🧪" },
  { name: "鲍勃罗夫烈性私酒", emoji: "🥃" },
  { name: "过期核子黑啤", emoji: "🍺" }
];

const BLANK_DRINKS = [
  { name: "避难所纯净水", emoji: "💧" },
  { name: "冰镇消辐气泡水", emoji: "🧊" },
  { name: "战前蒸馏泉水", emoji: "🚰" }
];

function stampHm(): string {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}:${String(d.getSeconds()).padStart(2, "0")}`;
}

function shuffle<T>(arr: T[]): T[] {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function randomItems(count: number): RouletteItemType[] {
  const pool: RouletteItemType[] = ["peek", "double", "swap", "ice"];
  const out: RouletteItemType[] = [];
  for (let i = 0; i < count; i++) {
    out.push(pool[Math.floor(Math.random() * pool.length)]);
  }
  return out;
}

function dealChamber(round: number): RouletteShell[] {
  const total = round === 1 ? 4 : Math.min(6, 4 + Math.floor(Math.random() * 3));
  const liveCount = Math.max(1, Math.min(total - 1, Math.round(total / 2) + (Math.random() < 0.35 ? 1 : 0)));
  const blankCount = total - liveCount;
  const shells: RouletteShell[] = [];
  for (let i = 0; i < liveCount; i++) {
    const d = LIVE_DRINKS[Math.floor(Math.random() * LIVE_DRINKS.length)];
    shells.push({ kind: "live", drinkName: d.name, drinkEmoji: d.emoji });
  }
  for (let i = 0; i < blankCount; i++) {
    const d = BLANK_DRINKS[Math.floor(Math.random() * BLANK_DRINKS.length)];
    shells.push({ kind: "blank", drinkName: d.name, drinkEmoji: d.emoji });
  }
  return shuffle(shells);
}

export function createRouletteMatch(): RouletteMatchState {
  const chamber = dealChamber(1);
  const liveCnt = chamber.filter((s) => s.kind === "live").length;
  const blankCnt = chamber.length - liveCnt;
  return {
    id: `rl-${Date.now().toString(36)}`,
    active: true,
    round: 1,
    turn: "user",
    winner: null,
    userHp: 3,
    petHp: 3,
    maxHp: 3,
    doubleActive: false,
    peekedResult: null,
    chamber,
    cursor: 0,
    userItems: randomItems(2),
    petItems: randomItems(2),
    petGif: "pip_32.gif",
    petLine: `欢迎入座避难所吧台，居民！本轮共 ${chamber.length} 瓶：☢️ ${liveCnt} 瓶强辐射、💧 ${blankCnt} 瓶纯净水，请先出手！👍`,
    lastOutcome: `第 1 轮装瓶完成：☢️ ${liveCnt} 强辐射 / 💧 ${blankCnt} 纯净水`,
    logs: [
      { at: stampHm(), actor: "system", text: `🎲 避难所核子轮盘开局！第 1 轮装瓶：☢️ ${liveCnt} 瓶强辐射 · 💧 ${blankCnt} 瓶纯净水` }
    ]
  };
}

export interface RouletteStepEffect {
  petMood: string;
  petGif: string;
  petSeq?: Array<{ mood: string; gif: string; durationMs: number; oneShot?: boolean }>;
  bacDelta: number;
  bubbleText: string;
  bubbleTone: "normal" | "success" | "ethanol";
  seenGifs: string[];
  matchEnded?: "user" | "pet";
}

function reloadChamberIfNeeded(m: RouletteMatchState): void {
  if (m.winner) return;
  if (m.cursor < m.chamber.length) return;
  m.round += 1;
  m.chamber = dealChamber(m.round);
  m.cursor = 0;
  m.doubleActive = false;
  m.peekedResult = null;
  for (const it of randomItems(2)) {
    if (m.userItems.length < 3) m.userItems.push(it);
  }
  for (const it of randomItems(2)) {
    if (m.petItems.length < 3) m.petItems.push(it);
  }
  const liveCnt = m.chamber.filter((s) => s.kind === "live").length;
  const blankCnt = m.chamber.length - liveCnt;
  m.logs.unshift({
    at: stampHm(),
    actor: "system",
    text: `🔄 桌面空瓶啦！第 ${m.round} 轮重新装瓶：☢️ ${liveCnt} 强辐射 · 💧 ${blankCnt} 纯净水（各补 2 件废土道具）`
  });
}

function finishCheck(m: RouletteMatchState): "user" | "pet" | null {
  if (m.petHp <= 0) {
    m.petHp = 0;
    m.active = false;
    m.winner = "user";
    m.petGif = "pip_52.gif";
    m.petLine = "呜哇…被居民灌满辐射变异啦！恭喜赢得瓶盖大奖，下局避难所小子一定扳回来！💫";
    m.lastOutcome = "🏆 居民获胜！避难所小子辐射满载举白旗！";
    m.logs.unshift({ at: stampHm(), actor: "system", text: "🏆 胜负已分！居民把避难所小子灌翻，赢下本局核子轮盘！" });
    return "user";
  }
  if (m.userHp <= 0) {
    m.userHp = 0;
    m.active = false;
    m.winner = "pet";
    m.petGif = "pip_53.gif";
    m.petLine = "哈哈哈！居民的盖革表爆表咯～避难所科技提醒：输家记得交出今天的小瓶盖哦！👍☢️";
    m.lastOutcome = "☢️ 避难所小子获胜！居民被辐射灌倒在吧台！";
    m.logs.unshift({ at: stampHm(), actor: "system", text: "☢️ 胜负已分！避难所小子笑纳瓶盖，居民HP归零！" });
    return "pet";
  }
  return null;
}

export function applyUserRouletteItem(m: RouletteMatchState, item: RouletteItemType): { ok: boolean; error?: string; effect?: RouletteStepEffect } {
  if (!m.active || m.winner) return { ok: false, error: "当前对局已结束" };
  if (m.turn !== "user") return { ok: false, error: "现在是避难所小子的回合" };
  const idx = m.userItems.indexOf(item);
  if (idx === -1) return { ok: false, error: "背包里没有这件道具" };

  if (item === "ice" && m.userHp >= m.maxHp) {
    return { ok: false, error: "你的 HP 已经是满的啦" };
  }
  if (item === "double" && m.doubleActive) {
    return { ok: false, error: "本瓶已经过载加倍过了" };
  }

  m.userItems.splice(idx, 1);
  const currentShell = m.chamber[m.cursor];

  if (item === "peek") {
    m.peekedResult = currentShell.kind;
    currentShell.revealed = true;
    const desc = currentShell.kind === "live"
      ? `☢️ 强辐射（${currentShell.drinkEmoji} ${currentShell.drinkName}）`
      : `💧 纯净水（${currentShell.drinkEmoji} ${currentShell.drinkName}）`;
    m.petGif = "pip_42.gif";
    m.petLine = "滴——居然开启了 V.A.T.S. 扫描？！感知 (PER) 属性很高的居民嘛！";
    m.lastOutcome = `🎯 V.A.T.S. 扫描结果：当前这瓶是 ${desc}`;
    m.logs.unshift({ at: stampHm(), actor: "user", text: `🎯 启动 V.A.T.S. 扫描：确认当前瓶是 ${desc}` });
    return {
      ok: true,
      effect: {
        petMood: "peek",
        petGif: "pip_42.gif",
        bacDelta: 0,
        bubbleText: "🎯 滴——居民动用了 V.A.T.S. 扫描仪！战术很严谨哦！",
        bubbleTone: "normal",
        seenGifs: ["pip_42.gif"]
      }
    };
  }

  if (item === "double") {
    m.doubleActive = true;
    m.petGif = "pip_43.gif";
    m.petLine = "哦呀！拍上了「赛柯过载」？！好家伙，这瓶要是中弹直接扣 2 点 HP 哦！☢️";
    m.lastOutcome = "☢️ 已开启「赛柯过载」：本瓶若是强辐射伤害 ×2！";
    m.logs.unshift({ at: stampHm(), actor: "user", text: "☢️ 使用赛柯过载！本瓶强辐射伤害翻倍（-2 HP）" });
    return {
      ok: true,
      effect: {
        petMood: "fatal",
        petGif: "pip_43.gif",
        bacDelta: 0,
        bubbleText: "☢️ 警报！居民启用了赛柯过载，本轮伤害 ×2！",
        bubbleTone: "ethanol",
        seenGifs: ["pip_43.gif"]
      }
    };
  }

  if (item === "swap") {
    currentShell.consumed = true;
    currentShell.revealed = true;
    m.cursor += 1;
    m.peekedResult = null;
    const dumped = currentShell.kind === "live"
      ? `☢️ 强辐射（${currentShell.drinkName}）`
      : `💧 纯净水（${currentShell.drinkName}）`;
    m.petGif = "pip_40.gif";
    m.petLine = `喂！好好的 ${currentShell.drinkName} 就这么拆解倒掉了？！至少把瓶盖留给我呀！`;
    m.lastOutcome = `🔧 拆解报废：倒掉了 ${dumped}`;
    m.logs.unshift({ at: stampHm(), actor: "user", text: `🔧 使用拆解报废：直接倒掉了 ${dumped}` });
    reloadChamberIfNeeded(m);
    return {
      ok: true,
      effect: {
        petMood: "deadpan",
        petGif: "pip_40.gif",
        bacDelta: 0,
        bubbleText: `🔧 居然把 ${currentShell.drinkName} 直接倒了！暴殄废土物资呀！`,
        bubbleTone: "normal",
        seenGifs: ["pip_40.gif"]
      }
    };
  }

  // ice -> Stimpak
  m.userHp = Math.min(m.maxHp, m.userHp + 1);
  m.petGif = "pip_15.gif";
  m.petLine = "呲——偷偷扎治疗针 (Stimpak) 回血！避难所科技赞赏你的生存意识！";
  m.lastOutcome = `💉 注射了一针治疗针，HP 恢复至 ${m.userHp}/${m.maxHp}`;
  m.logs.unshift({ at: stampHm(), actor: "user", text: `💉 使用治疗针 (Stimpak)：HP +1（当前 ${m.userHp}/${m.maxHp}）` });
  return {
    ok: true,
    effect: {
      petMood: "deadpan",
      petGif: "pip_15.gif",
      bacDelta: 0,
      bubbleText: "💉 咔嚓扎了一针治疗针！血条稳住，继续对赌！",
      bubbleTone: "normal",
      seenGifs: ["pip_15.gif"]
    }
  };
}

export function applyUserRouletteDrink(m: RouletteMatchState, target: "self" | "pet"): { ok: boolean; error?: string; effect?: RouletteStepEffect } {
  if (!m.active || m.winner) return { ok: false, error: "当前对局已结束" };
  if (m.turn !== "user") return { ok: false, error: "现在是避难所小子的回合" };
  if (m.cursor >= m.chamber.length) reloadChamberIfNeeded(m);

  const shell = m.chamber[m.cursor];
  shell.consumed = true;
  shell.revealed = true;
  m.cursor += 1;
  const dmg = m.doubleActive ? 2 : 1;
  m.doubleActive = false;
  m.peekedResult = null;

  let effect: RouletteStepEffect;

  if (target === "self") {
    if (shell.kind === "blank") {
      m.petGif = "pip_14.gif";
      m.petLine = `哇哦居然是 ${shell.drinkEmoji} ${shell.drinkName}！幸运 (LUCK) 检定成功，继续由居民连击！👍`;
      m.lastOutcome = `✅ 居民自饮到 ${shell.drinkEmoji} ${shell.drinkName}（安全！获得连击回合！）`;
      m.logs.unshift({ at: stampHm(), actor: "user", text: `🥤 居民自己干杯 → 是 ${shell.drinkEmoji} ${shell.drinkName}（安全！获得连击回合）` });
      effect = {
        petMood: "deadpan",
        petGif: "pip_14.gif",
        bacDelta: 0,
        bubbleText: `💧 幸运大成功！喝到 ${shell.drinkName}，继续连击吧居民！`,
        bubbleTone: "success",
        seenGifs: ["pip_14.gif"]
      };
    } else {
      m.userHp = Math.max(0, m.userHp - dmg);
      m.turn = "pet";
      m.petGif = dmg > 1 ? "pip_53.gif" : "pip_18.gif";
      m.petLine = dmg > 1
        ? `哇哦！！过载双倍 ${shell.drinkEmoji} ${shell.drinkName} 自己闷了？！盖革表都替你心疼咯！☢️`
        : `哔哔——中弹啦！喝下这瓶 ${shell.drinkEmoji} ${shell.drinkName}，换避难所小子出手！👍`;
      m.lastOutcome = `💥 居民自饮中招！喝下 ${shell.drinkEmoji} ${shell.drinkName}（HP -${dmg}）`;
      m.logs.unshift({ at: stampHm(), actor: "user", text: `💥 居民自己干杯 → 命中 ${shell.drinkEmoji} ${shell.drinkName}！HP -${dmg}` });
      effect = {
        petMood: "petted",
        petGif: m.petGif,
        bacDelta: 2,
        bubbleText: m.petLine,
        bubbleTone: "ethanol",
        seenGifs: [m.petGif]
      };
    }
  } else {
    if (shell.kind === "live") {
      m.petHp = Math.max(0, m.petHp - dmg);
      m.turn = "pet";
      const heavy = dmg > 1;
      m.petGif = heavy ? "pip_23.gif" : "pip_22.gif";
      m.petLine = heavy
        ? `哇啊！！过载双倍 ${shell.drinkEmoji} ${shell.drinkName} 直接炸锅啦！！我整个人都在发绿光！☢️💫`
        : `吨吨…唔哇！！是 ${shell.drinkEmoji} ${shell.drinkName}！辐射值飙升，但我依然保持微笑！`;
      m.lastOutcome = `🎯 V.A.T.S. 命中！避难所小子喝下 ${shell.drinkEmoji} ${shell.drinkName}（HP -${dmg}，RADS 暴涨！）`;
      m.logs.unshift({ at: stampHm(), actor: "user", text: `🎯 递给小子 → 命中 ${shell.drinkEmoji} ${shell.drinkName}！小子 HP -${dmg}` });
      effect = {
        petMood: heavy ? "dizzy" : "drinking",
        petGif: m.petGif,
        petSeq: heavy
          ? [
              { mood: "error", gif: "pip_21.gif", durationMs: 1100, oneShot: true },
              { mood: "dizzy", gif: "pip_23.gif", durationMs: 1600, oneShot: true },
              { mood: "idle_drunk", gif: "pip_22.gif", durationMs: 1800 }
            ]
          : [
              { mood: "drinking", gif: "pip_06.gif", durationMs: 1400, oneShot: true },
              { mood: "dizzy", gif: "pip_22.gif", durationMs: 1800 }
            ],
        bacDelta: heavy ? 14 : 8,
        bubbleText: m.petLine,
        bubbleTone: "success",
        seenGifs: heavy ? ["pip_21.gif", "pip_23.gif", "pip_22.gif"] : ["pip_06.gif", "pip_22.gif"]
      };
    } else {
      m.turn = "pet";
      m.petGif = "pip_15.gif";
      m.petLine = `哈哈！递给我的居然是 ${shell.drinkEmoji} ${shell.drinkName}！多谢补水，轮到避难所小子反击啦！`;
      m.lastOutcome = `💧 递给小子的是 ${shell.drinkEmoji} ${shell.drinkName}（无伤！换避难所小子行动）`;
      m.logs.unshift({ at: stampHm(), actor: "user", text: `💧 递给小子 → 是 ${shell.drinkEmoji} ${shell.drinkName}（无伤，换小子行动）` });
      effect = {
        petMood: "deadpan",
        petGif: "pip_15.gif",
        bacDelta: -4,
        bubbleText: m.petLine,
        bubbleTone: "normal",
        seenGifs: ["pip_15.gif"]
      };
    }
  }

  const w = finishCheck(m);
  if (w) {
    effect.matchEnded = w;
    effect.petGif = w === "user" ? "pip_52.gif" : "pip_53.gif";
    effect.seenGifs.push(effect.petGif);
    if (w === "user") {
      effect.petSeq = [
        { mood: "dizzy", gif: "pip_20.gif", durationMs: 1300, oneShot: true },
        { mood: "dizzy", gif: "pip_52.gif", durationMs: 2800 }
      ];
      effect.seenGifs.push("pip_20.gif");
    }
  } else {
    reloadChamberIfNeeded(m);
  }
  return { ok: true, effect };
}

export function stepPetRouletteTurn(m: RouletteMatchState, currentBac: number): RouletteStepEffect | null {
  if (!m.active || m.winner || m.turn !== "pet") return null;
  if (m.cursor >= m.chamber.length) reloadChamberIfNeeded(m);

  const seenGifs: string[] = [];
  let knownKind: "live" | "blank" | null = null;

  // 1. Vault Boy AI optionally uses 1 smart item before drinking
  if (m.petHp <= 2 && m.petItems.includes("ice")) {
    m.petItems.splice(m.petItems.indexOf("ice"), 1);
    m.petHp = Math.min(m.maxHp, m.petHp + 1);
    m.logs.unshift({ at: stampHm(), actor: "pet", text: `💉 避难所小子给自己扎了一针治疗针！HP 回到 ${m.petHp}/${m.maxHp}` });
  } else if (m.petItems.includes("peek")) {
    m.petItems.splice(m.petItems.indexOf("peek"), 1);
    knownKind = m.chamber[m.cursor].kind;
    m.logs.unshift({ at: stampHm(), actor: "pet", text: "🎯 避难所小子启动 V.A.T.S. 扫了一眼瓶子，露出了神秘微笑……" });
  }

  const remaining = m.chamber.slice(m.cursor);
  const remLive = remaining.filter((s) => s.kind === "live").length;
  const liveRatio = remaining.length > 0 ? remLive / remaining.length : 0.5;

  let targetUser = knownKind === "live"
    ? true
    : knownKind === "blank"
      ? false
      : (currentBac >= 70 ? Math.random() < 0.65 : liveRatio >= 0.5);

  if (targetUser && !m.doubleActive && m.petItems.includes("double") && (knownKind === "live" || liveRatio >= 0.55)) {
    m.petItems.splice(m.petItems.indexOf("double"), 1);
    m.doubleActive = true;
    m.logs.unshift({ at: stampHm(), actor: "pet", text: "☢️ 避难所小子自信一笑，拍上了「赛柯过载」！" });
    seenGifs.push("pip_43.gif");
  } else if (!knownKind && m.petItems.includes("swap") && remaining.length >= 2 && liveRatio === 0.5 && Math.random() < 0.4) {
    m.petItems.splice(m.petItems.indexOf("swap"), 1);
    const dumped = m.chamber[m.cursor];
    dumped.consumed = true;
    dumped.revealed = true;
    m.cursor += 1;
    m.logs.unshift({ at: stampHm(), actor: "pet", text: `🔧 避难所小子拆解倒掉了上一瓶（${dumped.drinkEmoji} ${dumped.drinkName}）！` });
    if (m.cursor >= m.chamber.length) reloadChamberIfNeeded(m);
    const rem2 = m.chamber.slice(m.cursor);
    const live2 = rem2.filter((s) => s.kind === "live").length;
    targetUser = rem2.length > 0 ? (live2 / rem2.length >= 0.5) : true;
  }

  const shell = m.chamber[m.cursor];
  shell.consumed = true;
  shell.revealed = true;
  m.cursor += 1;
  const dmg = m.doubleActive ? 2 : 1;
  m.doubleActive = false;

  let effect: RouletteStepEffect;

  if (targetUser) {
    if (shell.kind === "live") {
      m.userHp = Math.max(0, m.userHp - dmg);
      m.turn = "user";
      m.petGif = dmg > 1 ? "pip_53.gif" : "pip_06.gif";
      m.petLine = dmg > 1
        ? `V.A.T.S. 暴击命中！双倍 ${shell.drinkEmoji} ${shell.drinkName}，请居民保持微笑一饮而尽！☢️`
        : `这瓶 ${shell.drinkEmoji} ${shell.drinkName} 敬您啦居民，避难所科技祝您好运！👍`;
      m.lastOutcome = `☢️ 避难所小子递给你一瓶 ${shell.drinkEmoji} ${shell.drinkName}！你的 HP -${dmg}`;
      m.logs.unshift({ at: stampHm(), actor: "pet", text: `☢️ 避难所小子递给居民 → 命中 ${shell.drinkEmoji} ${shell.drinkName}！居民 HP -${dmg}` });
      seenGifs.push(m.petGif);
      effect = {
        petMood: "success",
        petGif: m.petGif,
        bacDelta: 2,
        bubbleText: m.petLine,
        bubbleTone: "ethanol",
        seenGifs
      };
    } else {
      m.turn = "user";
      m.petGif = "pip_44.gif";
      m.petLine = `哎呀，递出去的居然是 ${shell.drinkEmoji} ${shell.drinkName}！居民今天运气 (LUCK) 爆棚啊！`;
      m.lastOutcome = `💧 避难所小子递给你的是 ${shell.drinkEmoji} ${shell.drinkName}（安全躲过！）`;
      m.logs.unshift({ at: stampHm(), actor: "pet", text: `💧 避难所小子递给居民 → 竟然是 ${shell.drinkEmoji} ${shell.drinkName}（无伤）` });
      seenGifs.push("pip_44.gif");
      effect = {
        petMood: "deadpan",
        petGif: "pip_44.gif",
        bacDelta: 0,
        bubbleText: m.petLine,
        bubbleTone: "normal",
        seenGifs
      };
    }
  } else {
    if (shell.kind === "blank") {
      m.turn = "pet";
      m.petGif = "pip_17.gif";
      m.petLine = `哈哈，自己喝到 ${shell.drinkEmoji} ${shell.drinkName}！幸运检定通过，继续连击！👍`;
      m.lastOutcome = `✨ 避难所小子自饮到 ${shell.drinkEmoji} ${shell.drinkName}（安全！小子连击！）`;
      m.logs.unshift({ at: stampHm(), actor: "pet", text: `✨ 避难所小子自己干杯 → 是 ${shell.drinkEmoji} ${shell.drinkName}（安全，小子继续出手！）` });
      seenGifs.push("pip_17.gif");
      effect = {
        petMood: "petted",
        petGif: "pip_17.gif",
        bacDelta: -2,
        bubbleText: m.petLine,
        bubbleTone: "normal",
        seenGifs
      };
    } else {
      m.petHp = Math.max(0, m.petHp - dmg);
      m.turn = "user";
      m.petGif = "pip_12.gif";
      m.petLine = `咕嘟…哇！！这瓶居然是 ${shell.drinkEmoji} ${shell.drinkName}！触发书呆子之怒啦，换居民出手！☢️`;
      m.lastOutcome = `💥 避难所小子自饮中招！喝下 ${shell.drinkEmoji} ${shell.drinkName}（小子 HP -${dmg}）`;
      m.logs.unshift({ at: stampHm(), actor: "pet", text: `💥 避难所小子自己干杯 → 命中 ${shell.drinkEmoji} ${shell.drinkName}！小子 HP -${dmg}` });
      seenGifs.push("pip_12.gif");
      effect = {
        petMood: "dizzy",
        petGif: "pip_12.gif",
        bacDelta: dmg > 1 ? 14 : 8,
        bubbleText: m.petLine,
        bubbleTone: "success",
        seenGifs
      };
    }
  }

  const w = finishCheck(m);
  if (w) {
    effect.matchEnded = w;
    effect.petGif = w === "user" ? "pip_52.gif" : "pip_53.gif";
    effect.seenGifs.push(effect.petGif);
  } else {
    reloadChamberIfNeeded(m);
  }
  return effect;
}
