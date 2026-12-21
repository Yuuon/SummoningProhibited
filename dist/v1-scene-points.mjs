const object = (id, label, description, kind, u, v, actions, mode = 'visible') =>
  ({id, label, description, kind, u, v, actions, mode});
export const guardPoint = {...object('guard', '钟楼守卫', '盾牌拦在路中央。行动前确认要掷骰交手。', 'guard', .53, .73, ['fight', 'roll']), liveOnly:true};
export const legacyScenePoints = {
  square: [
    guardPoint,
    object('office-door', '文书房', '半掩的房门通往文书房。', 'door', .13, .44, ['go-office']),
    object('tower-door', '钟楼内侧', '一道石阶通向铜钟下面。', 'door', .86, .43, ['go-tower']),
    object('magistrate', '执政官', '灰金刺绣罩衣。他正在向围观者解释召唤的来由。', 'official', .24, .73, ['talk-official', 'press']),
    object('miya', '弥娅', '临时钟匠，袖口还沾着修钟用的铜粉。', 'worker', .48, .76, ['talk-miya', 'compare-miya', 'ideal', 'compromise', 'forced']),
    object('ino', '伊诺', '城中抄写员，佩着写有「异客」的胸牌。', 'clerk', .74, .73, ['talk-ino', 'compare-ino']),
    {...object('register-board', '公示架', '一册登记簿摊开在公示架上。', 'notice', .64, .43, ['inspect-register']), liveOnly:true},
  ],
  office: [
    object('square-door', '返回广场', '顺原路回到钟楼广场。', 'door', .12, .51, ['go-square']),
    {...object('register-desk', '登记簿', '文书房里的卷册记录着当班和召唤。', 'book', .48, .68, ['inspect-register']), liveOnly:true},
    {...object('transfer-note', '交接便条', '桌上摊着一张交接用的纸条。', 'book', .48, .68, ['inspect-note']), liveOnly:true},
    object('copper-key', '铜纹钥', '翻过案边，发现了落在阴影里的铜纹钥。', null, .76, .67, ['take-key'], 'hidden'),
  ],
  tower: [
    object('square-door', '返回广场', '顺石阶返回钟楼广场。', 'door', .14, .53, ['go-square']),
    object('tower-echo', '召唤残响', '回声夹使召唤余响显形；可以采集现场痕迹。', 'plinth', .53, .67, ['scan-echo'], 'tool'),
  ],
  pier: [
    object('warehouse-door', '前往仓房', '从栈桥渡口通往仓房；有工具可走近门。', 'door', .86, .43, ['go-store']),
    object('ferry-sign', '渡口告示', '一张新贴的告示向来往行人说明召唤的事。', 'notice', .19, .53, ['inspect-sign']),
    object('shipwright', '修船人', '手边是一袋受潮的工具，没带货运凭据。', 'worker', .37, .76, ['talk-shipwright', 'compare-shipwright', 'ideal', 'compromise']),
    object('merchant', '货主', '正在清点船货，在本地的收货名册上有姓名。', 'clerk', .65, .74, ['compare-merchant']),
  ],
  store: [
    object('pier-door', '返回渡口', '回到渡口，找在场的人比对线索。', 'door', .13, .52, ['go-pier']),
    object('warehouse-echo', '召唤残响', '回声夹使手推车附近的召唤残响显形。', 'crate', .60, .65, ['scan-echo'], 'tool'),
  ],
};
