// 第一个练习：改掉 DEFAULT_MOTTO，运行 npm run build，刷新后用空档案查看。
export const DEFAULT_MOTTO = "想清楚，做出来。"
declare global {
  interface Window {
    zhixingSaveEncrypted?: (raw: string, name: string) => Promise<void>
  }
}
export const isPhoneApp = typeof window !== "undefined" && !!window.zhixingSaveEncrypted
export const LOCK_MINUTES = 10
export const APP_NAME = "知行档案"
export const BRAND_COLOR = "#82ddc5"

// 自定义身体指标。每行使用独立的英文字段名，保留以前用过的名称，避免旧数据失联。
// 例如在下面加入 steps: {label: "步数", unit: "步"}, 再重建，用「步数8000步。」试试。
export const EXTRA_METRICS: Record<string, { label: string; unit: string }> = {
  swim: { label: "游泳距离", unit: "米" },
}
