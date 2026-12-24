import {
  Wallet,
  UsersRound,
  Layers3,
  ScrollText,
  Flag,
  ListTodo,
  BookOpenText,
  HeartPulse,
  Feather,
} from "lucide-react"
import type { Kind } from "./model"
export const icons = {
  body: HeartPulse,
  money: Wallet,
  note: Feather,
  person: UsersRound,
  skill: Layers3,
  resume: ScrollText,
  review: BookOpenText,
  goal: Flag,
  task: ListTodo,
}
export const palette: Record<Kind, string> = {
  note: "blue",
  body: "green",
  money: "gold",
  person: "rose",
  skill: "blue",
  resume: "aqua",
  review: "purple",
  goal: "coral",
  task: "aqua",
}
export function Emblem({
  kind,
  size = 21,
  plain = false,
}: {
  kind: Kind
  size?: number
  plain?: boolean
}) {
  const Icon = icons[kind]
  return (
    <span className={(plain ? "symbol " : "emblem ") + palette[kind]}>
      <Icon size={size} strokeWidth={1.85} />
    </span>
  )
}
