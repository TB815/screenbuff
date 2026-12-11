import {
  AlignLeft,
  Ban,
  BadgeCheck,
  Bell,
  BookmarkPlus,
  Calendar,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronUp,
  Download,
  Ellipsis,
  EyeOff,
  Flag,
  GripVertical,
  Heart,
  House,
  List,
  Lock,
  type LucideIcon,
  MessageCircle,
  Plus,
  Repeat,
  Search,
  Share,
  Star,
  Ticket,
  Tv,
  User,
  UserPlus,
  VolumeX,
  X,
} from "lucide-react-native";
import { Platform } from "react-native";
import { View } from "tamagui";
import { useThemeColor } from "./themeColor";

/** Lucide icons the design system names (components/core/Icon.prompt.md), plus the few the app adds. */
const icons = {
  plus: Plus, // log
  star: Star, // rate
  heart: Heart, // like
  list: List,
  lock: Lock, // private account
  "bookmark-plus": BookmarkPlus, // watchlist
  share: Share,
  "message-circle": MessageCircle, // comment
  "user-plus": UserPlus, // follow
  "eye-off": EyeOff, // spoiler
  flag: Flag, // report
  tv: Tv, // streaming
  ticket: Ticket, // showtimes
  search: Search,
  "badge-check": BadgeCheck,
  download: Download,
  check: Check,
  "chevron-left": ChevronLeft,
  "chevron-up": ChevronUp,
  "chevron-down": ChevronDown,
  x: X,
  calendar: Calendar,
  repeat: Repeat,
  "align-left": AlignLeft, // has a review
  house: House, // Home tab
  user: User, // Profile tab
  bell: Bell, // notifications
  ban: Ban, // block
  "volume-x": VolumeX, // mute
  ellipsis: Ellipsis, // more actions
  "grip-vertical": GripVertical, // drag handle (Top 5 reorder)
} satisfies Record<string, LucideIcon>;

export type IconName = keyof typeof icons;

export interface IconProps {
  name: IconName;
  /** Points. 20 by default; 22 in the tab bar, 15 in chips. */
  size?: number;
  /** Spoken name. Without one the icon is decorative and hidden from screen readers. */
  label?: string;
  /** A theme color ("$accent") or a color value. Defaults to the text color. */
  color?: string;
}

/** A Lucide line icon: 2px stroke, rounded ends. Works on web (react-native-web) and phones. */
export function Icon({ name, size = 20, label, color = "$text" }: IconProps) {
  const resolved = useThemeColor(color);
  const Glyph = icons[name];
  return (
    <View
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      // On phones a labelled icon must be its own element, or Android folds the view away and
      // its name with it, so screen readers never say "Private account" by the lock.
      accessible={label && Platform.OS !== "web" ? true : undefined}
      width={size}
      height={size}
      flexShrink={0}
      alignItems="center"
      justifyContent="center"
    >
      <Glyph size={size} color={resolved} strokeWidth={2} />
    </View>
  );
}
