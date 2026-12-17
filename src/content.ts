// 所有文案、标签与链接集中在此，按区块归类，替换内容时无需改动组件。
// 品牌名等 [VARIABLES] 沿用模板默认值。

export const site = {
  brand: 'Pelican Airworks',
  archipelago: 'Aurelia Isles',
  aircraft: 'Kite-4 Seaplane',
  harbor: 'Port Solis',
  route: '#/fly',
  credit: {
    enabled: true,
    label: '模板来自 VibeFather',
    href: 'https://vibefather.ai/t/browser-flight-simulator-game',
  },
}

export const meta = {
  title: `${site.brand} · ${site.archipelago} 飞行模拟`,
  badgeTop: site.brand,
  badgeBottom: site.archipelago,
}

export const activities = {
  free: { label: '自由飞行', mission: `自由飞行 · 巡游 ${site.archipelago}` },
  rings: {
    label: '圆环赛道',
    ready: '圆环赛道 · 穿过 1 号圆环开始计时',
    running: '圆环赛道 · 第 {n}/8 环 · {time}',
    done: '圆环赛道 · 用时 {time} 完赛 · 最佳 {best}',
    crashed: '圆环赛道 · 本轮已重置 · 对准 1 号圆环',
  },
  mail: {
    label: '邮件投递',
    dropButton: '投放邮件 [Space]',
    dropButtonIdle: '投放邮件 [Space]',
    inRange: '邮件投递 · 已进入投放区 · 已投 {n}/3 · {score} 分',
    outOfRange: '邮件投递 · 低空飞过港口投放区 · 已投 {n}/3 · {score} 分',
  },
  landing: {
    label: '跑道降落',
    far: `跑道降落 · 对准 ${site.harbor} 跑道`,
    aligned: '跑道降落 · 距离 {dist} · 已对准中线',
    offset: '跑道降落 · 距离 {dist} · 请向{dir}修正 {m} 米',
    result: '跑道降落 · 上次落地 {grade}/100 · 最佳 {best}',
    grounded: '跑道降落 · 地面滑行 · 加大油门即可起飞',
  },
}

export const landingGuide = {
  centerline: '对准中线',
  south: '南',
  north: '北',
  high: '↑ 偏高',
  low: '↓ 偏低',
  onGlide: '下滑正常',
}

export const topBar = {
  timeLabel: { sunset: '日落', day: '白天', night: '夜晚' } as Record<string, string>,
  cameraLabel: { chase: '尾随视角', cockpit: '座舱视角' } as Record<string, string>,
  timeTitle: '光照时段',
  cameraTitle: '切换视角 (C)',
  soundOn: '关闭音效',
  soundOff: '开启音效',
  photo: '拍照',
  photoTitle: '拍照模式',
}

export const autopilot = {
  text: '巡航自动驾驶',
  hint: '按 W/S/A/D 或',
  hintTouch: '推动摇杆或',
  button: '接管操控',
  toast: '已接管操控 · Shift/Ctrl 调节油门',
}

export const instruments = {
  airspeed: '空速',
  altitude: '高度',
  throttle: '油门',
  heading: '航向',
  kts: '节',
  ft: '英尺',
  stall: '失速',
  radarTitle: '雷达',
  north: '北',
}

export const legend = {
  items: ['W/S 俯仰', 'A/D 滚转', 'Shift/Ctrl 油门', 'C 视角', 'Space 投放'],
}

export const touch = {
  stick: '俯仰 / 滚转摇杆',
  throttleUp: '加油门',
  throttleDown: '减油门',
  drop: '投放',
  camera: '切换视角',
}

export const photo = {
  exit: '退出拍照模式',
  save: '保存截图',
  saved: '截图已保存为 PNG',
}

export const toasts = {
  ring: '第 {n}/8 环',
  ringDone: '赛道完成 · {time}',
  ringBest: '刷新最佳成绩 · {time}',
  mailHit: '+{score} · 邮件已送达',
  mailMiss: '未命中 · 邮袋落在了投放区外',
  mailAll: '全部邮件送达 · 共 {score} 分',
  landing: '落地 {grade}/100 · {label}',
  landingCrash: '落地过重 · 本次 0/100',
  splash: '落水！正在 {harbor} 沿海上空复位',
  crash: '坠毁！正在 {harbor} 沿海上空复位',
  missedRunway: '偏离跑道 · 请从 800 英尺重新进近',
}

export const landingLabels = ['完美轻着陆', '平稳接地', '扎实但合格', '有点颠簸', '重着陆']

export const math = {
  fmtTime(t: number | null): string {
    if (t === null) return '--:--'
    const m = Math.floor(t / 60)
    const s = t - m * 60
    return `${String(m).padStart(2, '0')}:${s.toFixed(1).padStart(4, '0')}`
  },
  fmtDist(d: number): string {
    return d > 1000 ? `${(d / 1000).toFixed(1)} 公里` : `${Math.round(d)} 米`
  },
}
